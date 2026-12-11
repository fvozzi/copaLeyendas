import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { AdminDataGrid } from '../components/AdminDataGrid';
import { confirmAndPublishAdminCommunityCourt, confirmCommunityCourtImport, deleteAdminCommunityCourt, getAdminCommunityCourtDuplicates, getAdminCommunityCourts, markAdminCommunityCourtReviewed, mergeAdminCommunityCourtDuplicate, mergeHighConfidenceAdminCommunityCourtDuplicates, previewCommunityCourtImport, searchCommunityCourtLocation } from '../lib/api';
import { useAuth } from '../lib/auth';
import { communityCourtOrganizationLabels, communityCourtTypeLabels, pelotaCountryGeocodingCode } from '../lib/court-directory';
import type { AdminCommunityCourtDuplicatePage, AdminCommunityCourtDuplicateSummary, AdminCommunityCourtPage, AdminCommunityCourtSummary, CommunityCourtImportAction, CommunityCourtImportPreview, CommunityCourtImportPreviewRow } from '../types';

const emptyPage: AdminCommunityCourtPage = { items: [], total: 0, page: 1, pageSize: 100, pages: 1, countries: [] };
const emptyDuplicatePage: AdminCommunityCourtDuplicatePage = { items: [], total: 0, page: 1, pageSize: 25, pages: 1, countries: [], highConfidencePairs: 0, highConfidenceRemovals: 0 };

export function AdminCommunityCourtsPage() {
  const { user } = useAuth();
  const [data, setData] = useState<AdminCommunityCourtPage>(emptyPage);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [publishingId, setPublishingId] = useState<number | null>(null);
  const [draftSearch, setDraftSearch] = useState('');
  const [search, setSearch] = useState('');
  const [country, setCountry] = useState('');
  const [locationFilter, setLocationFilter] = useState<'ALL' | 'CONFIRMED' | 'PENDING'>('ALL');
  const [reviewFilter, setReviewFilter] = useState<'ALL' | 'PENDING' | 'REVIEWED'>('ALL');
  const [page, setPage] = useState(1);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<CommunityCourtImportPreview | null>(null);
  const [selectedImportIds, setSelectedImportIds] = useState<Set<string>>(new Set());
  const [selectedReviewIds, setSelectedReviewIds] = useState<Set<string>>(new Set());
  const [coordinateOverrides, setCoordinateOverrides] = useState<Record<string, { latitude: number; longitude: number; locationConfirmed: boolean }>>({});
  const [importBusy, setImportBusy] = useState(false);
  const [geocodingProgress, setGeocodingProgress] = useState<{ done: number; total: number } | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [duplicateData, setDuplicateData] = useState<AdminCommunityCourtDuplicatePage | null>(null);
  const [duplicateCountry, setDuplicateCountry] = useState('');
  const [duplicateLoading, setDuplicateLoading] = useState(false);
  const [mergingPair, setMergingPair] = useState<string | null>(null);
  const [reviewingId, setReviewingId] = useState<number | null>(null);

  const load = useCallback(async (requestedPage = page) => {
    setLoading(true); setError(null);
    try {
      setData(await getAdminCommunityCourts({
        page: requestedPage,
        pageSize: 100,
        search: search || undefined,
        country: country || undefined,
        location: locationFilter === 'ALL' ? undefined : locationFilter,
        review: reviewFilter === 'ALL' ? undefined : reviewFilter,
      }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo cargar el directorio.'); }
    finally { setLoading(false); }
  }, [page, search, country, locationFilter, reviewFilter]);

  useEffect(() => {
    if (user?.role === 'DIRECTOR') void load();
    else setLoading(false);
  }, [user?.role, load]);

  const remove = async (item: AdminCommunityCourtSummary) => {
    if (!window.confirm(`¿Eliminar definitivamente “${item.name}”?\n\nTambién se borrarán sus fotos y su escudo. Esta acción no se puede deshacer.`)) return;
    setError(null); setDeletingId(item.id);
    try {
      await deleteAdminCommunityCourt(item.id);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo eliminar la cancha.');
    } finally { setDeletingId(null); }
  };

  const confirmAndPublish = async (item: AdminCommunityCourtSummary) => {
    const message = item.locationConfirmed
      ? `¿Publicar “${item.name}” con su ubicación actual?`
      : `¿Confirmar la ubicación actual y publicar “${item.name}”?\n\nUsá esta acción sólo si verificaste que el punto es correcto.`;
    if (!window.confirm(message)) return;
    setError(null); setPublishingId(item.id);
    try {
      const updated = await confirmAndPublishAdminCommunityCourt(item.id);
      setData((current) => ({ ...current, items: current.items.map((court) => court.id === updated.id ? updated : court) }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo confirmar y publicar la cancha.'); }
    finally { setPublishingId(null); }
  };

  const markReviewed = async (item: AdminCommunityCourtSummary) => {
    setError(null); setReviewingId(item.id);
    try {
      const updated = await markAdminCommunityCourtReviewed(item.id);
      setData((current) => ({ ...current, items: current.items.map((court) => court.id === updated.id ? updated : court) }));
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo marcar la cancha como revisada.'); }
    finally { setReviewingId(null); }
  };

  const loadDuplicates = async (requestedPage = duplicateData?.page ?? 1, requestedCountry = duplicateCountry) => {
    setDuplicateLoading(true); setError(null);
    try { setDuplicateData(await getAdminCommunityCourtDuplicates({ page: requestedPage, pageSize: emptyDuplicatePage.pageSize, country: requestedCountry || undefined })); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudieron buscar posibles duplicados.'); }
    finally { setDuplicateLoading(false); }
  };

  const mergeDuplicate = async (keep: AdminCommunityCourtDuplicateSummary, remove: AdminCommunityCourtDuplicateSummary) => {
    const warning = `Se conservará “${keep.name}” (#${keep.id}) y se eliminará “${remove.name}” (#${remove.id}).\n\nLas fotos, grupos y datos faltantes se pasarán a la ficha conservada. Antes de continuar conviene tener un backup reciente. ¿Fusionar?`;
    if (!window.confirm(warning)) return;
    setError(null); setMergingPair(`${keep.id}|${remove.id}`);
    try {
      await mergeAdminCommunityCourtDuplicate(keep.id, remove.id);
      setImportNotice(`Se fusionó la ficha #${remove.id} dentro de la #${keep.id}.`);
      await Promise.all([loadDuplicates(duplicateData?.page ?? 1), load(page)]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudieron fusionar las fichas.'); }
    finally { setMergingPair(null); }
  };

  const mergeAllHighConfidence = async () => {
    if (!duplicateData?.highConfidenceRemovals) return;
    const scope = duplicateCountry ? ` de ${duplicateCountry}` : '';
    const warning = `Se fusionarán todos los grupos de alta coincidencia${scope} y se eliminarán ${duplicateData.highConfidenceRemovals} fichas duplicadas.\n\nSe conservará automáticamente la ficha con más fotos y datos completos. Las fotos, grupos y referencias de las eliminadas se trasladarán a la principal. La operación se ejecuta en una única transacción.\n\nAntes de continuar conviene tener un backup reciente. ¿Continuar?`;
    if (!window.confirm(warning)) return;
    setError(null); setMergingPair('bulk');
    try {
      const result = await mergeHighConfidenceAdminCommunityCourtDuplicates(duplicateCountry || undefined);
      setImportNotice(`Se fusionaron ${result.mergedGroups} grupos y se eliminaron ${result.removed} fichas duplicadas.`);
      await Promise.all([loadDuplicates(1), load(page)]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudieron fusionar las coincidencias altas.'); }
    finally { setMergingPair(null); }
  };

  const chooseImportFile = async (file: File | null) => {
    if (!file) return;
    setError(null); setImportNotice(null); setImportPreview(null); setCoordinateOverrides({}); setSelectedImportIds(new Set()); setSelectedReviewIds(new Set());
    if (!file.name.toLocaleLowerCase('es').endsWith('.csv')) { setError('Seleccioná el archivo CSV de la base consolidada.'); return; }
    if (file.size > 3 * 1024 * 1024) { setError('El CSV supera el máximo de 3 MB.'); return; }
    setImportFile(file); setImportBusy(true);
    try {
      const preview = await previewCommunityCourtImport(file);
      applyImportPreview(preview, setImportPreview, setSelectedImportIds, setSelectedReviewIds);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo analizar el archivo.'); }
    finally { setImportBusy(false); }
  };

  const locateImportRows = async () => {
    if (!importFile || !importPreview) return;
    const pending = importPreview.rows.filter((row) => row.action === 'LOCATION_REQUIRED');
    if (!pending.length) return;
    setError(null); setImportNotice(null); setImportBusy(true); setGeocodingProgress({ done: 0, total: pending.length });
    const nextOverrides = { ...coordinateOverrides };
    const queryCache = new Map<string, { latitude: number; longitude: number } | null>();
    const localityPlacements = new Map<string, number>();
    let located = 0;
    for (let index = 0; index < pending.length; index += 1) {
      const row = pending[index];
      const query = [row.address, row.locality, row.province, row.country].filter(Boolean).join(', ');
      let coordinates = queryCache.get(query);
      if (coordinates === undefined) {
        try {
          const result = await searchCommunityCourtLocation({ query, countryCode: pelotaCountryGeocodingCode(row.country) });
          coordinates = { latitude: result.latitude, longitude: result.longitude };
        } catch { coordinates = null; }
        queryCache.set(query, coordinates);
      }
      if (coordinates) {
        const locationConfirmed = Boolean(row.address);
        const placementKey = normalizePlacementKey(row.locality, row.province);
        const placementIndex = locationConfirmed ? 0 : localityPlacements.get(placementKey) ?? 0;
        if (!locationConfirmed) localityPlacements.set(placementKey, placementIndex + 1);
        nextOverrides[row.recordId] = { ...offsetCoordinates(coordinates, placementIndex), locationConfirmed };
        located += 1;
      }
      setGeocodingProgress({ done: index + 1, total: pending.length });
    }
    try {
      const preview = await previewCommunityCourtImport(importFile, nextOverrides);
      setCoordinateOverrides(nextOverrides); applyImportPreview(preview, setImportPreview, setSelectedImportIds, setSelectedReviewIds);
      setImportNotice(`Se ubicaron ${located} de ${pending.length} registros. Los restantes siguen bloqueados.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo actualizar la previsualización.'); }
    finally { setImportBusy(false); setGeocodingProgress(null); }
  };

  const confirmImport = async () => {
    const totalSelected = new Set([...selectedImportIds, ...selectedReviewIds]).size;
    if (!importFile || !totalSelected) return;
    if (!window.confirm(`Se crearán ${totalSelected} fichas: ${selectedImportIds.size} normales y ${selectedReviewIds.size} marcadas para revisar. Las fichas para revisar se publicarán con un color especial en el mapa. Las coincidencias confirmadas como existentes no se modificarán. ¿Continuar?`)) return;
    setError(null); setImportNotice(null); setImportBusy(true);
    try {
      const result = await confirmCommunityCourtImport(importFile, [...selectedImportIds], [...selectedReviewIds], coordinateOverrides);
      setImportNotice(`${result.message}${result.skipped ? ` ${result.skipped} quedaron sin importar porque cambiaron o requieren revisión.` : ''}`);
      setImportPreview(null); setImportFile(null); setSelectedImportIds(new Set()); setSelectedReviewIds(new Set()); setCoordinateOverrides({});
      setPage(1); await load(1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo completar la importación.'); }
    finally { setImportBusy(false); }
  };

  if (user?.role !== 'DIRECTOR') return <Navigate to="/app" replace />;
  return <div className="admin-panel">
    <div className="panel-header"><div><p className="eyebrow">Directorio público</p><h1>Directorio de canchas</h1></div><div className="list-actions"><button type="button" className="secondary-button" disabled={duplicateLoading} onClick={() => duplicateData ? setDuplicateData(null) : void loadDuplicates(1)}>{duplicateData ? 'Cerrar duplicados' : duplicateLoading ? 'Buscando...' : 'Revisar duplicados'}</button><label className="secondary-button court-import-file">{importBusy ? 'Procesando...' : 'Importar CSV'}<input type="file" accept=".csv,text/csv" disabled={importBusy} onChange={(event) => void chooseImportFile(event.target.files?.[0] ?? null)} /></label><Link className="primary-button" to="/canchas/nueva">Agregar cancha</Link></div></div>
    <p className="field-hint">Estas son las fichas geográficas y comunitarias visibles en el mapa público. Son independientes de las canchas operativas utilizadas para programar partidos.</p>
    {error && <div className="inline-state" role="alert">{error}</div>}
    {importNotice && <div className="inline-state-success" role="status">{importNotice}</div>}
    {duplicateData && <section className="data-card court-duplicate-card">
      <div className="registrations-section-heading"><div><p className="eyebrow">Control de calidad</p><h2>Posibles duplicados</h2><p>Se comparan tipo, subtipo de Frontons.net, distancia, nombre y dirección. Las coincidencias altas pueden fusionarse juntas.</p></div><div className="court-duplicate-bulk"><strong>{duplicateData.total} pares · {duplicateData.highConfidenceRemovals} duplicados de alta coincidencia</strong>{duplicateData.highConfidenceRemovals > 0 && <button type="button" className="primary-button" disabled={mergingPair !== null} onClick={() => void mergeAllHighConfidence()}>{mergingPair === 'bulk' ? 'Fusionando...' : `Fusionar y eliminar ${duplicateData.highConfidenceRemovals} ${duplicateData.highConfidenceRemovals === 1 ? 'duplicado' : 'duplicados'}`}</button>}</div></div>
      <div className="toolbar"><select aria-label="Filtrar duplicados por país" value={duplicateCountry} onChange={(event) => { const next = event.target.value; setDuplicateCountry(next); void loadDuplicates(1, next); }}><option value="">Todos los países</option>{duplicateData.countries.map((item) => <option key={item} value={item}>{item}</option>)}</select></div>
      {duplicateData.items.length === 0 ? <div className="inline-state">No hay posibles duplicados con este filtro.</div> : <div className="court-duplicate-list">{duplicateData.items.map((pair) => <article className="court-duplicate-pair" key={`${pair.left.id}|${pair.right.id}`}>
        <div className="court-duplicate-reason"><span className={`status-chip ${pair.confidence === 'HIGH' ? 'status-live' : 'status-draft'}`}>{pair.confidence === 'HIGH' ? 'Alta coincidencia' : 'Revisar'}</span><strong>{pair.distanceMeters} m</strong><span>{pair.reasons.join(' ')}</span></div>
        <div className="court-duplicate-options"><DuplicateCourtOption court={pair.left} busy={mergingPair !== null} onKeep={() => void mergeDuplicate(pair.left, pair.right)} /><DuplicateCourtOption court={pair.right} busy={mergingPair !== null} onKeep={() => void mergeDuplicate(pair.right, pair.left)} /></div>
      </article>)}</div>}
      <div className="activity-pagination"><button type="button" className="secondary-button" disabled={duplicateData.page <= 1 || duplicateLoading} onClick={() => void loadDuplicates(duplicateData.page - 1)}>Anterior</button><span>Página {duplicateData.page} de {duplicateData.pages}</span><button type="button" className="secondary-button" disabled={duplicateData.page >= duplicateData.pages || duplicateLoading} onClick={() => void loadDuplicates(duplicateData.page + 1)}>Siguiente</button></div>
    </section>}
    {importPreview && <section className="data-card court-import-card">
      <div className="court-import-heading"><div><p className="eyebrow">Preimportación</p><h2>{importPreview.fileName}</h2><p>Los registros con coordenadas pueden importarse normalmente o quedar marcados para revisión. Las coincidencias altas ya existentes siguen bloqueadas.</p></div><button type="button" className="inline-link" disabled={importBusy} onClick={() => { setImportPreview(null); setImportFile(null); setSelectedImportIds(new Set()); setSelectedReviewIds(new Set()); setCoordinateOverrides({}); }}>Cerrar</button></div>
      <div className="court-import-stats"><span><strong>{importPreview.counts.total}</strong> registros</span><span className="import-ready"><strong>{importPreview.counts.ready}</strong> listos</span><span className="import-location"><strong>{importPreview.counts.locationRequired}</strong> sin ubicación</span><span><strong>{importPreview.counts.existing}</strong> existentes</span><span><strong>{importPreview.counts.review}</strong> a revisar</span><span><strong>{importPreview.counts.invalid}</strong> inválidos</span></div>
      {importPreview.counts.locationRequired > 0 && <div className="court-import-location"><div><strong>Completar ubicaciones</strong><p>Con dirección se busca el domicilio; sin dirección se usa el centro de la localidad. Ninguna ficha se importa sin coordenadas.</p></div><button type="button" className="secondary-button" disabled={importBusy} onClick={() => void locateImportRows()}>{geocodingProgress ? `Ubicando ${geocodingProgress.done}/${geocodingProgress.total}` : `Ubicar ${importPreview.counts.locationRequired} registros`}</button></div>}
      <div className="court-import-selection"><span>{selectedImportIds.size} normales · {selectedReviewIds.size} para revisar</span><div><button type="button" className="inline-link" onClick={() => { setSelectedImportIds(new Set(importPreview.rows.filter((row) => row.action === 'READY' && !row.requestedReview).map((row) => row.recordId))); setSelectedReviewIds(new Set(importPreview.rows.filter((row) => row.requestedReview && (row.action === 'READY' || row.action === 'REVIEW') && row.latitude !== null && row.longitude !== null).map((row) => row.recordId))); }}>Seleccionar listos</button><button type="button" className="inline-link" onClick={() => setSelectedReviewIds(new Set(importPreview.rows.filter((row) => row.action === 'REVIEW' && row.latitude !== null && row.longitude !== null).map((row) => row.recordId)))}>Seleccionar coincidencias a revisar</button><button type="button" className="inline-link" onClick={() => { setSelectedImportIds(new Set()); setSelectedReviewIds(new Set()); }}>Quitar selección</button></div></div>
      <div className="admin-data-grid-wrap preserve-table-mobile" role="region" aria-label="Previsualización de importación" tabIndex={0}><table className="admin-data-grid court-import-table"><thead><tr><th>Importar</th><th>Para revisar</th><th>Institución / cancha</th><th>Ubicación</th><th>Resultado</th><th>Coincidencia existente</th></tr></thead><tbody>{sortImportRows(importPreview.rows).map((row) => {
        const canImport = row.action === 'READY';
        const canImportForReview = (row.action === 'READY' || row.action === 'REVIEW') && row.latitude !== null && row.longitude !== null;
        return <tr key={row.recordId}><td>{canImport ? <input type="checkbox" aria-label={`Importar ${row.institutionName}`} checked={selectedImportIds.has(row.recordId)} onChange={(event) => { setSelectedImportIds((current) => toggleSetValue(current, row.recordId, event.target.checked)); if (event.target.checked) setSelectedReviewIds((current) => toggleSetValue(current, row.recordId, false)); }} /> : '—'}</td><td>{canImportForReview ? <input type="checkbox" aria-label={`Importar para revisar ${row.institutionName}`} checked={selectedReviewIds.has(row.recordId)} onChange={(event) => { setSelectedReviewIds((current) => toggleSetValue(current, row.recordId, event.target.checked)); if (event.target.checked) setSelectedImportIds((current) => toggleSetValue(current, row.recordId, false)); }} /> : '—'}</td><td><strong>{row.institutionName}</strong>{row.courtName && row.courtName !== row.institutionName ? <><br /><small>{row.courtName}</small></> : null}<br /><small>{row.recordId} · {row.sourceName ?? 'Sin fuente'}</small></td><td>{row.locality}, {row.province}<br /><small>{row.address ?? 'Sin dirección'} · {row.latitude !== null && row.longitude !== null ? `${row.latitude.toFixed(5)}, ${row.longitude.toFixed(5)}` : 'Sin coordenadas'} · {row.locationConfirmed ? 'Confirmada' : 'Por confirmar'}</small></td><td><span className={`status-chip import-status-${row.action.toLocaleLowerCase('es')}`}>{importActionLabel(row.action)}</span><br /><small>{row.reasons.join(' ')}</small></td><td>{row.existing ? <><strong>{row.existing.institutionName}</strong><br /><small>{row.existing.name} · {row.existing.locality} · {row.existing.photoCount} fotos · {row.existing.active ? 'Visible' : 'Oculta'}</small></> : '—'}</td></tr>;
      })}</tbody></table></div>
      <div className="form-actions"><button type="button" className="primary-button" disabled={importBusy || !(selectedImportIds.size + selectedReviewIds.size)} onClick={() => void confirmImport()}>{importBusy ? 'Procesando...' : `Importar ${new Set([...selectedImportIds, ...selectedReviewIds]).size} fichas`}</button></div>
    </section>}
    <form className="toolbar" onSubmit={(event) => { event.preventDefault(); setPage(1); const next = draftSearch.trim(); if (next === search) void load(1); else setSearch(next); }}><input type="search" aria-label="Buscar cancha del directorio" placeholder="Buscar por cancha, institución, tipo o ubicación" value={draftSearch} onChange={(event) => setDraftSearch(event.target.value)} /><select aria-label="Filtrar por país" value={country} onChange={(event) => { setPage(1); setCountry(event.target.value); }}><option value="">Todos los países</option>{data.countries.map((item) => <option key={item} value={item}>{item}</option>)}</select><select aria-label="Filtrar confirmación de ubicación" value={locationFilter} onChange={(event) => { setPage(1); setLocationFilter(event.target.value as typeof locationFilter); }}><option value="ALL">Todas las ubicaciones</option><option value="PENDING">Ubicación por confirmar</option><option value="CONFIRMED">Ubicación confirmada</option></select><select aria-label="Filtrar estado de revisión" value={reviewFilter} onChange={(event) => { setPage(1); setReviewFilter(event.target.value as typeof reviewFilter); }}><option value="ALL">Todos los estados</option><option value="PENDING">Requiere revisión</option><option value="REVIEWED">Revisadas</option></select><button className="secondary-button">Buscar</button></form>
    <section className="data-card"><div className="registrations-section-heading"><h2>Canchas</h2><p>{data.total} registros</p></div><AdminDataGrid rows={data.items} emptyMessage={loading ? 'Cargando canchas...' : search || country || locationFilter !== 'ALL' || reviewFilter !== 'ALL' ? 'No hay canchas que coincidan con los filtros.' : 'No hay canchas en el directorio.'} columns={[
      { label: 'Nombre', render: (item) => <strong>{item.name}</strong> },
      { label: 'Institución', render: (item) => <><strong>{item.institutionName}</strong><br /><small>{item.organizationType ? communityCourtOrganizationLabels[item.organizationType] : 'Sin informar'}</small></> },
      { label: 'Tipo', render: (item) => item.courtType ? communityCourtTypeLabels[item.courtType] : 'Sin informar' },
      { label: 'Ubicación', render: (item) => <>{item.locality}, {item.province}<br /><small>{item.locationConfirmed ? 'Ubicación confirmada' : 'Ubicación por confirmar'}</small></> },
      { label: 'Estado', render: (item) => <div className="status-chip-stack"><span className={`status-chip ${item.active ? 'status-live' : 'status-draft'}`}>{item.active ? 'Visible' : 'Oculta'}</span>{item.needsReview && <span className="status-chip status-review">Requiere revisión</span>}{!item.currentlyInUse && <span className="status-chip status-inactive">Fuera de actividad</span>}</div> },
    ]} renderActions={(item) => <>{item.needsReview && <button type="button" className="inline-link" disabled={reviewingId === item.id} onClick={() => void markReviewed(item)}>{reviewingId === item.id ? 'Guardando...' : 'Marcar revisada'}</button>}{!item.active && <button type="button" className="inline-link" disabled={publishingId === item.id} onClick={() => void confirmAndPublish(item)}>{publishingId === item.id ? 'Publicando...' : item.locationConfirmed ? 'Publicar' : 'Confirmar y publicar'}</button>}<Link className="inline-link" to={`/app/directorio-canchas/${item.id}/editar`}>Editar</Link><button type="button" className="danger-link" disabled={deletingId === item.id} onClick={() => void remove(item)}>{deletingId === item.id ? 'Eliminando...' : 'Eliminar'}</button></>} /><div className="activity-pagination"><button type="button" className="secondary-button" disabled={data.page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Anterior</button><span>Página {data.page} de {data.pages}</span><button type="button" className="secondary-button" disabled={data.page >= data.pages || loading} onClick={() => setPage((current) => current + 1)}>Siguiente</button></div></section>
  </div>;
}

function DuplicateCourtOption({ court, busy, onKeep }: { court: AdminCommunityCourtDuplicateSummary; busy: boolean; onKeep: () => void }) {
  return <div className="court-duplicate-option">
    <div><span className="status-chip">#{court.id} · {court.active ? 'Visible' : 'Oculta'}</span><h3>{court.name}</h3><strong>{court.institutionName}</strong></div>
    <p>{court.locality}, {court.province}, {court.country}<br /><small>{court.address ?? 'Sin dirección'} · {court.latitude.toFixed(5)}, {court.longitude.toFixed(5)}</small></p>
    <p><strong>{court.sourceSubtype ?? (court.courtType ? communityCourtTypeLabels[court.courtType] : 'Tipo sin informar')}</strong><br /><small>{court.photoCount} fotos · {court.sourceName ?? 'Sin fuente'}</small></p>
    <div className="list-actions"><Link className="inline-link" to={`/app/directorio-canchas/${court.id}/editar`} target="_blank">Ver ficha</Link>{court.sourceUrl && <a className="inline-link" href={court.sourceUrl} target="_blank" rel="noreferrer">Ver fuente</a>}</div>
    <button type="button" className="primary-button" disabled={busy} onClick={onKeep}>{busy ? 'Procesando...' : 'Conservar esta ficha'}</button>
  </div>;
}

export function filterAdminCommunityCourts(items: AdminCommunityCourtSummary[], search: string, locationFilter: 'ALL' | 'CONFIRMED' | 'PENDING' = 'ALL') {
  const term = normalizeSearchText(search);
  return items.filter((item) => {
    if (locationFilter === 'CONFIRMED' && !item.locationConfirmed) return false;
    if (locationFilter === 'PENDING' && item.locationConfirmed) return false;
    if (!term) return true;
    return normalizeSearchText([
    item.name,
    item.institutionName,
    item.organizationType ? communityCourtOrganizationLabels[item.organizationType] : '',
    item.courtType ? communityCourtTypeLabels[item.courtType] : '',
    item.country,
    item.province,
    item.locality,
    item.locationConfirmed ? 'Ubicación confirmada' : 'Ubicación por confirmar',
    item.needsReview ? 'Requiere revisión' : 'Revisada',
    item.currentlyInUse ? 'En actividad' : 'Fuera de actividad',
    item.active ? 'Visible' : 'Oculta',
    ].join(' ')).includes(term);
  });
}

function normalizeSearchText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
}

function applyImportPreview(preview: CommunityCourtImportPreview, setPreview: (preview: CommunityCourtImportPreview) => void, setSelected: (ids: Set<string>) => void, setReviewSelected: (ids: Set<string>) => void) {
  setPreview(preview);
  setSelected(new Set(preview.rows.filter((row) => row.action === 'READY' && !row.requestedReview).map((row) => row.recordId)));
  setReviewSelected(new Set(preview.rows.filter((row) => row.requestedReview && (row.action === 'READY' || row.action === 'REVIEW') && row.latitude !== null && row.longitude !== null).map((row) => row.recordId)));
}

function toggleSetValue(current: Set<string>, value: string, enabled: boolean) {
  const next = new Set(current);
  if (enabled) next.add(value); else next.delete(value);
  return next;
}

function sortImportRows(rows: CommunityCourtImportPreviewRow[]) {
  const order: Record<CommunityCourtImportAction, number> = { REVIEW: 0, LOCATION_REQUIRED: 1, INVALID: 2, EXISTING: 3, READY: 4 };
  return [...rows].sort((left, right) => order[left.action] - order[right.action] || `${left.province}|${left.locality}|${left.institutionName}`.localeCompare(`${right.province}|${right.locality}|${right.institutionName}`, 'es'));
}

function importActionLabel(action: CommunityCourtImportAction) {
  return ({ READY: 'Lista', LOCATION_REQUIRED: 'Falta ubicación', EXISTING: 'Ya existe', REVIEW: 'Revisar posible duplicado', INVALID: 'Inválida' } as const)[action];
}

function normalizePlacementKey(locality: string, province: string) {
  return normalizeSearchText(`${locality}|${province}`);
}

export function offsetCoordinates(coordinates: { latitude: number; longitude: number }, index: number) {
  if (index === 0) return coordinates;
  const ring = Math.ceil(Math.sqrt(index));
  const angle = index * 2.399963229728653;
  const latitudeOffset = Math.cos(angle) * ring * 0.0007;
  const longitudeScale = Math.max(Math.cos(coordinates.latitude * Math.PI / 180), 0.35);
  const longitudeOffset = Math.sin(angle) * ring * 0.0007 / longitudeScale;
  return {
    latitude: Math.round((coordinates.latitude + latitudeOffset) * 1_000_000) / 1_000_000,
    longitude: Math.round((coordinates.longitude + longitudeOffset) * 1_000_000) / 1_000_000,
  };
}
