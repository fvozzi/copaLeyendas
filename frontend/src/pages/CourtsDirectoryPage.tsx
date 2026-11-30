import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CourtMap } from '../components/CourtMap';
import { getPublicCourts, resolveApiAssetUrl } from '../lib/api';
import { ageRangeLabel, communityCourtOrganizationLabels, communityCourtTypeLabels, communityGenderLabels, courtFeatureLabels, southAmericanCountries } from '../lib/court-directory';
import type { CommunityCourt, CommunityCourtType, CommunityPlayerGender } from '../types';

export function CourtsDirectoryPage() {
  const [courts, setCourts] = useState<CommunityCourt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [country, setCountry] = useState('');
  const [courtType, setCourtType] = useState<CommunityCourtType | ''>('');
  const [gender, setGender] = useState<CommunityPlayerGender | ''>('');
  const [age, setAge] = useState('');
  const [currentlyInUse, setCurrentlyInUse] = useState(false);
  const [hasSchool, setHasSchool] = useState(false);
  const [hasPhotos, setHasPhotos] = useState(false);
  const [hasContact, setHasContact] = useState(false);
  const [userPosition, setUserPosition] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [selectedCourtId, setSelectedCourtId] = useState<number | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(() => !isMobileViewport());
  const [mobileView, setMobileView] = useState<'map' | 'list'>('map');

  useEffect(() => {
    getPublicCourts().then(setCourts).catch((reason: Error) => setError(reason.message)).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const media = window.matchMedia('(max-width: 640px)');
    const updateForViewport = (event: MediaQueryListEvent) => setFiltersOpen(!event.matches);
    media.addEventListener('change', updateForViewport);
    return () => media.removeEventListener('change', updateForViewport);
  }, []);

  const filtered = useMemo(() => filterCommunityCourts(courts, {
    search, country, courtType, gender, age: age === '' ? undefined : Number(age), currentlyInUse, hasSchool, hasPhotos, hasContact,
  }), [courts, search, country, courtType, gender, age, currentlyInUse, hasSchool, hasPhotos, hasContact]);
  const distances = useMemo(() => new Map(courts.map((court) => [court.id, userPosition ? distanceInKilometers(userPosition, court) : null])), [courts, userPosition]);
  const visible = useMemo(() => userPosition
    ? [...filtered].sort((left, right) => (distances.get(left.id) ?? Infinity) - (distances.get(right.id) ?? Infinity))
    : filtered, [filtered, distances, userPosition]);
  const stats = useMemo(() => calculateDirectoryStats(courts), [courts]);
  const totalPlayers = visible.reduce((total, court) => total + court.totalPlayers, 0);
  const activeFilterCount = [search, country, courtType, gender, age, currentlyInUse, hasSchool, hasPhotos, hasContact, userPosition].filter(Boolean).length;
  const selectCourt = (court: CommunityCourt) => {
    setSelectedCourtId(court.id); setMobileView('map');
    window.setTimeout(() => document.getElementById('court-directory-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };
  const locate = () => {
    if (userPosition) { setUserPosition(null); setLocationError(null); return; }
    if (!navigator.geolocation) { setLocationError('Tu navegador no permite obtener la ubicación.'); return; }
    setLocating(true); setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setUserPosition({ latitude: coords.latitude, longitude: coords.longitude }); setLocating(false); },
      () => { setLocationError('No pudimos obtener tu ubicación. Revisá el permiso del navegador.'); setLocating(false); },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 300_000 },
    );
  };
  const clearFilters = () => {
    setSearch(''); setCountry(''); setCourtType(''); setGender(''); setAge(''); setCurrentlyInUse(false); setHasSchool(false);
    setHasPhotos(false); setHasContact(false); setUserPosition(null); setLocationError(null);
  };
  const activeFilters = [
    search && { label: `Búsqueda: ${search}`, clear: () => setSearch('') },
    country && { label: country, clear: () => setCountry('') },
    courtType && { label: communityCourtTypeLabels[courtType], clear: () => setCourtType('') },
    gender && { label: communityGenderLabels[gender], clear: () => setGender('') },
    age && { label: `${age} años`, clear: () => setAge('') },
    currentlyInUse && { label: 'En uso', clear: () => setCurrentlyInUse(false) },
    hasSchool && { label: 'Con escuelita', clear: () => setHasSchool(false) },
    hasPhotos && { label: 'Con fotos', clear: () => setHasPhotos(false) },
    hasContact && { label: 'Con contacto', clear: () => setHasContact(false) },
    userPosition && { label: 'Por distancia', clear: () => setUserPosition(null) },
  ].filter(Boolean) as { label: string; clear: () => void }[];

  return <section className="content-band court-directory-page">
    <header className="court-directory-hero">
      <div><p className="eyebrow">Mapa comunitario</p><h1>Canchas de pelota paleta</h1><p>Encontrá dónde jugar, conocé su comunidad y ayudanos a construir el mapa más completo de canchas.</p></div>
      <Link to="/canchas/nueva" className="primary-button">Dar de alta una cancha</Link>
    </header>

    <section className="court-directory-stats" aria-label="Indicadores del directorio">
      <article><strong>{stats.courts}</strong><span>Canchas</span></article>
      <article><strong>{stats.localities}</strong><span>Localidades</span></article>
      <article><strong>{stats.players.toLocaleString('es-AR')}</strong><span>Jugadores/as informados</span></article>
      <button type="button" className={hasSchool ? 'is-active' : ''} aria-pressed={hasSchool} onClick={() => setHasSchool((current) => !current)}><strong>{stats.withSchool}</strong><span>Con escuelita</span></button>
    </section>

    <div className={`court-directory-filter-panel${filtersOpen ? ' is-open' : ''}`}>
      <div className="court-directory-filter-primary">
        <label>Buscar<input type="search" placeholder="Cancha, localidad o provincia" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <button type="button" className="court-directory-filter-toggle" aria-expanded={filtersOpen} aria-controls="court-directory-filters" onClick={() => setFiltersOpen((current) => !current)}>
          <span>Filtros{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span><span className="filter-toggle-icon" aria-hidden="true">⌄</span>
        </button>
      </div>
      <div className="court-directory-quick-filters" aria-label="Filtros rápidos">
        <button type="button" className={userPosition ? 'is-active' : ''} aria-pressed={Boolean(userPosition)} onClick={locate} disabled={locating}>{locating ? 'Ubicando...' : 'Cerca mío'}</button>
        <button type="button" className={currentlyInUse ? 'is-active' : ''} aria-pressed={currentlyInUse} onClick={() => setCurrentlyInUse((current) => !current)}>En uso</button>
        <button type="button" className={hasSchool ? 'is-active' : ''} aria-pressed={hasSchool} onClick={() => setHasSchool((current) => !current)}>Con escuelita</button>
        <button type="button" className={hasPhotos ? 'is-active' : ''} aria-pressed={hasPhotos} onClick={() => setHasPhotos((current) => !current)}>Con fotos</button>
        <button type="button" className={hasContact ? 'is-active' : ''} aria-pressed={hasContact} onClick={() => setHasContact((current) => !current)}>Con contacto</button>
      </div>
      {locationError && <p className="court-directory-location-error" role="alert">{locationError}</p>}
      {filtersOpen && <section id="court-directory-filters" className="court-directory-filters" aria-label="Filtros de canchas">
        <label>País<select value={country} onChange={(event) => setCountry(event.target.value)}><option value="">Todos</option>{southAmericanCountries.map((item) => <option key={item.code} value={item.name}>{item.name}</option>)}</select></label>
        <label>Tipo<select value={courtType} onChange={(event) => setCourtType(event.target.value as CommunityCourtType | '')}><option value="">Todos</option>{Object.entries(communityCourtTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Jugadores<select value={gender} onChange={(event) => setGender(event.target.value as CommunityPlayerGender | '')}><option value="">Todos</option>{Object.entries(communityGenderLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Edad<input type="number" min="0" max="120" placeholder="Ej. 45" value={age} onChange={(event) => setAge(event.target.value)} /></label>
      </section>}
    </div>

    {activeFilters.length > 0 && <div className="court-directory-active-filters"><span>Filtros activos</span>{activeFilters.map((filter) => <button type="button" key={filter.label} onClick={filter.clear}>{filter.label}<span aria-hidden="true">×</span></button>)}<button type="button" className="clear-all" onClick={clearFilters}>Limpiar todo</button></div>}
    <div className="court-directory-summary"><strong>{visible.length}</strong><span>{visible.length === 1 ? 'cancha encontrada' : 'canchas encontradas'}</span><strong>{totalPlayers}</strong><span>jugadores/as registrados</span></div>
    {error && <div className="inline-state" role="alert">{error}</div>}
    <div className="court-directory-view-toggle" aria-label="Vista de resultados"><button type="button" aria-pressed={mobileView === 'map'} className={mobileView === 'map' ? 'is-active' : ''} onClick={() => setMobileView('map')}>Mapa</button><button type="button" aria-pressed={mobileView === 'list'} className={mobileView === 'list' ? 'is-active' : ''} onClick={() => setMobileView('list')}>Listado</button></div>
    {loading ? <div className="inline-state">Cargando mapa de canchas...</div> : !visible.length ? <div className="edition-empty"><p className="eyebrow">Sin coincidencias</p><h2>No encontramos canchas con esos filtros</h2><p>Probá otra búsqueda o sumá una cancha que todavía no figure.</p><button type="button" className="secondary-button" onClick={clearFilters}>Limpiar filtros</button><Link to="/canchas/nueva" className="primary-button">Agregar cancha</Link></div> : <>
      <div id="court-directory-map" className={`court-directory-map-view${mobileView === 'map' ? ' is-mobile-active' : ''}`}><CourtMap courts={visible} selectedCourtId={selectedCourtId} onCourtSelect={(court) => setSelectedCourtId(court.id)} className="court-directory-map" /></div>
      <div className={`court-directory-list-view${mobileView === 'list' ? ' is-mobile-active' : ''}`}><div className="community-court-grid">{visible.map((court) => <article className={`community-court-card${court.id === selectedCourtId ? ' is-selected' : ''}`} key={court.id}>
      {(court.photos ?? []).length > 0 && <div className={`community-court-gallery${court.photos.length === 1 ? ' is-single' : ''}`}>{court.photos.map((photo, index) => <a key={photo.id} href={resolveApiAssetUrl(photo.url) ?? undefined} target="_blank" rel="noreferrer"><img src={resolveApiAssetUrl(photo.url) ?? undefined} alt={`${court.name}, foto ${index + 1}`} loading="lazy" decoding="async" /></a>)}</div>}
      <div><p className="eyebrow">{court.organizationType ? `${communityCourtOrganizationLabels[court.organizationType]} · ` : ''}{court.courtType ? `${communityCourtTypeLabels[court.courtType]} · ` : ''}{court.country}</p><h2>{court.name}</h2><p>{court.locality}, {court.province}</p>{court.address && <small>{court.address}</small>}</div>
      <div className="community-court-measures"><span><strong>{court.totalPlayers}</strong> jugadores/as</span>{distances.get(court.id) !== null && <span><strong>{formatDistance(distances.get(court.id)!)}</strong> de distancia</span>}{court.lengthMeters && <span><strong>{court.lengthMeters} m</strong> de largo</span>}{court.widthMeters && <span><strong>{court.widthMeters} m</strong> de ancho</span>}</div>
      <div className="community-court-features">{courtFeatureLabels(court).map((feature) => <span key={feature}>{feature}</span>)}</div>
      {court.history && <details className="community-court-history"><summary>Historia de la cancha</summary><p>{court.history}</p></details>}
      {(court.contactName || court.contactPhone || court.contactEmail || court.contactUrl || court.hasCourtKeeper) && <details className="community-court-contact"><summary>Datos de contacto</summary><div><span>{court.hasCourtKeeper ? 'Tiene canchero' : 'No tiene canchero'}</span>{court.contactName && <strong>{court.contactName}</strong>}{court.contactPhone && <a href={`tel:${court.contactPhone.replace(/[^+\d]/g, '')}`}>{court.contactPhone}</a>}{court.contactEmail && <a href={`mailto:${court.contactEmail}`}>{court.contactEmail}</a>}{court.contactUrl && <a href={court.contactUrl} target="_blank" rel="noreferrer">Web o red social ↗</a>}</div></details>}
      <ul>{court.playerGroups.map((group, index) => <li key={group.id ?? `${group.gender}-${index}`}><strong>{group.playerCount}</strong><span>{communityGenderLabels[group.gender]} · {ageRangeLabel(group)}</span></li>)}</ul>
      <button type="button" className="inline-link" onClick={() => selectCourt(court)}>Ver en el mapa</button>
    </article>)}</div></div></>}
  </section>;
}

export function filterCommunityCourts(courts: CommunityCourt[], filters: { search: string; country: string; courtType?: CommunityCourtType | ''; gender: CommunityPlayerGender | ''; age?: number; currentlyInUse?: boolean; hasSchool?: boolean; hasPhotos?: boolean; hasContact?: boolean }) {
  const term = normalize(filters.search);
  return courts.filter((court) => {
    if (term && !normalize([court.name, court.organizationType, court.locality, court.province, court.country, court.address, court.history, court.inaugurationDate, court.contactName].filter(Boolean).join(' ')).includes(term)) return false;
    if (filters.country && court.country !== filters.country) return false;
    if (filters.courtType && court.courtType !== filters.courtType) return false;
    if (filters.currentlyInUse && !court.currentlyInUse) return false;
    if (filters.hasSchool && !court.hasSchool) return false;
    if (filters.hasPhotos && !court.photos.length) return false;
    if (filters.hasContact && !courtHasContact(court)) return false;
    if ((filters.gender || filters.age !== undefined) && !court.playerGroups.some((group) => (
      (!filters.gender || group.gender === filters.gender)
      && (filters.age === undefined || ((group.minAge === null || group.minAge <= filters.age) && (group.maxAge === null || group.maxAge >= filters.age)))
    ))) return false;
    return true;
  });
}

export function calculateDirectoryStats(courts: CommunityCourt[]) {
  return {
    courts: courts.length,
    localities: new Set(courts.map((court) => `${normalize(court.country)}|${normalize(court.province)}|${normalize(court.locality)}`)).size,
    players: courts.reduce((total, court) => total + court.totalPlayers, 0),
    withSchool: courts.filter((court) => court.hasSchool).length,
  };
}

export function distanceInKilometers(origin: { latitude: number; longitude: number }, destination: { latitude: number; longitude: number }) {
  const earthRadius = 6371;
  const latitudeDelta = radians(destination.latitude - origin.latitude);
  const longitudeDelta = radians(destination.longitude - origin.longitude);
  const a = Math.sin(latitudeDelta / 2) ** 2 + Math.cos(radians(origin.latitude)) * Math.cos(radians(destination.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function courtHasContact(court: CommunityCourt) {
  return Boolean(court.contactName || court.contactPhone || court.contactEmail || court.contactUrl);
}

function formatDistance(distance: number) {
  return distance < 1 ? `${Math.round(distance * 1000)} m` : `${distance < 10 ? distance.toFixed(1) : Math.round(distance)} km`;
}

function radians(value: number) {
  return value * Math.PI / 180;
}

function normalize(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
}

function isMobileViewport() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 640px)').matches);
}
