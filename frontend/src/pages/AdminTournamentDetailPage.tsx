import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AdminDataGrid } from '../components/AdminDataGrid';
import { AdminDialog } from '../components/AdminDialog';
import { useAuth } from '../lib/auth';
import { addTournamentCategory, deleteTournamentZone, getCategories, getTournament, getVenues, updateTournamentCategory, updateTournamentZone } from '../lib/api';
import type { Category, TournamentCategory, TournamentDetail, TournamentZone, Venue } from '../types';

type CategoryPayload = { categoryId: number; pointsPerSet: number; setsToWin: number; zoneSize: number; zoneCount: number | null };
type ZonePayload = { tournamentCategoryId: number; venueId: number; name: string; capacity: number };

export function AdminTournamentDetailPage() {
  const { user } = useAuth(); const { id } = useParams(); const tournamentId = Number(id); const director = user?.role === 'DIRECTOR';
  const [item, setItem] = useState<TournamentDetail | null>(null); const [categories, setCategories] = useState<Category[]>([]); const [venues, setVenues] = useState<Venue[]>([]); const [categoryEdit, setCategoryEdit] = useState<TournamentCategory | null>(null); const [zoneEdit, setZoneEdit] = useState<TournamentZone | null>(null); const [categoryOpen, setCategoryOpen] = useState(false); const [zoneOpen, setZoneOpen] = useState(false); const [error, setError] = useState<string | null>(null);
  const [zoneError, setZoneError] = useState<string | null>(null);
  const load = () => { getTournament(tournamentId).then(setItem).catch((reason: Error) => setError(reason.message)); };
  const removeZone = async (zone: TournamentZone) => {
    if (!window.confirm(`¿Eliminar la zona ${zone.name} de ${zone.tournamentCategory.category.name}? Se borrarán sus partidos pendientes y los cruces eliminatorios pendientes de esa categoría. Al abrir Programa se reconstruirán según las zonas restantes.`)) return;
    setZoneError(null);
    try { await deleteTournamentZone(zone.id); load(); }
    catch (reason) { setZoneError(reason instanceof Error ? reason.message : 'No se pudo eliminar la zona.'); }
  };
  useEffect(() => { load(); if (director) { getCategories().then(setCategories); getVenues().then(setVenues); } }, [tournamentId, director]);
  if (!item) return <div className="admin-panel inline-state">{error ?? 'Cargando torneo...'}</div>;
  return <div className="admin-panel"><div className="panel-header"><div><p className="eyebrow">Torneo</p><h1>{item.name}</h1></div><Link to="/app/torneos" className="secondary-button">Volver</Link></div>{error && <div className="inline-state">{error}</div>}
    {director && item.status === 'DRAFT' && <section className="my-copa-lab"><div><p className="eyebrow">Laboratorio Mi Copa</p><h2>Probá la experiencia sin publicar el torneo</h2><p>Ingresá con el documento de una inscripción confirmada, revisá horarios y enviá una notificación real al teléfono.</p></div><Link className="primary-button" to={`/mi-copa?previewTournamentId=${item.id}`} target="_blank" rel="noreferrer">Probar Mi Copa</Link></section>}
    <div className="panel-header"><h2>Categorias</h2>{director && <div className="list-actions"><Link className="secondary-button" to="/app/distribucion">Armado de zonas</Link><button className="primary-button" onClick={() => { setCategoryEdit(null); setCategoryOpen(true); }}>Agregar categoria</button></div>}</div><section className="data-card"><AdminDataGrid rows={item.categories} emptyMessage="No hay categorias configuradas." columns={[{ label: 'Categoria', render: (category) => <strong>{category.category.name}</strong> }, { label: 'Formato', render: (category) => `${category.setsToWin} set · ${category.pointsPerSet} tantos` }, { label: 'Zonificación', render: (category) => `${category.methodology === 'ROUND_ROBIN' ? 'Todos contra todas' : 'Metodología Provincia'} · clasifican ${category.qualifiersPerZone ?? 2}` }]} renderActions={(category) => director ? <button className="inline-link" onClick={() => { setCategoryEdit(category); setCategoryOpen(true); }}>Editar</button> : <span>-</span>} /></section>
    <div className="panel-header"><h2>Zonas</h2><p className="field-hint">Se crean desde Armado de zonas; aquí podés corregir nombre, sede o cupo.</p></div>{zoneError && <div className="inline-state" role="alert">{zoneError}</div>}<section className="data-card"><AdminDataGrid rows={item.zones} emptyMessage="Usá Armado de zonas para crear las zonas y los partidos con las parejas confirmadas." columns={[{ label: 'Zona', render: (zone) => <strong>{zone.name}</strong> }, { label: 'Categoria', render: (zone) => zone.tournamentCategory.category.name }, { label: 'Sede', render: (zone) => zone.venue.name }, { label: 'Cupo', render: (zone) => zone.capacity }]} renderActions={(zone) => <>{director && <><button className="inline-link" onClick={() => { setZoneEdit(zone); setZoneOpen(true); }}>Editar</button><button className="danger-link" onClick={() => void removeZone(zone)}>Eliminar</button></>}<Link className="inline-link" to={`/app/zonas/${zone.id}`}>Partidos</Link></>} /></section>
    {categoryOpen && <AdminDialog title="Categoria" onClose={() => setCategoryOpen(false)}><CategoryForm categories={categories} editing={categoryEdit} onSave={async (value) => { if (categoryEdit) await updateTournamentCategory(categoryEdit.id, value); else await addTournamentCategory(tournamentId, value); setCategoryOpen(false); load(); }} /></AdminDialog>}{zoneOpen && zoneEdit && <AdminDialog title="Zona" onClose={() => setZoneOpen(false)}><ZoneForm categories={item.categories} venues={venues} editing={zoneEdit} onSave={async (value) => { await updateTournamentZone(zoneEdit.id, value); setZoneOpen(false); load(); }} /></AdminDialog>}
  </div>;
}

function CategoryForm({ categories, editing, onSave }: { categories: Category[]; editing: TournamentCategory | null; onSave: (value: CategoryPayload) => Promise<void> }) {
  const [value, setValue] = useState<CategoryPayload>({ categoryId: editing?.categoryId ?? 0, pointsPerSet: editing?.pointsPerSet ?? 25, setsToWin: editing?.setsToWin ?? 1, zoneSize: editing?.zoneSize ?? 4, zoneCount: editing?.zoneCount ?? null });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); if (saving) return;
    setSaving(true); setError(null);
    try { await onSave(value); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar la categoría.'); }
    finally { setSaving(false); }
  };
  return <form className="editor-form" onSubmit={save}>
    {error && <div className="inline-state span-2" role="alert">{error}</div>}
    <label className="span-2">Categoría<select value={value.categoryId} disabled={!!editing} onChange={(event) => setValue({ ...value, categoryId: Number(event.target.value) })}><option value="0">Seleccionar</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
    <label>Tantos<input type="number" value={value.pointsPerSet} onChange={(event) => setValue({ ...value, pointsPerSet: Number(event.target.value) })} /></label>
    <label>Sets<input type="number" value={value.setsToWin} onChange={(event) => setValue({ ...value, setsToWin: Number(event.target.value) })} /></label>
    <p className="field-hint span-2">Las zonas se calculan automáticamente según las parejas confirmadas: primero zonas de 3, luego de 4 y, cuando haga falta, una combinación exacta.</p>
    <div className="span-2 form-actions"><button className="primary-button" disabled={saving || !value.categoryId}>{saving ? 'Guardando...' : 'Guardar'}</button></div>
  </form>;
}
function ZoneForm({ categories, venues, editing, onSave }: { categories: TournamentDetail['categories']; venues: Venue[]; editing: TournamentZone | null; onSave: (value: ZonePayload) => Promise<void> }) {
  const [value, setValue] = useState<ZonePayload>({ tournamentCategoryId: editing?.tournamentCategoryId ?? 0, venueId: editing?.venueId ?? 0, name: editing?.name ?? '', capacity: editing?.capacity ?? 4 });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); if (saving) return;
    setSaving(true); setError(null);
    try { await onSave(value); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar la zona.'); }
    finally { setSaving(false); }
  };
  return <form className="editor-form" onSubmit={save}>
    {error && <div className="inline-state span-2" role="alert">{error}</div>}
    <label>Nombre<input value={value.name} onChange={(event) => setValue({ ...value, name: event.target.value })} required /></label>
    <label>Sede<select value={value.venueId} onChange={(event) => setValue({ ...value, venueId: Number(event.target.value) })} required><option value="0">Seleccionar</option>{venues.filter((venue) => venue.active).map((venue) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}</select></label>
    {editing && <p className="field-hint span-2">Al cambiar la sede, los partidos pendientes pasan a sus canchas. Si hay superposiciones, se mueven al siguiente horario libre, incluso fuera de los turnos previstos. Los partidos jugados mantienen su cancha y horario.</p>}
    <label>Categoria<select value={value.tournamentCategoryId} disabled={!!editing} onChange={(event) => setValue({ ...value, tournamentCategoryId: Number(event.target.value) })} required><option value="0">Seleccionar</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.category.name}</option>)}</select></label>
    <label>Cupo<input type="number" value={value.capacity} onChange={(event) => setValue({ ...value, capacity: Number(event.target.value) })} /></label>
    <div className="span-2 form-actions"><button className="primary-button" disabled={saving || !value.venueId || !value.tournamentCategoryId}>{saving ? 'Guardando...' : 'Guardar zona'}</button></div>
  </form>;
}
