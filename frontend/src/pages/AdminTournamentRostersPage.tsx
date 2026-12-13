import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AdminDialog } from '../components/AdminDialog';
import { getLocalities, getPlayers, getTournamentRosters, getTournaments, saveTournamentRoster } from '../lib/api';
import { preferredTournamentId, tournamentOptionLabel, visibleTournaments } from '../lib/tournament-selection';
import type { Locality, Player, Tournament, TournamentRosterOverview, TournamentRosterPayload, TournamentRosterTeam } from '../types';

type EditorState = {
  categoryId: number | '';
  localityId: number | '';
  playerIds: number[];
  previousCategoryId?: number;
  previousLocalityId?: number;
};

const emptyEditor = (): EditorState => ({ categoryId: '', localityId: '', playerIds: [] });
const registrationLabels: Record<string, string> = {
  RECEIVED: 'Recibida', UNDER_REVIEW: 'En revisión', CONFIRMED: 'Confirmada', WAITLIST: 'En espera', REJECTED: 'Rechazada',
};

function teamStatus(team: TournamentRosterTeam) {
  if (team.registrationStatus) return registrationLabels[team.registrationStatus] ?? team.registrationStatus;
  if (team.accessGrantStatus === 'ACTIVE') return 'Invitación enviada';
  if (team.accessGrantStatus === 'USED') return 'Inscripción iniciada';
  return 'Carga administrativa';
}

function statusClass(team: TournamentRosterTeam) {
  if (team.registrationStatus === 'CONFIRMED') return 'status-live';
  if (team.registrationStatus === 'REJECTED' || team.accessGrantStatus === 'REVOKED') return 'status-inactive';
  if (team.registrationStatus || team.accessGrantStatus) return 'status-review';
  return 'status-draft';
}

export function AdminTournamentRostersPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [tournamentId, setTournamentId] = useState<number | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [overview, setOverview] = useState<TournamentRosterOverview | null>(null);
  const [localities, setLocalities] = useState<Locality[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<number | ''>('');
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editor, setEditor] = useState<EditorState>(emptyEditor());
  const [playerSearch, setPlayerSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([getTournaments(), getLocalities(), getPlayers()]).then(([editionItems, localityItems, playerItems]) => {
      setTournaments(editionItems);
      setLocalities(localityItems.filter((item) => item.active));
      setPlayers(playerItems);
      setTournamentId(preferredTournamentId(editionItems) || null);
    }).catch((reason: Error) => setError(reason.message));
  }, []);

  useEffect(() => {
    if (!tournamentId) { setOverview(null); return; }
    setError(null);
    void getTournamentRosters(tournamentId).then(setOverview).catch((reason: Error) => setError(reason.message));
  }, [tournamentId]);

  const filteredTeams = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('es');
    return (overview?.teams ?? []).filter((team) => {
      if (categoryFilter && team.categoryId !== categoryFilter) return false;
      if (!term) return true;
      return `${team.localityName} ${team.provinceName} ${team.categoryName} ${team.players.map((player) => player.fullName).join(' ')}`.toLocaleLowerCase('es').includes(term);
    });
  }, [overview, categoryFilter, search]);

  const visiblePlayers = useMemo(() => {
    const term = playerSearch.trim().toLocaleLowerCase('es');
    return players.filter((player) => !term || `${player.fullName} ${player.dni}`.toLocaleLowerCase('es').includes(term));
  }, [players, playerSearch]);

  const openCreate = () => {
    setEditor({ ...emptyEditor(), categoryId: categoryFilter || overview?.summaries[0]?.categoryId || '' });
    setPlayerSearch('');
    setModalError(null);
    setDialogOpen(true);
  };
  const openEdit = (team: TournamentRosterTeam) => {
    setEditor({
      categoryId: team.categoryId ?? '', localityId: team.localityId,
      playerIds: team.players.map((player) => player.id),
      previousCategoryId: team.categoryId ?? undefined, previousLocalityId: team.localityId,
    });
    setPlayerSearch('');
    setModalError(null);
    setDialogOpen(true);
  };
  const togglePlayer = (playerId: number) => {
    setEditor((current) => {
      if (current.playerIds.includes(playerId)) return { ...current, playerIds: current.playerIds.filter((id) => id !== playerId) };
      if (current.playerIds.length >= 3) return current;
      return { ...current, playerIds: [...current.playerIds, playerId] };
    });
  };
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!tournamentId || !editor.categoryId || !editor.localityId || editor.playerIds.length < 2) {
      setModalError('Selecciona edición, categoría, equipo y al menos dos jugadores/as.');
      return;
    }
    const payload: TournamentRosterPayload = {
      tournamentId, categoryId: editor.categoryId, localityId: editor.localityId,
      playerIds: editor.playerIds,
      previousCategoryId: editor.previousCategoryId, previousLocalityId: editor.previousLocalityId,
    };
    setSaving(true);
    setModalError(null);
    try {
      const nextOverview = await saveTournamentRoster(payload);
      setOverview(nextOverview);
      setPlayers(await getPlayers());
      setDialogOpen(false);
      setEditor(emptyEditor());
    } catch (reason) {
      setModalError(reason instanceof Error ? reason.message : 'No se pudo guardar el equipo.');
    } finally {
      setSaving(false);
    }
  };

  return <div className="admin-panel tournament-rosters-page">
    <div className="panel-header">
      <div><p className="eyebrow">Edición del torneo</p><h1>Equipos por categoría</h1></div>
      <button type="button" className="primary-button" onClick={openCreate} disabled={!overview?.summaries.length}>Configurar equipo</button>
    </div>
    <p className="field-hint">Acá se define quién representa a cada equipo/localidad y en qué categoría participa en esta edición. El padrón de Jugadores/as queda independiente.</p>
    <div className="toolbar roster-main-toolbar">
      <label>Edición<select value={tournamentId ?? ''} onChange={(event) => { setTournamentId(event.target.value ? Number(event.target.value) : null); setCategoryFilter(''); }}><option value="">Seleccionar edición</option>{visibleTournaments(tournaments, showCompleted).map((item) => <option key={item.id} value={item.id}>{tournamentOptionLabel(item)}</option>)}</select></label>
      <label>Categoría<select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value ? Number(event.target.value) : '')}><option value="">Todas las categorías</option>{overview?.summaries.map((item) => <option key={item.categoryId} value={item.categoryId}>{item.categoryName}</option>)}</select></label>
      <label>Buscar<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Equipo, localidad o jugador/a" /></label>
      <label className="checkbox-row tournament-completed-toggle"><input type="checkbox" checked={showCompleted} onChange={(event) => { const checked = event.target.checked; setShowCompleted(checked); if (!checked && tournaments.find((item) => item.id === tournamentId)?.status === 'COMPLETED') setTournamentId(preferredTournamentId(tournaments.filter((item) => item.status !== 'COMPLETED')) || null); }} /> Mostrar finalizados</label>
    </div>
    {error ? <div className="inline-state" role="alert">{error}</div> : null}
    {overview ? <section className="roster-category-summary" aria-label="Avance de categorías">
      {overview.summaries.map((item) => {
        const target = item.plannedTeamCount || item.teamCount || 1;
        const percentage = Math.min(100, Math.round((item.teamCount / target) * 100));
        const over = item.plannedTeamCount > 0 && item.teamCount > item.plannedTeamCount;
        return <button type="button" key={item.categoryId} className={`roster-summary-card ${categoryFilter === item.categoryId ? 'is-selected' : ''} ${over ? 'is-over' : ''}`} onClick={() => setCategoryFilter(categoryFilter === item.categoryId ? '' : item.categoryId)}>
          <span>{item.categoryName}</span>
          <strong>{item.teamCount}<small> / {item.plannedTeamCount || 'sin meta'} equipos</small></strong>
          <span className="roster-progress"><i style={{ width: `${percentage}%` }} /></span>
          <em>{item.confirmedTeamCount} confirmados · {item.registeredTeamCount} inscriptos · {item.playerCount} jugadores/as</em>
          {over ? <b>Supera la planificación por {item.teamCount - item.plannedTeamCount}</b> : null}
        </button>;
      })}
    </section> : null}
    <section className="roster-team-list">
      <header><div><h2>Equipos</h2><p>{filteredTeams.length} visibles de {overview?.teams.length ?? 0}</p></div><Link className="secondary-button" to="/app/jugadoras">Abrir padrón de jugadores/as</Link></header>
      {!filteredTeams.length ? <div className="inline-state">Todavía no hay equipos para estos filtros.</div> : <div className="roster-team-grid">{filteredTeams.map((team) => <details className="roster-team-card" key={`${team.categoryId}:${team.localityId}`}>
        <summary><strong>{team.localityName}</strong><span aria-hidden="true">+</span></summary>
        <div className="roster-team-card-body">
          <div className="roster-team-card-header"><div><p className="eyebrow">{team.categoryName}</p><span>{team.provinceName}</span></div><span className={`status-chip ${statusClass(team)}`}>{teamStatus(team)}</span></div>
          <ol>{team.players.map((player) => <li key={player.id}><strong>{player.fullName}</strong><small>DNI {player.dni}</small></li>)}</ol>
          {!team.players.length ? <p className="roster-empty-team">Pendiente de completar jugadores/as.</p> : null}
          <button type="button" className="secondary-button" onClick={() => openEdit(team)}>Configurar</button>
        </div>
      </details>)}</div>}
    </section>
    {dialogOpen ? <AdminDialog title={editor.previousLocalityId ? 'Editar equipo' : 'Configurar equipo'} onClose={() => !saving && setDialogOpen(false)} className="roster-editor-dialog"><form className="editor-form roster-editor" onSubmit={save}>
      {modalError ? <div className="inline-state span-2" role="alert">{modalError}</div> : null}
      <label>Edición<input value={overview?.tournament.name ?? ''} disabled /></label>
      <label>Categoría<select value={editor.categoryId} onChange={(event) => setEditor({ ...editor, categoryId: event.target.value ? Number(event.target.value) : '' })} required><option value="">Seleccionar</option>{overview?.summaries.map((item) => <option key={item.categoryId} value={item.categoryId}>{item.categoryName}</option>)}</select></label>
      <label className="span-2">Equipo / localidad<select value={editor.localityId} onChange={(event) => setEditor({ ...editor, localityId: event.target.value ? Number(event.target.value) : '' })} required><option value="">Seleccionar</option>{localities.map((item) => <option key={item.id} value={item.id}>{item.name}, {item.provinceName}</option>)}</select></label>
      <div className="span-2 roster-player-field">
        <div><strong>Jugadores/as</strong><span>{editor.playerIds.length} de 3 seleccionados</span></div>
        <input value={playerSearch} onChange={(event) => setPlayerSearch(event.target.value)} placeholder="Buscar por nombre o DNI" />
        <div className="roster-player-picker">{visiblePlayers.map((player) => {
          const checked = editor.playerIds.includes(player.id);
          const assignment = player.assignments?.find((item) => item.tournamentId === tournamentId);
          return <label key={player.id} className={checked ? 'is-selected' : ''}><input type="checkbox" checked={checked} disabled={!checked && editor.playerIds.length >= 3} onChange={() => togglePlayer(player.id)} /><span><strong>{player.fullName}</strong><small>DNI {player.dni}{assignment ? ` · actualmente en ${assignment.locality.name}${assignment.category ? ` / ${assignment.category.name}` : ''}` : ''}</small></span></label>;
        })}</div>
      </div>
      <p className="field-hint span-2">Cada equipo debe tener dos jugadores/as y puede sumar un/a suplente. Si una persona ya participa en otro equipo de esta edición, el sistema validará el cambio antes de moverla.</p>
      <div className="form-actions span-2"><button type="submit" className="primary-button" disabled={saving}>{saving ? 'Guardando...' : 'Guardar equipo'}</button></div>
    </form></AdminDialog> : null}
  </div>;
}
