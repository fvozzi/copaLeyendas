import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { AdminDataGrid } from '../components/AdminDataGrid';
import { deleteAdminCommunityCourt, getAdminCommunityCourts } from '../lib/api';
import { useAuth } from '../lib/auth';
import { communityCourtOrganizationLabels, communityCourtTypeLabels } from '../lib/court-directory';
import type { AdminCommunityCourt } from '../types';

export function AdminCommunityCourtsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<AdminCommunityCourt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (user?.role !== 'DIRECTOR') {
      setLoading(false);
      return;
    }
    getAdminCommunityCourts().then(setItems).catch((reason: Error) => setError(reason.message)).finally(() => setLoading(false));
  }, [user?.role]);

  const remove = async (item: AdminCommunityCourt) => {
    if (!window.confirm(`¿Eliminar definitivamente “${item.name}”?\n\nTambién se borrarán sus fotos y su escudo. Esta acción no se puede deshacer.`)) return;
    setError(null); setDeletingId(item.id);
    try {
      await deleteAdminCommunityCourt(item.id);
      setItems((current) => current.filter((court) => court.id !== item.id));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo eliminar la cancha.');
    } finally { setDeletingId(null); }
  };

  const filteredItems = useMemo(() => filterAdminCommunityCourts(items, search), [items, search]);

  if (user?.role !== 'DIRECTOR') return <Navigate to="/app" replace />;
  return <div className="admin-panel">
    <div className="panel-header"><div><p className="eyebrow">Directorio público</p><h1>Directorio de canchas</h1></div><Link className="primary-button" to="/canchas/nueva">Agregar cancha</Link></div>
    <p className="field-hint">Estas son las fichas geográficas y comunitarias visibles en el mapa público. Son independientes de las canchas operativas utilizadas para programar partidos.</p>
    {error && <div className="inline-state" role="alert">{error}</div>}
    <div className="toolbar"><input type="search" aria-label="Buscar cancha del directorio" placeholder="Buscar por cancha, institución, tipo o ubicación" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
    <section className="data-card"><AdminDataGrid rows={filteredItems} emptyMessage={loading ? 'Cargando canchas...' : search.trim() ? 'No hay canchas que coincidan con la búsqueda.' : 'No hay canchas en el directorio.'} columns={[
      { label: 'Nombre', render: (item) => <strong>{item.name}</strong> },
      { label: 'Institución', render: (item) => <><strong>{item.institutionName}</strong><br /><small>{item.organizationType ? communityCourtOrganizationLabels[item.organizationType] : 'Sin informar'}</small></> },
      { label: 'Tipo', render: (item) => item.courtType ? communityCourtTypeLabels[item.courtType] : 'Sin informar' },
      { label: 'Ubicación', render: (item) => `${item.locality}, ${item.province}` },
      { label: 'Estado', render: (item) => <span className={`status-chip ${item.active ? 'status-live' : 'status-draft'}`}>{item.active ? 'Visible' : 'Oculta'}</span> },
    ]} renderActions={(item) => <><Link className="inline-link" to={`/app/directorio-canchas/${item.id}/editar`}>Editar</Link><button type="button" className="danger-link" disabled={deletingId === item.id} onClick={() => void remove(item)}>{deletingId === item.id ? 'Eliminando...' : 'Eliminar'}</button></>} /></section>
  </div>;
}

export function filterAdminCommunityCourts(items: AdminCommunityCourt[], search: string) {
  const term = normalizeSearchText(search);
  if (!term) return items;
  return items.filter((item) => normalizeSearchText([
    item.name,
    item.institutionName,
    item.organizationType ? communityCourtOrganizationLabels[item.organizationType] : '',
    item.courtType ? communityCourtTypeLabels[item.courtType] : '',
    item.country,
    item.province,
    item.locality,
    item.active ? 'Visible' : 'Oculta',
  ].join(' ')).includes(term));
}

function normalizeSearchText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
}
