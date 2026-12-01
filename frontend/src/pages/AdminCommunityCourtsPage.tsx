import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { AdminDataGrid } from '../components/AdminDataGrid';
import { getAdminCommunityCourts } from '../lib/api';
import { useAuth } from '../lib/auth';
import { communityCourtOrganizationLabels, communityCourtTypeLabels } from '../lib/court-directory';
import type { AdminCommunityCourt } from '../types';

export function AdminCommunityCourtsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<AdminCommunityCourt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user?.role !== 'DIRECTOR') {
      setLoading(false);
      return;
    }
    getAdminCommunityCourts().then(setItems).catch((reason: Error) => setError(reason.message)).finally(() => setLoading(false));
  }, [user?.role]);

  if (user?.role !== 'DIRECTOR') return <Navigate to="/app" replace />;
  return <div className="admin-panel">
    <div className="panel-header"><div><p className="eyebrow">Directorio público</p><h1>Directorio de canchas</h1></div><Link className="primary-button" to="/canchas/nueva">Agregar cancha</Link></div>
    <p className="field-hint">Estas son las fichas geográficas y comunitarias visibles en el mapa público. Son independientes de las canchas operativas utilizadas para programar partidos.</p>
    {error && <div className="inline-state" role="alert">{error}</div>}
    <section className="data-card"><AdminDataGrid rows={items} emptyMessage={loading ? 'Cargando canchas...' : 'No hay canchas en el directorio.'} columns={[
      { label: 'Nombre', render: (item) => <strong>{item.name}</strong> },
      { label: 'Institución', render: (item) => <><strong>{item.institutionName}</strong><br /><small>{item.organizationType ? communityCourtOrganizationLabels[item.organizationType] : 'Sin informar'}</small></> },
      { label: 'Tipo', render: (item) => item.courtType ? communityCourtTypeLabels[item.courtType] : 'Sin informar' },
      { label: 'Ubicación', render: (item) => `${item.locality}, ${item.province}` },
      { label: 'Estado', render: (item) => <span className={`status-chip ${item.active ? 'status-live' : 'status-draft'}`}>{item.active ? 'Visible' : 'Oculta'}</span> },
    ]} renderActions={(item) => <Link className="inline-link" to={`/app/directorio-canchas/${item.id}/editar`}>Editar</Link>} /></section>
  </div>;
}
