import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AdminDataGrid } from '../components/AdminDataGrid';
import { AdminDialog } from '../components/AdminDialog';
import { cancelMatchStart, getTournamentOperationPlayers, getTournamentOperations, getTournaments, openMatchCleanPhoto, openMatchResultPhoto, replaceMatchPhoto, saveMatchResult, startMatch } from '../lib/api';
import { pairPlayerNames } from '../lib/pair-display';
import { clearMatchStartDraft, loadMatchStartDraft, saveMatchStartDraft } from '../lib/match-start-draft';
import type { Tournament, TournamentOperations, TournamentScheduleSlot, VenuePlayerRosterItem } from '../types';

const pairName = (slot: TournamentScheduleSlot, side: 'home' | 'away') => {
  const pair = side === 'home' ? slot.match?.homeRegistration : slot.match?.awayRegistration;
  return pair ? `${pair.locality.name} · ${pairPlayerNames(pair)}` : 'A definir';
};
const byScheduledTime = (left: TournamentScheduleSlot, right: TournamentScheduleSlot) => {
  const leftTime = left.scheduledAt ? new Date(left.scheduledAt).getTime() : Number.POSITIVE_INFINITY;
  const rightTime = right.scheduledAt ? new Date(right.scheduledAt).getTime() : Number.POSITIVE_INFINITY;
  return leftTime - rightTime || left.sequence - right.sequence;
};

export function AdminResultsPage() {
  const [data, setData] = useState<TournamentOperations | null>(null);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [selectedTournamentId, setSelectedTournamentId] = useState<number | null>(null);
  const [tournamentsLoaded, setTournamentsLoaded] = useState(false);
  const [venuePlayers, setVenuePlayers] = useState<VenuePlayerRosterItem[]>([]);
  const [playerSearch, setPlayerSearch] = useState('');
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [starting, setStarting] = useState<TournamentScheduleSlot | null>(null);
  const [editing, setEditing] = useState<TournamentScheduleSlot | null>(null);
  const [replacingPhoto, setReplacingPhoto] = useState<TournamentScheduleSlot | null>(null);
  const [scores, setScores] = useState({ home: '', away: '' });
  const [correctionPhoto, setCorrectionPhoto] = useState<File | null>(null);
  const [replacementPhoto, setReplacementPhoto] = useState<File | null>(null);
  const [startPhoto, setStartPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [startPhotoPreview, setStartPhotoPreview] = useState<string | null>(null);
  const startPhotoId = useId();
  const correctionPhotoId = useId();
  const replacementPhotoId = useId();
  const draftRestored = useRef(false);
  const startRequestInFlight = useRef(false);

  const load = async (tournamentId = selectedTournamentId ?? undefined) => {
    const result = await getTournamentOperations(tournamentId);
    setData(result);
  };
  useEffect(() => {
    void getTournaments().then((items) => {
      const available = items.filter((item) => item.status !== 'COMPLETED');
      const preferred = available.find((item) => item.status === 'ACTIVE') ?? available.find((item) => item.status === 'DRAFT') ?? null;
      setTournaments(available);
      setSelectedTournamentId(preferred?.id ?? null);
      setTournamentsLoaded(true);
    }).catch((reason: Error) => { setTournamentsLoaded(true); setError(reason.message); });
  }, []);
  useEffect(() => {
    if (!tournamentsLoaded) return;
    setData(null); setError(null); setRosterError(null);
    void load().catch((reason: Error) => setError(reason.message));
    void getTournamentOperationPlayers(selectedTournamentId ?? undefined).then(setVenuePlayers).catch((reason: Error) => setRosterError(reason.message));
  }, [selectedTournamentId, tournamentsLoaded]);
  useEffect(() => {
    if (!data || draftRestored.current) return;
    draftRestored.current = true;
    void loadMatchStartDraft().then((draft) => {
      if (!draft) return;
      const slot = data.slots.find((candidate) => candidate.matchId === draft.matchId && candidate.match?.status === 'READY');
      if (!slot) {
        void clearMatchStartDraft();
        return;
      }
      setStarting(slot);
      setStartPhoto(draft.photo);
    });
  }, [data]);
  useEffect(() => {
    if (!startPhoto || typeof URL.createObjectURL !== 'function') { setStartPhotoPreview(null); return; }
    const preview = URL.createObjectURL(startPhoto);
    setStartPhotoPreview(preview);
    return () => URL.revokeObjectURL(preview);
  }, [startPhoto]);

  const slots = useMemo(() => [...(data?.slots ?? [])].sort(byScheduledTime), [data]);
  const visibleVenuePlayers = useMemo(() => {
    const term = playerSearch.trim().toLocaleLowerCase('es');
    if (!term) return venuePlayers;
    return venuePlayers.filter((player) => [player.fullName, player.dni, player.phone, player.category, player.team, player.venueName]
      .some((value) => value.toLocaleLowerCase('es').includes(term)));
  }, [playerSearch, venuePlayers]);

  const begin = (slot: TournamentScheduleSlot) => {
    const played = slot.match?.status === 'PLAYED';
    setEditing(slot); setScores({ home: played ? String(slot.match?.homeScore ?? '') : '', away: played ? String(slot.match?.awayScore ?? '') : '' }); setCorrectionPhoto(null); setError(null); setNotice(null);
  };
  const beginStart = (slot: TournamentScheduleSlot) => {
    setStarting(slot); setStartPhoto(null); setError(null); setNotice(null);
    if (slot.matchId) void saveMatchStartDraft(slot.matchId, null);
  };
  const selectStartPhoto = (photo: File | null) => {
    setStartPhoto(photo);
    if (starting?.matchId) void saveMatchStartDraft(starting.matchId, photo);
  };
  const closeStart = () => {
    if (busy) return;
    setStarting(null); setStartPhoto(null);
    void clearMatchStartDraft();
  };
  const finishStart = (matchId: number, sequence: number, refreshed?: TournamentOperations) => {
    setData((current) => {
      const source = refreshed ?? current;
      if (!source) return source;
      if (refreshed) return refreshed;
      return {
        ...source,
        slots: source.slots.map((slot) => slot.matchId === matchId && slot.match ? {
          ...slot,
          match: { ...slot.match, status: 'IN_PROGRESS', startedAt: new Date().toISOString(), resultPhotoAvailable: true },
        } : slot),
      };
    });
    setStarting(null);
    setStartPhoto(null);
    setError(null);
    setNotice(`P${sequence} iniciado correctamente. Ya está disponible para cargar el resultado.`);
    void clearMatchStartDraft();
  };
  const start = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!starting?.matchId || !startPhoto || startRequestInFlight.current) return;
    const matchId = starting.matchId;
    const sequence = starting.sequence;
    startRequestInFlight.current = true;
    setBusy(true); setError(null);
    try {
      await startMatch(matchId, startPhoto);
      finishStart(matchId, sequence);
      // The optimistic update closes the dialog immediately. Refreshing the
      // complete operation board is secondary and must never undo that success.
      void load().catch(() => undefined);
    } catch (reason) {
      // A mobile network can drop the response after the server has already
      // committed the photo and start. Verify the authoritative state before
      // asking the leader to retry an operation that may already be complete.
      try {
        const refreshed = await getTournamentOperations(selectedTournamentId ?? undefined);
        const match = refreshed.slots.find((slot) => slot.matchId === matchId)?.match;
        if (match?.status === 'IN_PROGRESS' || match?.status === 'PLAYED') {
          finishStart(matchId, sequence, refreshed);
          return;
        }
        setData(refreshed);
      } catch {
        // Keep the original request error: it is the most useful message when
        // the verification request also cannot reach the server.
      }
      setError(reason instanceof Error ? reason.message : 'No se pudo iniciar el partido.');
    } finally {
      startRequestInFlight.current = false;
      setBusy(false);
    }
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing?.matchId || scores.home === '' || scores.away === '' || (editing.match?.status === 'PLAYED' && !editing.match.resultSourcePhotoAvailable && !correctionPhoto)) return;
    setBusy(true); setError(null);
    try {
      await saveMatchResult(editing.matchId, Number(scores.home), Number(scores.away), correctionPhoto ?? undefined);
      setEditing(null);
      setCorrectionPhoto(null);
      setNotice(`P${editing.sequence} · Resultado guardado. La placa se genera en segundo plano.`);
      void load().catch(() => setError('Resultado guardado. Actualizá la lista para ver los cambios.'));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar el resultado.'); }
    finally { setBusy(false); }
  };
  const saveReplacementPhoto = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!replacingPhoto?.matchId || !replacementPhoto) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      await replaceMatchPhoto(replacingPhoto.matchId, replacementPhoto);
      const sequence = replacingPhoto.sequence;
      const wasPlayed = replacingPhoto.match?.status === 'PLAYED';
      setReplacingPhoto(null); setReplacementPhoto(null);
      await load();
      setNotice(`Se cambió la foto de P${sequence}${wasPlayed ? ' y se regeneró la placa final' : ''}.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo cambiar la foto.'); }
    finally { setBusy(false); }
  };
  const cancelStart = async (slot: TournamentScheduleSlot) => {
    if (!slot.matchId || !window.confirm(`¿Cancelar el inicio de P${slot.sequence}?\n\nEl partido volverá a quedar listo para iniciar y se eliminará su foto inicial. Después podrás corregir el resultado del partido anterior.`)) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      await cancelMatchStart(slot.matchId);
      if (editing?.matchId === slot.matchId) { setEditing(null); setCorrectionPhoto(null); }
      await load();
      setNotice(`Se canceló el inicio de P${slot.sequence}. Ya podés corregir el partido anterior.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo cancelar el inicio del partido.'); }
    finally { setBusy(false); }
  };

  if (!data) return <div className="admin-panel inline-state">{error ?? 'Cargando partidos...'}</div>;
  const venueNames = [...new Set(data.courts.flatMap((court) => court.venue?.name ? [court.venue.name] : []))];
  return <div className="admin-panel court-results-page">
    <div className="panel-header"><div><p className="eyebrow">Operación de cancha</p><h1>Cargar resultados</h1><p>{data.tournament?.name ?? 'No hay un torneo activo o en borrador.'}</p></div>{tournaments.length > 0 && <label className="result-tournament-selector">Edición<select value={selectedTournamentId ?? ''} onChange={(event) => setSelectedTournamentId(Number(event.target.value))}>{tournaments.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.status === 'ACTIVE' ? 'Activo' : 'Borrador'}</option>)}</select></label>}</div>
    {tournaments.find((item) => item.id === selectedTournamentId)?.status === 'DRAFT' && <div className="inline-state status-review" role="status"><strong>Modo de prueba:</strong> estás operando un torneo en borrador. Los resultados permiten probar el circuito sin publicarlo.</div>}
    {notice && <div className="inline-state status-success" role="status">{notice}</div>}
    {error && <div className="inline-state" role="alert">{error}</div>}
    {!data.tournament ? <div className="inline-state">No hay un torneo activo o en borrador.</div> : !data.courts.length ? <div className="inline-state">No tenés partidos en las sedes asignadas. Dirección debe asignarte desde Sedes.</div> : <>
      <section className="data-card result-court-selector"><div><span className="eyebrow">Sede asignada</span><h2>{venueNames.join(' / ') || 'Sede sin informar'}</h2></div><p className="field-hint">Todos los partidos de la sede · {slots.length} {slots.length === 1 ? 'partido' : 'partidos'}. La cancha programada se muestra solo como referencia.</p></section>
      <section className="data-card"><AdminDataGrid rows={slots} emptyMessage="No hay partidos programados en esta sede." columns={[
        { label: 'Horario', render: (slot) => slot.scheduledAt ? new Intl.DateTimeFormat('es-AR', { timeStyle: 'short', dateStyle: 'short' }).format(new Date(slot.scheduledAt)) : 'A definir' },
        { label: 'Partido', render: (slot) => <strong>P{slot.sequence} · {slot.tournamentCategory.category.name}</strong> },
        { label: 'Etapa', render: (slot) => slot.zoneName },
        { label: 'Local', render: (slot) => pairName(slot, 'home') },
        { label: 'Visitante', render: (slot) => pairName(slot, 'away') },
        { label: 'Cancha prevista', render: (slot) => slot.court ? `${slot.court.venue?.name ? `${slot.court.venue.name} · ` : ''}${slot.court.name}` : 'Sin asignar' },
        { label: 'Estado', render: (slot) => slot.match?.status === 'PLAYED' ? <strong>{slot.match.homeScore} - {slot.match.awayScore}</strong> : slot.match?.status === 'IN_PROGRESS' ? <span className="status-chip status-live"><span className="live-dot" />En juego</span> : slot.match?.status === 'READY' ? 'Listo para jugar' : 'A definir' },
      ]} renderActions={(slot) => <>{slot.match?.status === 'READY' && <button type="button" className="primary-button" disabled={busy} onClick={() => beginStart(slot)}>Iniciar partido</button>}{slot.match?.status === 'IN_PROGRESS' && <><button type="button" className="primary-button" disabled={busy} onClick={() => begin(slot)}>Cargar resultado</button><button type="button" className="danger-link" disabled={busy} onClick={() => void cancelStart(slot)}>Cancelar inicio</button></>}{slot.match?.status === 'PLAYED' && <button type="button" className="inline-link" disabled={busy} onClick={() => begin(slot)}>Editar resultado</button>}{['IN_PROGRESS', 'PLAYED'].includes(slot.match?.status ?? '') && <button type="button" className="inline-link" disabled={busy} onClick={() => { setReplacingPhoto(slot); setReplacementPhoto(null); setError(null); setNotice(null); }}>Cambiar foto</button>}{slot.match?.resultPhotoAvailable && <button type="button" className="inline-link" onClick={() => void openMatchResultPhoto(slot.matchId!)}>{slot.match.status === 'PLAYED' ? 'Foto con resultado' : 'Ver foto'}</button>}{slot.match?.status === 'PLAYED' && slot.match.resultCleanPhotoAvailable && <button type="button" className="inline-link" onClick={() => void openMatchCleanPhoto(slot.matchId!)}>Foto con logo</button>}</>} /></section>
      <section className="data-card venue-player-roster">
        <div className="section-heading"><div><p className="eyebrow">Consulta rápida</p><h2>Jugadoras de la sede</h2></div><span>{venuePlayers.length} {venuePlayers.length === 1 ? 'jugadora' : 'jugadoras'}</span></div>
        <div className="toolbar"><input aria-label="Buscar jugadora de la sede" placeholder="Buscar por jugadora, equipo, DNI, teléfono o categoría" value={playerSearch} onChange={(event) => setPlayerSearch(event.target.value)} /></div>
        {rosterError ? <div className="inline-state" role="alert">{rosterError}</div> : <AdminDataGrid rows={visibleVenuePlayers} emptyMessage={playerSearch ? 'No hay jugadoras que coincidan con la búsqueda.' : 'No hay jugadoras asignadas a esta sede.'} columns={[
          { label: 'Jugadora', render: (player) => <strong>{player.fullName}</strong> },
          { label: 'Equipo', render: (player) => player.team },
          { label: 'Categoría', render: (player) => player.category },
          { label: 'DNI', render: (player) => player.dni },
          { label: 'Teléfono', render: (player) => player.phone ? <a href={`tel:${player.phone.replace(/[^\d+]/g, '')}`}>{player.phone}</a> : '-' },
        ]} />}
      </section>
    </>}
    {starting?.match && <AdminDialog title={`Iniciar P${starting.sequence}`} className="result-start-dialog" onClose={closeStart}><form className="editor-form result-start-form" onSubmit={start} aria-busy={busy}>
      {error && <div className="inline-state span-2" role="alert">{error}</div>}
      <p className="field-hint span-2">Esta foto marca el inicio del partido y se publica inmediatamente como “En juego”.</p>
      <div className="match-photo-orientation span-2"><div><span>Izquierda · Local</span><strong>{pairName(starting, 'home')}</strong></div><div><span>Derecha · Visitante</span><strong>{pairName(starting, 'away')}</strong></div></div>
      <div className="span-2 result-photo-field">
        <strong>Foto inicial del partido</strong>
        <input id={startPhotoId} className="camera-input" type="file" accept="image/*" capture="environment" onChange={(event) => selectStartPhoto(event.target.files?.[0] ?? null)} />
        <label className={`camera-button${startPhoto ? ' has-photo' : ''}`} htmlFor={startPhotoId}><span aria-hidden="true">📷</span>{startPhoto ? 'Volver a sacar la foto' : 'Sacar foto con la cámara'}</label>
        {startPhotoPreview && <img className="result-photo-preview" src={startPhotoPreview} alt="Vista previa de la foto inicial" />}
        {startPhoto && <span className="camera-photo-ready" role="status">Foto lista para publicar</span>}
        <small>Ubicá a la pareja local a la izquierda y a la visitante a la derecha. Al finalizar agregaremos automáticamente equipos, tantos y logo.</small>
      </div>
      <div className="span-2 form-actions"><button type="submit" className="primary-button" disabled={busy || !startPhoto}>{busy ? 'Publicando... esperá la confirmación' : 'Publicar e iniciar partido'}</button></div>
    </form></AdminDialog>}
    {editing?.match && <AdminDialog title={`${editing.match.status === 'PLAYED' ? 'Editar resultado' : 'Resultado'} P${editing.sequence}`} onClose={() => { if (!busy) { setEditing(null); setCorrectionPhoto(null); } }}><form className="editor-form" onSubmit={save}>
      {error && <div className="inline-state span-2" role="alert">{error}</div>}
      <p className="field-hint span-2">{editing.tournamentCategory.category.name} · {editing.zoneName}</p>
      <label>{pairName(editing, 'home')}<input aria-label="Tantos local" type="number" min="0" max={editing.tournamentCategory.pointsPerSet} value={scores.home} onChange={(event) => setScores({ ...scores, home: event.target.value })} required /></label>
      <label>{pairName(editing, 'away')}<input aria-label="Tantos visitante" type="number" min="0" max={editing.tournamentCategory.pointsPerSet} value={scores.away} onChange={(event) => setScores({ ...scores, away: event.target.value })} required /></label>
      {editing.match.status === 'PLAYED' && !editing.match.resultSourcePhotoAvailable && <div className="span-2 result-photo-field"><strong>Foto original sin la placa</strong><input id={correctionPhotoId} type="file" accept="image/*" onChange={(event) => setCorrectionPhoto(event.target.files?.[0] ?? null)} required /><small>Este resultado fue cargado antes de que el sistema conservara la foto inicial. Seleccionala nuevamente para poder regenerar la placa corregida.</small></div>}
      <p className="field-hint span-2">Uno de los dos equipos debe llegar a {editing.tournamentCategory.pointsPerSet} tantos.</p>
      <p className="field-hint span-2">Al confirmar, el sistema editará la foto inicial con los equipos, los tantos y el logo de Copa Leyendas.</p>
      <div className="span-2 form-actions"><button className="primary-button" disabled={busy || scores.home === '' || scores.away === '' || (editing.match.status === 'PLAYED' && !editing.match.resultSourcePhotoAvailable && !correctionPhoto)}>{busy ? 'Generando placa...' : editing.match.status === 'PLAYED' ? 'Guardar corrección' : 'Confirmar resultado'}</button></div>
    </form></AdminDialog>}
    {replacingPhoto?.match && <AdminDialog title={`Cambiar foto de P${replacingPhoto.sequence}`} onClose={() => { if (!busy) { setReplacingPhoto(null); setReplacementPhoto(null); } }}><form className="editor-form" onSubmit={saveReplacementPhoto} aria-busy={busy}>
      {error && <div className="inline-state span-2" role="alert">{error}</div>}
      <p className="field-hint span-2">{replacingPhoto.match.status === 'PLAYED' ? 'La nueva foto reemplazará la original y la placa final se regenerará con el resultado actual.' : 'La nueva foto reemplazará la publicada para este partido en juego.'}</p>
      <div className="match-photo-orientation span-2"><div><span>Izquierda · Local</span><strong>{pairName(replacingPhoto, 'home')}</strong></div><div><span>Derecha · Visitante</span><strong>{pairName(replacingPhoto, 'away')}</strong></div></div>
      <div className="span-2 result-photo-field">
        <strong>Nueva foto del partido</strong>
        <input id={replacementPhotoId} className="camera-input" type="file" accept="image/*" capture="environment" onChange={(event) => setReplacementPhoto(event.target.files?.[0] ?? null)} />
        <label className={`camera-button${replacementPhoto ? ' has-photo' : ''}`} htmlFor={replacementPhotoId}><span aria-hidden="true">📷</span>{replacementPhoto ? 'Volver a sacar la foto' : 'Sacar nueva foto'}</label>
        {replacementPhoto && <span className="camera-photo-ready" role="status">Nueva foto lista</span>}
      </div>
      <div className="span-2 form-actions"><button type="submit" className="primary-button" disabled={busy || !replacementPhoto}>{busy ? (replacingPhoto.match.status === 'PLAYED' ? 'Regenerando placa...' : 'Cambiando foto...') : 'Confirmar cambio de foto'}</button></div>
    </form></AdminDialog>}
  </div>;
}
