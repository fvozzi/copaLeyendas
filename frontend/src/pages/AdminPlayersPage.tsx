import { useEffect, useState } from 'react';
import { AdminDataGrid } from '../components/AdminDataGrid';
import { AdminDialog } from '../components/AdminDialog';
import { createPlayer, deletePlayer, downloadPlayersExport, getLocalities, getPlayerPhoto, getPlayers, getTournaments, updatePlayer } from '../lib/api';
import { shirtModelLabels, shirtSizeLabels } from '../lib/content';
import type { Locality, Player, PlayerPayload, Tournament } from '../types';

const emptyForm = (tournamentId?: number): PlayerPayload => ({ fullName: '', dni: '', sex: 'FEMALE', country: 'Argentina', cuil: '', birthDate: '', phone: '', instagram: '', shirtSize: '', shirtModel: '', tournamentId, localityId: null });
const sexLabels = { FEMALE: 'Femenino', MALE: 'Masculino', OTHER: 'Otro / no binario' } as const;

export function AdminPlayersPage() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [localities, setLocalities] = useState<Locality[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [tournamentId, setTournamentId] = useState<number | undefined>();
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<PlayerPayload>(emptyForm());
  const [editing, setEditing] = useState<Player | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<{ url: string; name: string } | null>(null);
  const [loadingPhoto, setLoadingPhoto] = useState<number | null>(null);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  const openPhoto = async (player: Player, download = false) => {
    setLoadingPhoto(player.id);
    setError(null);
    try {
      const blob = await getPlayerPhoto(player.id);
      const url = URL.createObjectURL(blob);
      const extension = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as Record<string, string>)[blob.type] ?? 'bin';
      if (download) {
        const link = document.createElement('a');
        link.href = url; link.download = `${player.fullName.replace(/[^\p{L}\p{N} -]/gu, '')}.${extension}`;
        document.body.append(link); link.click(); link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else setPhoto({ url, name: player.fullName });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo abrir la foto.'); }
    finally { setLoadingPhoto(null); }
  };
  const load = (editionId = tournamentId) => getPlayers(search || undefined, editionId).then(setPlayers).catch((reason: Error) => setError(reason.message));
  useEffect(() => {
    Promise.all([getLocalities(), getTournaments()]).then(([localityItems, tournamentItems]) => {
      setLocalities(localityItems);
      setTournaments(tournamentItems);
      const selected = tournamentItems.find((item) => item.status === 'ACTIVE')?.id ?? tournamentItems[0]?.id;
      setTournamentId(selected);
      return getPlayers(undefined, selected);
    }).then(setPlayers).catch((reason: Error) => setError(reason.message));
  }, []);
  const openCreate = () => { setEditing(null); setForm(emptyForm(tournamentId)); setError(null); setModalError(null); setDialogOpen(true); };
  const openEdit = (player: Player) => {
    const assignment = player.assignments?.find((item) => item.tournamentId === tournamentId) ?? player.tournamentAssignment;
    setEditing(player);
    setForm({ fullName: player.fullName, dni: player.dni, sex: player.sex ?? 'FEMALE', country: player.country || 'Argentina', cuil: player.cuil ?? '', birthDate: player.birthDate ?? '', phone: player.phone ?? '', instagram: player.instagram ?? '', shirtSize: player.shirtSize ?? '', shirtModel: player.shirtModel ?? '', tournamentId: tournamentId ?? assignment?.tournamentId, localityId: assignment?.localityId ?? null });
    setError(null); setModalError(null); setDialogOpen(true);
  };
  const closeDialog = (force = false) => { if (saving && !force) return; setDialogOpen(false); setEditing(null); setForm(emptyForm(tournamentId)); setModalError(null); };
  const toPayload = (): PlayerPayload => {
    const payload = { ...form, cuil: form.cuil || '', birthDate: form.birthDate || undefined, phone: form.phone || undefined, instagram: form.instagram || undefined, shirtSize: form.shirtSize || undefined, shirtModel: form.shirtModel || null };
    if (!payload.tournamentId) delete payload.localityId;
    return payload;
  };
  const save = async (event: React.FormEvent<HTMLFormElement>) => { event.preventDefault(); setSaving(true); setModalError(null); try { if (editing) await updatePlayer(editing.id, toPayload()); else await createPlayer(toPayload()); closeDialog(true); await load(); } catch (reason) { setModalError(reason instanceof Error ? reason.message : 'No se pudo guardar el/la jugador/a.'); } finally { setSaving(false); } };
  const remove = async (player: Player) => { if (!window.confirm(`Se eliminará la ficha global de ${player.fullName} y sus participaciones. Si integra una pareja, el equipo debe tener antes un reemplazo cargado.`)) return; setError(null); try { await deletePlayer(player.id); await load(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo eliminar el/la jugador/a.'); } };
  const exportPlayers = async (kind: 'full' | 'insurance') => { try { await downloadPlayersExport(kind); } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo descargar el archivo.'); } };

  return <div className="admin-panel">
    <div className="panel-header"><div><p className="eyebrow">ABM</p><h1>Jugadores/as</h1></div><div className="list-actions"><button type="button" className="secondary-button" onClick={() => exportPlayers('insurance')}>Excel para seguro</button><button type="button" className="secondary-button" onClick={() => exportPlayers('full')}>Excel completo</button><button type="button" className="primary-button" onClick={openCreate}>Agregar jugador/a</button></div></div>
    <p className="field-hint">La ficha identifica a la persona. El equipo o localidad se asigna por edición, para conservar correctamente su historial en cada torneo.</p>
    <div className="toolbar"><input placeholder="Buscar por nombre, DNI o localidad" value={search} onChange={(event) => setSearch(event.target.value)} /><select aria-label="Edición del torneo" value={tournamentId ?? ''} onChange={(event) => { const value = event.target.value ? Number(event.target.value) : undefined; setTournamentId(value); void load(value); }}><option value="">Todas las ediciones</option>{tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}</select><button type="button" className="secondary-button" onClick={() => void load()}>Buscar</button></div>
    {error ? <div className="inline-state">{error}</div> : null}
    <section className="data-card players-data-card"><AdminDataGrid columns={[
      { label: 'Nombre y apellido', render: (item) => <strong>{item.fullName}</strong> },
      { label: 'Sexo', render: (item) => sexLabels[item.sex ?? 'FEMALE'] },
      { label: 'País', render: (item) => item.country || 'Argentina' },
      { label: 'DNI', render: (item) => item.dni },
      { label: 'CUIL', render: (item) => item.cuil ? `${item.cuil.slice(0, 2)}-${item.cuil.slice(2, 10)}-${item.cuil.slice(10)}` : <span className="status-chip status-draft">Falta</span> },
      { label: 'Nacimiento', sortValue: (item) => item.birthDate ?? '', render: (item) => item.birthDate ? item.birthDate.split('-').reverse().join('/') : '-' },
      { label: 'Equipo en esta edición', render: (item) => item.tournamentAssignment ? `${item.tournamentAssignment.locality.name}, ${item.tournamentAssignment.locality.provinceName}` : 'Sin asignar' },
      { label: 'Categoria', render: (item) => item.categoryName ?? 'Sin asignar' },
      { label: 'Celular', render: (item) => item.phone ?? '-' },
      { label: 'Instagram', render: (item) => item.instagram || '-' },
      { label: 'Marca / acuerdo', render: (item) => item.hasCommercialAgreement == null ? 'Sin datos' : item.hasCommercialAgreement ? item.commercialAgreementDetails || 'Marca no especificada' : 'Sin acuerdo' },
      { label: 'Camiseta', render: (item) => item.shirtModel ?? 'Sin asignar' },
      { label: 'Talle', render: (item) => item.shirtSize ?? '-' },
      { label: 'Foto', render: (item) => item.hasPhoto ? <div className="list-actions"><button className="inline-link" disabled={loadingPhoto !== null} onClick={() => void openPhoto(item)}>Ver foto</button><button className="inline-link" disabled={loadingPhoto !== null} onClick={() => void openPhoto(item, true)}>Descargar</button></div> : 'Sin foto' },
    ]} rows={players} onEdit={openEdit} onDelete={remove} emptyMessage="No hay jugadores/as cargados/as." preserveTableOnMobile /></section>
    {dialogOpen ? <AdminDialog title={editing ? 'Editar jugador/a' : 'Nuevo/a jugador/a'} onClose={() => closeDialog()}><form className="editor-form" onSubmit={save}>
      {modalError ? <div className="inline-state span-2" role="alert">{modalError}</div> : null}
      <label>Nombre y apellido<input value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} required /></label>
      <label>DNI<input value={form.dni} onChange={(event) => setForm({ ...form, dni: event.target.value })} required /></label>
      <label>Sexo<select value={form.sex} onChange={(event) => setForm({ ...form, sex: event.target.value as PlayerPayload['sex'] })} required><option value="FEMALE">Femenino</option><option value="MALE">Masculino</option><option value="OTHER">Otro / no binario</option></select></label>
      <label>País<input value={form.country ?? ''} onChange={(event) => setForm({ ...form, country: event.target.value })} required /></label>
      <label>CUIL<input inputMode="numeric" value={form.cuil ?? ''} onChange={(event) => setForm({ ...form, cuil: event.target.value })} placeholder="20-12345678-6" /></label>
      <label>Fecha de nacimiento<input type="date" value={form.birthDate ?? ''} onChange={(event) => setForm({ ...form, birthDate: event.target.value })} /></label>
      <label>Celular<input value={form.phone ?? ''} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
      <label>Instagram<input value={form.instagram ?? ''} onChange={(event) => setForm({ ...form, instagram: event.target.value })} /></label>
      <label>Edición del torneo<select value={form.tournamentId ?? ''} onChange={(event) => { const edition = event.target.value ? Number(event.target.value) : undefined; const assignment = editing?.assignments?.find((item) => item.tournamentId === edition); setForm({ ...form, tournamentId: edition, localityId: assignment?.localityId ?? null }); }}><option value="">Sin participación</option>{tournaments.map((tournament) => <option key={tournament.id} value={tournament.id}>{tournament.name}</option>)}</select></label>
      <label>Equipo / localidad en esa edición<select value={form.localityId ?? ''} disabled={!form.tournamentId} onChange={(event) => setForm({ ...form, localityId: event.target.value ? Number(event.target.value) : null })}><option value="">Sin asignar</option>{localities.map((locality) => <option key={locality.id} value={locality.id}>{locality.name}, {locality.provinceName}</option>)}</select></label>
      <label>Talle de camiseta<select value={form.shirtSize ?? ''} onChange={(event) => setForm({ ...form, shirtSize: event.target.value as PlayerPayload['shirtSize'] })}><option value="">Sin definir</option>{shirtSizeLabels.map((size) => <option key={size} value={size}>{size}</option>)}</select></label>
      <label>Modelo asignado<select value={form.shirtModel ?? ''} onChange={(event) => setForm({ ...form, shirtModel: event.target.value as PlayerPayload['shirtModel'] })}><option value="">Asignar automáticamente</option>{shirtModelLabels.map((model) => <option key={model} value={model}>{model}</option>)}</select></label>
      <div className="form-actions span-2"><button type="submit" className="primary-button" disabled={saving}>{saving ? 'Guardando...' : 'Guardar'}</button></div>
    </form></AdminDialog> : null}
    {photo ? <AdminDialog title={photo.name} onClose={() => setPhoto(null)}><img src={photo.url} alt={`Foto de ${photo.name}`} style={{ display: 'block', maxWidth: '100%', maxHeight: '70vh', margin: 'auto', objectFit: 'contain' }} /></AdminDialog> : null}
  </div>;
}
