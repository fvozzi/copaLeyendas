import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AdminDataGrid } from '../components/AdminDataGrid';
import { AdminDialog } from '../components/AdminDialog';
import { createTournament, deleteTournament, getTournaments, updateTournament } from '../lib/api';
import type { Tournament, TournamentPayload } from '../types';

const initial: TournamentPayload = { name: '', feePerPlayer: 15000, startsAt: '', endsAt: '', playingDays: [], city: 'Ciudad de Buenos Aires', status: 'DRAFT' };
const money = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });
const statusLabel = (status: Tournament['status']) => status === 'DRAFT' ? 'Borrador' : status === 'ACTIVE' ? 'Activo' : 'Finalizado';

export function AdminTournamentsPage() {
  const [items, setItems] = useState<Tournament[]>([]);
  const [form, setForm] = useState<TournamentPayload>(initial);
  const [editing, setEditing] = useState<Tournament | null>(null);
  const [open, setOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Tournament | null>(null);
  const [confirmation, setConfirmation] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const load = () => getTournaments().then(setItems).catch((reason: Error) => setError(reason.message));
  useEffect(() => { void load(); }, []);
  const close = () => { setOpen(false); setEditing(null); setForm(initial); };
  const edit = (item: Tournament) => {
    setEditing(item);
    setForm({ name: item.name, feePerPlayer: item.feePerPlayer, startsAt: item.startsAt ?? '', endsAt: item.endsAt ?? '', playingDays: item.playingDays ?? [], city: item.city ?? '', status: item.status });
    setOpen(true);
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      if (editing) await updateTournament(editing.id, form);
      else await createTournament(form);
      close();
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el torneo.');
    }
  };
  const remove = async () => {
    if (!pendingDelete || confirmation !== pendingDelete.name) return;
    setDeleting(true);
    setError(null);
    try {
      const result = await deleteTournament(pendingDelete.id);
      setPendingDelete(null);
      setConfirmation('');
      await load();
      setNotice(`Torneo eliminado junto con ${result.registrations} inscripciones, ${result.teams} equipos habilitados y ${result.players} perfiles exclusivos de la prueba.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo eliminar el torneo.');
    } finally {
      setDeleting(false);
    }
  };

  return <div className="admin-panel">
    <div className="panel-header"><div><p className="eyebrow">Competencia</p><h1>Torneos</h1></div><button className="primary-button" onClick={() => { setForm(initial); setOpen(true); }}>Nuevo torneo</button></div>
    {error && <div className="inline-state" role="alert">{error}</div>}
    {notice && <div className="inline-state inline-state-success" role="status">{notice}</div>}
    <section className="data-card"><AdminDataGrid rows={items} emptyMessage="No hay torneos cargados." columns={[
      { label: 'Torneo', render: (item) => <strong>{item.name}</strong> },
      { label: 'Tarifa por jugador/a', render: (item) => money.format(item.feePerPlayer) },
      { label: 'Fechas', render: (item) => item.startsAt ? `${item.startsAt}${item.endsAt ? ` al ${item.endsAt}` : ''}` : '-' },
      { label: 'Sede', render: (item) => item.city ?? '-' },
      { label: 'Estado', render: (item) => <span className={`status-chip ${item.status === 'ACTIVE' ? 'status-live' : item.status === 'COMPLETED' ? 'status-inactive' : 'status-draft'}`}>{statusLabel(item.status)}</span> },
    ]} renderActions={(item) => <>
      <button type="button" className="inline-link" onClick={() => edit(item)}>Editar</button>
      <Link className="inline-link" to={`/app/torneos/${item.id}`}>Abrir</Link>
      {item.status === 'DRAFT' ? <button type="button" className="danger-link" onClick={() => { setPendingDelete(item); setConfirmation(''); setError(null); }}>Eliminar</button> : null}
    </>} /></section>
    {open && <AdminDialog title={editing ? 'Editar torneo' : 'Nuevo torneo'} onClose={close}><form className="editor-form" onSubmit={save}>
      <label className="span-2">Nombre<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
      <label>Tarifa por jugador/a<input type="number" min="0" step="1" value={form.feePerPlayer ?? 15000} onChange={(event) => setForm({ ...form, feePerPlayer: Number(event.target.value) })} required /></label>
      <label>Estado<select value={form.status ?? 'DRAFT'} onChange={(event) => setForm({ ...form, status: event.target.value as TournamentPayload['status'] })}><option value="DRAFT">Borrador</option><option value="ACTIVE">Activo</option><option value="COMPLETED">Finalizado</option></select></label>
      <label>Inicio<input type="date" value={form.startsAt ?? ''} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} /></label>
      <label>Fin<input type="date" value={form.endsAt ?? ''} onChange={(event) => setForm({ ...form, endsAt: event.target.value })} /></label>
      <label className="span-2">Días de juego<input type="text" value={(form.playingDays ?? []).join(', ')} onChange={(event) => setForm({ ...form, playingDays: event.target.value.split(',').map((value) => value.trim()).filter(Boolean) })} placeholder="2027-11-21, 2027-11-22" /></label>
      <small className="field-hint span-2">Ingresá las fechas separadas por coma. El Programa usará estos días junto con el horario y cupo de cada sede.</small>
      <label className="span-2">Ciudad<input value={form.city ?? ''} onChange={(event) => setForm({ ...form, city: event.target.value })} /></label>
      <div className="span-2 form-actions"><button className="primary-button">{editing ? 'Guardar cambios' : 'Crear torneo'}</button></div>
    </form></AdminDialog>}
    {pendingDelete ? <AdminDialog title="Eliminar torneo de prueba" onClose={() => { if (!deleting) setPendingDelete(null); }}><div className="editor-form">
      <div className="span-2 complete-removal-warning"><strong>Esta acción es permanente.</strong><p>Se eliminarán el torneo, sus categorías, zonas, partidos, equipos habilitados, inscripciones, pagos y asignaciones. Las localidades y los jugadores/as preexistentes o con participación en otras ediciones se conservarán; los perfiles creados exclusivamente durante esta prueba también se limpiarán.</p></div>
      <p className="field-hint span-2">Sólo se permiten torneos en Borrador. Escribí exactamente <strong>{pendingDelete.name}</strong> para confirmar.</p>
      <label className="span-2">Nombre del torneo<input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoFocus /></label>
      <div className="form-actions span-2"><button type="button" className="secondary-button" disabled={deleting} onClick={() => setPendingDelete(null)}>Cancelar</button><button type="button" className="danger-button" disabled={deleting || confirmation !== pendingDelete.name} onClick={() => void remove()}>{deleting ? 'Eliminando...' : 'Eliminar definitivamente'}</button></div>
    </div></AdminDialog> : null}
  </div>;
}
