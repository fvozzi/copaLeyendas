import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { AdminDataGrid } from '../components/AdminDataGrid';
import { AdminDialog } from '../components/AdminDialog';
import { createAgendaCalendar, deleteAgendaEntry, getAdminAgenda, getTournaments, saveAgendaEntry } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { AgendaEntry, AgendaEntryPayload, AnnualAgenda, Tournament } from '../types';

const today = new Date().toISOString().slice(0, 10);
const emptyEntry = (calendarId = 0): AgendaEntryPayload => ({ calendarId, type: 'FRIENDLY', title: '', description: '', startsAt: today, endsAt: today, placeName: '', address: '', locality: '', province: '', country: 'Argentina', published: true, friendlySummary: '', friendlySlug: '' });

export function AdminAgendaPage() {
  const { user } = useAuth(); const [calendars, setCalendars] = useState<AnnualAgenda[]>([]); const [selectedId, setSelectedId] = useState(0); const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [entryOpen, setEntryOpen] = useState(false); const [calendarOpen, setCalendarOpen] = useState(false); const [editing, setEditing] = useState<AgendaEntry | null>(null); const [form, setForm] = useState<AgendaEntryPayload>(emptyEntry());
  const [flyer, setFlyer] = useState<File | null>(null); const [photos, setPhotos] = useState<File[]>([]); const [saving, setSaving] = useState(false); const [error, setError] = useState<string | null>(null);
  const [calendarForm, setCalendarForm] = useState({ year: new Date().getFullYear() + 1, title: `Calendario ${new Date().getFullYear() + 1}`, published: true });
  const load = async () => { const items = await getAdminAgenda(); setCalendars(items); setSelectedId((current) => current && items.some((item) => item.id === current) ? current : items[0]?.id ?? 0); };
  useEffect(() => { if (user?.role !== 'DIRECTOR') return; Promise.all([load(), getTournaments().then(setTournaments)]).catch((reason: Error) => setError(reason.message)); }, [user?.role]);
  const selected = calendars.find((item) => item.id === selectedId); const entries = useMemo(() => selected?.entries ?? [], [selected]);
  if (user?.role !== 'DIRECTOR') return <Navigate to="/app" replace />;
  const openNew = () => { setError(null); setEditing(null); setForm(emptyEntry(selectedId)); setFlyer(null); setPhotos([]); setEntryOpen(true); };
  const openEdit = (entry: AgendaEntry) => { setEditing(entry); setForm({ calendarId: entry.calendarId ?? selectedId, type: entry.type, title: entry.title, description: entry.description ?? '', startsAt: entry.startsAt, endsAt: entry.endsAt, placeName: entry.placeName, address: entry.address ?? '', locality: entry.locality, province: entry.province, country: entry.country, latitude: entry.latitude ?? undefined, longitude: entry.longitude ?? undefined, tournamentId: entry.tournamentId ?? undefined, published: entry.published ?? true, friendlySummary: entry.friendlyTournament?.summary ?? '', friendlySlug: entry.friendlyTournament?.slug ?? '' }); setFlyer(null); setPhotos([]); setEntryOpen(true); };
  const save = async (event: React.FormEvent) => { event.preventDefault(); setSaving(true); setError(null); try { await saveAgendaEntry(form, flyer, photos, editing?.id); setEntryOpen(false); await load(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar.'); } finally { setSaving(false); } };
  return <div className="admin-panel"><div className="panel-header"><div><p className="eyebrow">Contenido anual</p><h1>Calendario y torneos amigos</h1><p>Administrá las fechas públicas, flyers, lugares y bitácoras fotográficas.</p></div><div className="panel-actions"><button className="secondary-button" onClick={() => setCalendarOpen(true)}>Nuevo calendario</button><button type="button" className="primary-button" aria-expanded={entryOpen && !editing} disabled={!selectedId} onClick={openNew}>Agregar fecha</button></div></div>
    {error && <div className="form-error" role="alert">{error}</div>}
    <section className="data-card"><label>Calendario<select value={selectedId} onChange={(event) => setSelectedId(Number(event.target.value))}><option value="">Seleccionar</option>{calendars.map((calendar) => <option key={calendar.id} value={calendar.id}>{calendar.title}</option>)}</select></label></section>
    {calendarOpen && <AdminDialog title="Nuevo calendario" onClose={() => setCalendarOpen(false)}><form className="editor-form" onSubmit={async (event) => { event.preventDefault(); await createAgendaCalendar(calendarForm); setCalendarOpen(false); await load(); }}><label>Año<input type="number" min="2020" max="2100" value={calendarForm.year} onChange={(event) => setCalendarForm({ ...calendarForm, year: Number(event.target.value) })} /></label><label>Título<input value={calendarForm.title} onChange={(event) => setCalendarForm({ ...calendarForm, title: event.target.value })} /></label><label className="checkbox-row"><input type="checkbox" checked={calendarForm.published} onChange={(event) => setCalendarForm({ ...calendarForm, published: event.target.checked })} />Publicado</label><div className="span-2 form-actions"><button className="primary-button">Crear calendario</button></div></form></AdminDialog>}
    {entryOpen && <section className="data-card" aria-label={editing ? 'Editar fecha' : 'Nueva fecha'}>
      <div className="admin-dialog-header">
        <h2>{editing ? 'Editar fecha' : 'Nueva fecha'}</h2>
        <button type="button" className="ghost-button" disabled={saving} onClick={() => setEntryOpen(false)}>Cerrar</button>
      </div>
      <form className="editor-form" onSubmit={save}>
      <label>Tipo<select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as AgendaEntryPayload['type'], tournamentId: undefined })}><option value="FRIENDLY">Torneo amigo</option><option value="COPA_LEYENDAS">Edición Copa Leyendas</option></select></label><label>Título<input autoFocus value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required /></label>
      <label>Desde<input type="date" value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} required /></label><label>Hasta<input type="date" value={form.endsAt} onChange={(event) => setForm({ ...form, endsAt: event.target.value })} required /></label>
      <label>Lugar / club<input value={form.placeName} onChange={(event) => setForm({ ...form, placeName: event.target.value })} required /></label><label>Dirección<input value={form.address ?? ''} onChange={(event) => setForm({ ...form, address: event.target.value })} /></label>
      <label>Localidad<input value={form.locality} onChange={(event) => setForm({ ...form, locality: event.target.value })} required /></label><label>Provincia<input value={form.province} onChange={(event) => setForm({ ...form, province: event.target.value })} required /></label><label>País<input value={form.country} onChange={(event) => setForm({ ...form, country: event.target.value })} required /></label>
      <label>Latitud<input type="number" step="any" value={form.latitude ?? ''} onChange={(event) => setForm({ ...form, latitude: event.target.value ? Number(event.target.value) : undefined })} /></label><label>Longitud<input type="number" step="any" value={form.longitude ?? ''} onChange={(event) => setForm({ ...form, longitude: event.target.value ? Number(event.target.value) : undefined })} /></label>
      {form.type === 'COPA_LEYENDAS' && <label className="span-2">Edición vinculada<select value={form.tournamentId ?? ''} onChange={(event) => setForm({ ...form, tournamentId: event.target.value ? Number(event.target.value) : undefined })}><option value="">Sin vincular</option>{tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}</select></label>}
      <label className="span-2">Descripción<textarea value={form.description ?? ''} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
      {form.type === 'FRIENDLY' && <><label>URL pública<input value={form.friendlySlug ?? ''} onChange={(event) => setForm({ ...form, friendlySlug: event.target.value })} placeholder="se genera automáticamente" /></label><label>Resumen de la bitácora<textarea value={form.friendlySummary ?? ''} onChange={(event) => setForm({ ...form, friendlySummary: event.target.value })} /></label></>}
      <label>Flyer<input type="file" accept="image/*" required={!editing} onChange={(event) => setFlyer(event.target.files?.[0] ?? null)} />{editing?.flyerOriginalName && <small>Actual: {editing.flyerOriginalName}</small>}</label>
      {form.type === 'FRIENDLY' && <label>Fotos para la bitácora<input type="file" accept="image/*" multiple onChange={(event) => setPhotos(Array.from(event.target.files ?? []))} /><small>{photos.length ? `${photos.length} fotos nuevas` : `${editing?.friendlyTournament?.photos?.length ?? 0} fotos cargadas`}</small></label>}
      <label className="checkbox-row"><input type="checkbox" checked={form.published ?? true} onChange={(event) => setForm({ ...form, published: event.target.checked })} />Publicar en el calendario</label><div className="span-2 form-actions"><button className="primary-button" disabled={saving}>{saving ? 'Guardando...' : 'Guardar fecha'}</button></div>
      </form></section>}
    <section className="data-card"><AdminDataGrid rows={entries} emptyMessage="Todavía no hay fechas en este calendario." onEdit={openEdit} onDelete={(entry) => { if (window.confirm(`Se eliminará ${entry.title}.`)) deleteAgendaEntry(entry.id).then(load); }} columns={[
      { label: 'Fecha', render: (entry) => <strong>{entry.startsAt === entry.endsAt ? entry.startsAt : `${entry.startsAt} a ${entry.endsAt}`}</strong>, sortValue: (entry) => entry.startsAt },
      { label: 'Evento', render: (entry) => <><strong>{entry.title}</strong><small>{entry.type === 'FRIENDLY' ? 'Torneo amigo' : 'Edición Copa Leyendas'}</small></> },
      { label: 'Lugar', render: (entry) => `${entry.placeName} · ${entry.locality}` },
      { label: 'Publicación', render: (entry) => entry.published ? 'Publicada' : 'Borrador' },
      { label: 'Bitácora', render: (entry) => entry.friendlyTournament ? `${entry.friendlyTournament.photos?.length ?? 0} fotos` : '—' },
    ]} /></section>
  </div>;
}
