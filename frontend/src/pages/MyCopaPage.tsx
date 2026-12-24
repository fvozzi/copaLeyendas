import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getPlayerPortal, getPlayerPortalPreview, getPlayerPushConfig, sendPlayerPreviewTestNotification, subscribePlayerPreviewPush, subscribePlayerPush, unsubscribePlayerPush } from '../lib/api';
import type { PlayerPortalDashboard, PlayerPortalMatch, PlayerPortalZone } from '../types';

const DOCUMENT_KEY = 'copa_leyendas_player_document';
const PREVIEW_KEY = 'copa_leyendas_player_preview_tournament';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function MyCopaPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedPreviewId = Number(searchParams.get('previewTournamentId'));
  const [rememberedPreviewId, setRememberedPreviewId] = useState(() => {
    const value = Number(window.localStorage.getItem(PREVIEW_KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  });
  const previewTournamentId = Number.isInteger(requestedPreviewId) && requestedPreviewId > 0 ? requestedPreviewId : rememberedPreviewId;
  const [documentNumber, setDocumentNumber] = useState(() => window.localStorage.getItem(DOCUMENT_KEY) ?? '');
  const [activeDocument, setActiveDocument] = useState(documentNumber);
  const [lastUpdate, setLastUpdate] = useState('');
  const [dashboard, setDashboard] = useState<PlayerPortalDashboard | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notificationState, setNotificationState] = useState<'idle' | 'checking' | 'enabled' | 'unsupported'>('idle');
  const [notificationMessage, setNotificationMessage] = useState<string | null>(null);
  const [testingNotification, setTestingNotification] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(() => window.matchMedia?.('(display-mode: standalone)').matches ?? false);

  useEffect(() => {
    if (!Number.isInteger(requestedPreviewId) || requestedPreviewId <= 0) return;
    window.localStorage.setItem(PREVIEW_KEY, String(requestedPreviewId));
    setRememberedPreviewId(requestedPreviewId);
  }, [requestedPreviewId]);

  useEffect(() => {
    const onInstall = (event: Event) => { event.preventDefault(); setInstallPrompt(event as InstallPromptEvent); };
    const onInstalled = () => { setInstalled(true); setInstallPrompt(null); };
    window.addEventListener('beforeinstallprompt', onInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onInstall); window.removeEventListener('appinstalled', onInstalled); };
  }, []);

  useEffect(() => {
    if (!documentNumber || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
    void navigator.serviceWorker.ready.then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => setNotificationState(subscription ? 'enabled' : 'idle'))
      .catch(() => setNotificationState('idle'));
  }, [documentNumber]);

  const completedMatches = useMemo(() => dashboard?.matches.filter((match) => match.status === 'PLAYED') ?? [], [dashboard]);
  const upcomingMatches = useMemo(() => dashboard?.matches.filter((match) => !['PLAYED', 'CANCELLED'].includes(match.status)) ?? [], [dashboard]);
  const followingMatches = useMemo(() => upcomingMatches.filter((match) => match.id !== dashboard?.nextMatch?.id), [dashboard, upcomingMatches]);

  useEffect(() => {
    if (!activeDocument) return;
    let disposed = false;
    let pending = false;
    let received = false;
    async function refresh() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const result = previewTournamentId
          ? await getPlayerPortalPreview(previewTournamentId, activeDocument)
          : await getPlayerPortal(activeDocument);
        if (disposed) return;
        received = true;
        setDashboard(result);
        setLastUpdate(new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }));
        setError(null);
        window.localStorage.setItem(DOCUMENT_KEY, activeDocument);
      } catch (reason) {
        if (disposed) return;
        if (received) {
          setError('No pudimos actualizar los partidos. Mostramos la última consulta y volveremos a intentar.');
        } else {
          setActiveDocument('');
          setError(reason instanceof Error ? reason.message : 'No pudimos buscar tu información.');
        }
      } finally {
        pending = false;
        if (!disposed) setLoading(false);
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [activeDocument, previewTournamentId]);

  function lookup(event: FormEvent) {
    event?.preventDefault();
    const normalized = documentNumber.trim();
    if (normalized.length < 4) { setError('Ingresá tu número de documento.'); return; }
    setLoading(true); setError(null); setDashboard(null);
    setDocumentNumber(normalized);
    setActiveDocument(normalized);
  }

  function changePlayer() {
    window.localStorage.removeItem(DOCUMENT_KEY);
    setActiveDocument('');
    setDashboard(null); setDocumentNumber(''); setError(null); setNotificationMessage(null);
  }

  function leavePreview() {
    window.localStorage.removeItem(PREVIEW_KEY);
    setRememberedPreviewId(null);
    const next = new URLSearchParams(searchParams);
    next.delete('previewTournamentId');
    setSearchParams(next, { replace: true });
    setDashboard(null); setError(null); setNotificationMessage(null);
  }

  async function enableNotifications() {
    setNotificationMessage(null);
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setNotificationState('unsupported');
      setNotificationMessage('Este navegador no admite notificaciones web. Podés seguir usando Mi Copa normalmente.');
      return;
    }
    setNotificationState('checking');
    try {
      const config = await getPlayerPushConfig();
      if (!config.enabled || !config.publicKey) throw new Error('Las notificaciones todavía no están habilitadas por la organización.');
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Para recibir avisos tenés que permitir las notificaciones en el navegador.');
      const registration = await navigator.serviceWorker.register('/sw.js');
      let subscription = await registration.pushManager.getSubscription();
      subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKey(config.publicKey) });
      if (previewTournamentId) await subscribePlayerPreviewPush(previewTournamentId, documentNumber, subscription.toJSON());
      else await subscribePlayerPush(documentNumber, subscription.toJSON());
      setNotificationState('enabled');
      setNotificationMessage('Avisos activados en este dispositivo.');
    } catch (reason) {
      setNotificationState('idle');
      setNotificationMessage(reason instanceof Error ? reason.message : 'No pudimos activar los avisos.');
    }
  }

  async function disableNotifications() {
    setNotificationMessage(null);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await unsubscribePlayerPush(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setNotificationState('idle');
      setNotificationMessage('Avisos desactivados en este dispositivo.');
    } catch (reason) {
      setNotificationMessage(reason instanceof Error ? reason.message : 'No pudimos desactivar los avisos.');
    }
  }

  async function sendTestNotification() {
    if (!previewTournamentId) return;
    setTestingNotification(true); setNotificationMessage(null);
    try {
      const result = await sendPlayerPreviewTestNotification(previewTournamentId, documentNumber);
      setNotificationMessage(`Notificación enviada a ${result.sent} ${result.sent === 1 ? 'dispositivo' : 'dispositivos'}.`);
    } catch (reason) {
      setNotificationMessage(reason instanceof Error ? reason.message : 'No pudimos enviar la notificación de prueba.');
    } finally {
      setTestingNotification(false);
    }
  }

  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') setInstalled(true);
    setInstallPrompt(null);
  }

  if (!dashboard && activeDocument) return <section className="my-copa-page"><p role="status">Buscando tus partidos…</p></section>;
  if (!dashboard) return <section className="my-copa-page">
    <div className="my-copa-login">
      {previewTournamentId && <div className="my-copa-preview-badge">Laboratorio de Dirección · no publicado</div>}
      <p className="eyebrow">Información personalizada</p>
      <h1>Mi Copa</h1>
      <p className="my-copa-lead">Encontrá tu próximo partido, la cancha y la hora estimada sin recorrer todo el fixture.</p>
      <form onSubmit={lookup} className="my-copa-form">
        <label htmlFor="player-document">Número de documento</label>
        <div className="my-copa-form-row">
          <input id="player-document" value={documentNumber} onChange={(event) => setDocumentNumber(event.target.value)} autoComplete="username" inputMode="text" placeholder="DNI o documento extranjero" autoFocus />
          <button type="submit" className="primary-button" disabled={loading}>{loading ? 'Buscando…' : 'Ver mis partidos'}</button>
        </div>
        <small>Podés ingresar números y letras. Lo usamos únicamente para ubicar tu inscripción confirmada.</small>
      </form>
      {error && <div className="inline-state is-error" role="alert">{error}</div>}
    </div>
  </section>;

  return <section className="my-copa-page my-copa-dashboard">
    {previewTournamentId && <div className="my-copa-preview-banner"><div><strong>Vista previa administrativa</strong><span>Estás probando un torneo borrador. Este contenido no aparece en la web pública.</span></div><button type="button" className="inline-link" onClick={leavePreview}>Salir de la prueba</button></div>}
    <header className="my-copa-heading">
      <div><p className="eyebrow">Mi Copa</p><h1>Hola, {firstName(dashboard.player?.fullName)}</h1><p>{dashboard.tournament?.name ?? 'Torneo en preparación'} · Documento {dashboard.player?.documentNumber}</p></div>
      <button type="button" className="secondary-button" onClick={changePlayer}>Cambiar jugador/a</button>
    </header>

    <small role="status">Última actualización a las {lastUpdate} · {error ?? 'Se actualiza cada 30 segundos'}</small>
    {dashboard.nextMatch ? <NextMatchCard match={dashboard.nextMatch} updatedAt={dashboard.estimateUpdatedAt} /> : <article className="my-copa-next is-empty"><p className="eyebrow">Próximo partido</p><h2>No hay otro partido confirmado</h2><p>Si avanzás a otra instancia, aparecerá acá cuando quede definido el cruce.</p></article>}

    {followingMatches.length > 0 && <section className="my-copa-list my-copa-following"><div><p className="eyebrow">Después</p><h2>Tus siguientes partidos</h2><p className="my-copa-help">Estos horarios son tentativos y pueden desplazarse según la duración de los partidos anteriores.</p></div><div className="my-copa-match-grid">{followingMatches.map((match) => <MatchCard match={match} key={match.id} tentative />)}</div></section>}

    <section className="my-copa-actions" aria-label="Aplicación y avisos">
      <article><p className="eyebrow">Acceso rápido</p><h2>Instalá Mi Copa</h2><p>Queda como una app en la pantalla de tu teléfono y se actualiza sola.</p>
        {installed ? <span className="my-copa-ok">Instalada en este dispositivo</span> : installPrompt ? <button type="button" className="secondary-button" onClick={install}>Instalar Mi Copa</button> : <p className="my-copa-help">En iPhone: Compartir → Agregar a inicio. En Android: menú del navegador → Instalar aplicación.</p>}
      </article>
      <article><p className="eyebrow">Avisos</p><h2>Recibí cambios y demoras</h2><p>Te avisaremos si cambia tu horario y cuando se acerque tu turno.</p>
        {notificationState === 'enabled' ? <div className="my-copa-notification-actions"><button type="button" className="secondary-button" onClick={disableNotifications}>Desactivar avisos</button>{previewTournamentId && <button type="button" className="primary-button" onClick={sendTestNotification} disabled={testingNotification}>{testingNotification ? 'Enviando…' : 'Enviar prueba ahora'}</button>}</div> : <button type="button" className="primary-button" onClick={enableNotifications} disabled={notificationState === 'checking'}>{notificationState === 'checking' ? 'Activando…' : 'Activar avisos'}</button>}
        {notificationMessage && <small className="my-copa-notification-message" role="status">{notificationMessage}</small>}
      </article>
    </section>

    <section className="my-copa-team"><div><p className="eyebrow">Tu equipo</p><h2>{dashboard.teams.map((team) => team.name).join(' · ')}</h2></div>{dashboard.teams.map((team) => <article key={team.id}><strong>{team.category}</strong><span>{team.players.join(' · ')}</span></article>)}</section>

    {dashboard.zones.map((zone) => <ZoneCard zone={zone} key={zone.id} />)}

    <section className="my-copa-list"><div><p className="eyebrow">Programa personal</p><h2>Historial</h2></div>
      {completedMatches.length > 0 && <><h3>Jugados</h3><div className="my-copa-match-grid is-completed">{completedMatches.map((match) => <MatchCard match={match} key={match.id} />)}</div></>}
      {completedMatches.length === 0 && <p className="my-copa-help">Todavía no tenés partidos jugados en esta edición.</p>}
    </section>
  </section>;
}

function NextMatchCard({ match, updatedAt }: { match: PlayerPortalMatch; updatedAt: string }) {
  const location = match.court?.venue;
  return <article className="my-copa-next">
    <div className="my-copa-next-copy"><p className="eyebrow">Tu próximo partido</p><h2>{match.status === 'IN_PROGRESS' ? 'Estás jugando ahora' : match.estimatedAt ? formatTime(match.estimatedAt) : 'Horario a confirmar'}</h2><p className="my-copa-queue">{match.status === 'IN_PROGRESS' ? 'Partido en juego' : match.matchesAhead === 0 ? 'Sos el próximo partido en esta cancha' : `Quedan ${match.matchesAhead} ${match.matchesAhead === 1 ? 'partido' : 'partidos'} antes del tuyo`}</p><small>Hora aproximada. Estimación actualizada {formatTime(updatedAt)}; puede variar según la duración de los partidos.</small></div>
    <div className="my-copa-next-details"><p><span>Rival</span><strong>{match.opponent?.name ?? 'A definir'}</strong>{match.opponent?.players.length ? <small>{match.opponent.players.join(' · ')}</small> : null}</p><p><span>Sede y cancha</span><strong>{location?.name ?? 'Sede a confirmar'}{match.court ? ` · ${match.court.name}` : ''}</strong></p><p><span>Horario programado</span><strong>{formatDateTime(match.scheduledAt)}</strong></p>{location && <a href={mapsLink(location)} target="_blank" rel="noreferrer">Cómo llegar</a>}</div>
  </article>;
}

function MatchCard({ match, tentative = false }: { match: PlayerPortalMatch; tentative?: boolean }) {
  return <article className="my-copa-match"><div><span className="my-copa-match-sequence">P{match.sequence}</span><p>{match.category} · {stageLabel(match.stage, match.zoneName)}</p></div><h3>{match.opponent?.name ?? 'Rival a definir'}</h3><p>{match.status === 'PLAYED' && match.score ? `${match.score.own} – ${match.score.opponent}` : formatDateTime(match.estimatedAt ?? match.scheduledAt)}</p><small>{match.court?.venue?.name ?? 'Sede a confirmar'}{match.court ? ` · ${match.court.name}` : ''}</small>{tentative && <span className="my-copa-match-note">Horario tentativo</span>}</article>;
}

function ZoneCard({ zone }: { zone: PlayerPortalZone }) {
  return <section className="my-copa-zone">
    <header className="my-copa-zone-heading"><div><p className="eyebrow">Tu zona</p><h2>{zone.category} · {zone.name}</h2></div><span>Clasifican {zone.qualifiersPerZone}</span></header>
    <div className="my-copa-zone-block">
      <h3>Posiciones</h3>
      <div className="my-copa-zone-table-scroll">
        <table className="my-copa-zone-table">
          <thead><tr><th>Pos.</th><th>Equipo</th><th>PJ</th><th>G</th><th>P</th><th>Dif.</th><th>Pts.</th></tr></thead>
          <tbody>{zone.standings.map((row) => <tr key={row.registrationId} className={row.own ? 'is-own' : undefined}><td><strong>{row.position}</strong></td><td><strong>{row.team.name}</strong>{row.own && <span>Tu equipo</span>}</td><td>{row.played}</td><td>{row.wins}</td><td>{row.losses}</td><td>{signed(row.pointsFor - row.pointsAgainst)}</td><td><strong>{row.tablePoints}</strong></td></tr>)}</tbody>
        </table>
      </div>
    </div>
    <div className="my-copa-zone-block">
      <h3>Partidos y resultados</h3>
      <div className="my-copa-zone-match-grid">{zone.matches.map((match) => <article className="my-copa-zone-match" key={match.id}><div><span>P{match.sequence}</span><strong>{zoneMatchResult(match.status, match.homeScore, match.awayScore)}</strong></div><p><b>{match.home?.name ?? 'A definir'}</b><span>vs.</span><b>{match.away?.name ?? 'A definir'}</b></p><small>{formatDateTime(match.scheduledAt)} · {match.court?.venue?.name ?? 'Sede a confirmar'}{match.court ? ` · ${match.court.name}` : ''}</small></article>)}</div>
    </div>
    {zone.possibleNextMatches.length > 0 && <div className="my-copa-zone-block my-copa-possibilities">
      <div><p className="eyebrow">Si clasificás</p><h3>Posibles siguientes partidos</h3><p>El cruce definitivo depende de tu posición final en la zona.</p></div>
      <div className="my-copa-zone-match-grid">{zone.possibleNextMatches.map((match) => <article className="my-copa-zone-match is-possible" key={`${match.id}-${match.condition}`}><div><span>P{match.sequence}</span><strong>{stageLabel(match.stage, '')}</strong></div><h4>{match.condition}</h4><p><b>Rival: {match.opponent?.name ?? 'A definir'}</b></p><small>Horario tentativo · {formatDateTime(match.scheduledAt)} · {match.court?.venue?.name ?? 'Sede a confirmar'}{match.court ? ` · ${match.court.name}` : ''}</small></article>)}</div>
    </div>}
  </section>;
}

function firstName(value?: string) { return value?.trim().split(/\s+/)[0] || 'jugador/a'; }
function formatTime(value: string) { return new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit' }).format(new Date(value)); }
function formatDateTime(value: string | null) { return value ? new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value)) : 'A confirmar'; }
function stageLabel(stage: string, zoneName: string) { if (stage === 'QUARTERFINAL') return 'Cuartos de final'; if (stage === 'SEMIFINAL') return 'Semifinal'; if (stage === 'FINAL') return 'Final'; return zoneName; }
function zoneMatchResult(status: string, homeScore: number | null, awayScore: number | null) { if (homeScore !== null && awayScore !== null) return `${homeScore} – ${awayScore}`; if (status === 'IN_PROGRESS') return 'En juego'; if (status === 'READY') return 'Programado'; return 'Pendiente'; }
function signed(value: number) { return value > 0 ? `+${value}` : String(value); }
function mapsLink(venue: { name: string; address: string | null; city: string | null; provinceName: string | null }) { return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([venue.name, venue.address, venue.city, venue.provinceName].filter(Boolean).join(', '))}`; }
function vapidKey(value: string) { const padding = '='.repeat((4 - value.length % 4) % 4); const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/'); const raw = window.atob(base64); return Uint8Array.from([...raw].map((character) => character.charCodeAt(0))); }
