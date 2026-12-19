import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { buildCourtPhotoSlides, CourtPhotoCarousel } from '../components/CourtPhotoCarousel';
import { getPublicCourtCatalog, getPublicCourtDetails, resolveApiAssetUrl } from '../lib/api';
import { ageRangeLabel, communityCourtOrganizationLabels, communityCourtTypeLabels, communityGenderLabels, courtFeatureLabels, frontonsNetHomepage, frontonsNetRecordUrl, isFrontonsNetCourt, pelotaCountries } from '../lib/court-directory';
import type { CommunityCourt, CommunityCourtCatalogItem, CommunityCourtDirectoryStats, CommunityCourtType, CommunityPlayerGender } from '../types';

export type CommunityCourtSort = 'DEFAULT' | 'NAME' | 'LOCALITY' | 'DISTANCE' | 'PLAYERS' | 'OLDEST' | 'NEWEST';
type RecentCourtWindow = 'WEEK' | 'MONTH';
const resultsPerPage = 24;
const emptyStats: CommunityCourtDirectoryStats = { courts: 0, localities: 0, players: 0, byCountry: [] };
const LazyCourtMap = lazy(() => import('../components/CourtMap').then((module) => ({ default: module.CourtMap })));

export function CourtsDirectoryPage() {
  const [courts, setCourts] = useState<CommunityCourtCatalogItem[]>([]);
  const [stats, setStats] = useState<CommunityCourtDirectoryStats>(emptyStats);
  const [courtDetails, setCourtDetails] = useState<Map<number, CommunityCourt>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [country, setCountry] = useState(() => defaultDirectoryCountry());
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
  const [sortBy, setSortBy] = useState<CommunityCourtSort>('DEFAULT');
  const [selectedCourtId, setSelectedCourtId] = useState<number | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(() => !isMobileViewport());
  const [mobileView, setMobileView] = useState<'map' | 'list'>('map');
  const [carouselIndex, setCarouselIndex] = useState<number | null>(null);
  const [resultPage, setResultPage] = useState(1);
  const [recentWindow, setRecentWindow] = useState<RecentCourtWindow>('MONTH');
  const initialCatalogCountry = useRef(country === 'Argentina' ? 'Argentina' : undefined);
  const [worldCatalogLoaded, setWorldCatalogLoaded] = useState(initialCatalogCountry.current === undefined);
  const catalogRequestId = useRef(0);
  const mapViewportRef = useRef<HTMLDivElement>(null);
  const [mapReady, setMapReady] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    const requestId = ++catalogRequestId.current;
    getPublicCourtCatalog(initialCatalogCountry.current).then((catalog) => {
      if (requestId !== catalogRequestId.current) return;
      setCourts(catalog.items); setStats(catalog.stats);
    }).catch((reason: Error) => setError(reason.message)).finally(() => { if (requestId === catalogRequestId.current) setLoading(false); });
  }, []);

  useEffect(() => {
    if (country === 'Argentina' || worldCatalogLoaded) return;
    const requestId = ++catalogRequestId.current;
    setLoading(true); setError(null);
    getPublicCourtCatalog().then((catalog) => {
      if (requestId !== catalogRequestId.current) return;
      setCourts(catalog.items); setStats(catalog.stats); setWorldCatalogLoaded(true);
    }).catch((reason: Error) => {
      if (requestId !== catalogRequestId.current) return;
      setError(reason.message); setCountry('Argentina');
    }).finally(() => { if (requestId === catalogRequestId.current) setLoading(false); });
  }, [country, worldCatalogLoaded]);

  useEffect(() => {
    if (mapReady || !mapViewportRef.current || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setMapReady(true); observer.disconnect(); } }, { rootMargin: '500px 0px' });
    observer.observe(mapViewportRef.current);
    return () => observer.disconnect();
  }, [mapReady, loading]);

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
  const visible = useMemo(() => sortCommunityCourts(filtered, sortBy, distances), [filtered, sortBy, distances]);
  const resultPages = Math.max(1, Math.ceil(visible.length / resultsPerPage));
  const visiblePage = Math.min(resultPage, resultPages);
  const pageCatalogCourts = useMemo(() => visible.slice((visiblePage - 1) * resultsPerPage, visiblePage * resultsPerPage), [visible, visiblePage]);
  const pageCourts = useMemo(() => pageCatalogCourts.map((court) => courtDetails.get(court.id) ?? court), [pageCatalogCourts, courtDetails]);
  const photoSlides = useMemo(() => buildCourtPhotoSlides(pageCourts), [pageCourts]);
  const recentCourts = useMemo(() => recentCommunityCourts(courts, country, recentWindow === 'WEEK' ? 7 : 30), [courts, country, recentWindow]);

  useEffect(() => { setResultPage(1); }, [search, country, courtType, gender, age, currentlyInUse, hasSchool, hasPhotos, hasContact, sortBy]);
  useEffect(() => {
    if (mobileView !== 'list' && isMobileViewport()) return undefined;
    const missingIds = pageCatalogCourts.map((court) => court.id).filter((id) => !courtDetails.has(id));
    if (!missingIds.length) return undefined;
    let cancelled = false;
    getPublicCourtDetails(missingIds).then((details) => {
      if (cancelled || !details.length) return;
      setCourtDetails((current) => {
        const next = new Map(current);
        for (const court of details) next.set(court.id, court);
        return next;
      });
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [pageCatalogCourts, courtDetails, mobileView]);

  const totalPlayers = visible.reduce((total, court) => total + court.totalPlayers, 0);
  const activeFilterCount = [country, courtType, gender, age, currentlyInUse, hasSchool, hasPhotos, hasContact].filter(Boolean).length;
  const selectCourt = (court: CommunityCourt) => {
    setSelectedCourtId(court.id); setMobileView('map');
    window.setTimeout(() => document.getElementById('court-directory-map')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };
  const selectRecentCourt = (court: CommunityCourt) => {
    setSearch(''); setCountry(court.country); setCourtType(''); setGender(''); setAge(''); setCurrentlyInUse(false); setHasSchool(false); setHasPhotos(false); setHasContact(false);
    selectCourt(court);
  };
  const showCourtDetails = (court: CommunityCourt) => {
    const index = visible.findIndex((item) => item.id === court.id);
    if (index >= 0) setResultPage(Math.floor(index / resultsPerPage) + 1);
    setSelectedCourtId(court.id); setMobileView('list');
    window.setTimeout(() => document.getElementById(`cancha-${court.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 250);
  };
  const locate = () => {
    if (userPosition) { setSortBy(sortBy === 'DISTANCE' ? 'DEFAULT' : 'DISTANCE'); setLocationError(null); return; }
    if (!navigator.geolocation) { setLocationError('Tu navegador no permite obtener la ubicación.'); return; }
    setLocating(true); setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setUserPosition({ latitude: coords.latitude, longitude: coords.longitude }); setSortBy('DISTANCE'); setLocating(false); },
      () => { setLocationError('No pudimos obtener tu ubicación. Revisá el permiso del navegador.'); setSortBy('DEFAULT'); setLocating(false); },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 300_000 },
    );
  };
  const changeSort = (nextSort: CommunityCourtSort) => {
    if (nextSort === 'DISTANCE' && !userPosition) { locate(); return; }
    setSortBy(nextSort); setLocationError(null);
  };
  const clearFilters = () => {
    setSearch(''); setCountry(''); setCourtType(''); setGender(''); setAge(''); setCurrentlyInUse(false); setHasSchool(false);
    setHasPhotos(false); setHasContact(false); setUserPosition(null); setSortBy('DEFAULT'); setLocationError(null);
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
  ].filter(Boolean) as { label: string; clear: () => void }[];
  const openCarousel = (courtId: number, photoId: number) => {
    const index = photoSlides.findIndex((slide) => slide.courtId === courtId && slide.photoId === photoId);
    if (index >= 0) setCarouselIndex(index);
  };
  const argentinaCount = stats.byCountry.find((item) => normalize(item.country) === 'argentina')?.count ?? 0;

  return <section className="content-band court-directory-page">
    <header className="court-directory-hero">
      <div><p className="eyebrow">Mapa comunitario</p><h1>Canchas de pelota a paleta</h1><p>Encontrá dónde jugar, conocé su comunidad y ayudanos a construir el mapa más completo de canchas.</p></div>
    </header>

    <section className="court-directory-search-panel" aria-label="Buscar una cancha">
      <div className="court-directory-search-copy"><p className="eyebrow">Buscador de canchas</p><h2>Encontrá una cancha</h2><p>Buscá por nombre, club, localidad o provincia.</p></div>
      <label className="court-directory-search-field">
        <span className="court-directory-search-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg></span>
        <input type="search" aria-label="Buscar una cancha" placeholder="Nombre de cancha, club, localidad o provincia" value={search} onChange={(event) => setSearch(event.target.value)} />
        {search && <button type="button" onClick={() => setSearch('')} aria-label="Limpiar búsqueda">Limpiar</button>}
      </label>
      <span className="court-directory-search-hint">{search ? `${visible.length} ${visible.length === 1 ? 'cancha encontrada' : 'canchas encontradas'}` : 'Los resultados se actualizan mientras escribís.'}</span>
    </section>

    <section className="court-directory-argentina-focus" aria-label="Relevamiento de canchas argentinas">
      <button type="button" className={country === 'Argentina' ? 'court-directory-argentina-count is-active' : 'court-directory-argentina-count'} onClick={() => setCountry('Argentina')} aria-pressed={country === 'Argentina'}>
        <span>Argentina</span><strong>{argentinaCount}</strong><small>canchas relevadas</small>
      </button>
      <div className="court-directory-argentina-copy"><p className="eyebrow">Completemos el mapa argentino</p><h2>¿Conocés una cancha que todavía no figura?</h2><p>Ayudanos a registrar clubes, trinquetes y frontones de todo el país. Cada cancha sumada hace más fácil encontrar dónde jugar.</p><div className="court-directory-argentina-actions"><Link to="/canchas/nueva" className="primary-button court-directory-add">Sumar una cancha de Argentina</Link>{country === 'Argentina' ? <button type="button" className="secondary-button" onClick={() => setCountry('')}>Ver el mapa mundial</button> : <button type="button" className="secondary-button" onClick={() => setCountry('Argentina')}>Ver canchas de Argentina</button>}</div></div>
    </section>

    <aside className="court-directory-source-note">
      <span><strong>Fuente de datos internacionales:</strong> las fichas identificadas como provenientes de Frontons.net utilizan información recopilada por su comunidad.</span>
      <a href={frontonsNetHomepage} target="_blank" rel="noreferrer">Frontons.net ↗</a>
    </aside>

    <section className="court-directory-stats" aria-label="Indicadores del directorio">
      <article className="court-directory-stat-world"><strong>{stats.courts}</strong><span>Canchas en todo el mundo</span></article>
      <article><strong>{stats.byCountry.length}</strong><span>Países representados</span></article>
      <article><strong>{stats.localities}</strong><span>Localidades relevadas</span></article>
      <article><strong>{stats.players.toLocaleString('es-AR')}</strong><span>Jugadores/as informados</span></article>
    </section>

    <section className="court-directory-recent" aria-labelledby="recent-courts-title">
      <header className="court-directory-recent-heading"><div><p className="eyebrow">Novedades del mapa</p><h2 id="recent-courts-title">Últimas agregadas {country ? `en ${country}` : 'en el mundo'}</h2><p>{recentCourts.length ? `${recentCourts.length} ${recentCourts.length === 1 ? 'cancha incorporada' : 'canchas incorporadas'} en el período.` : 'Todavía no se agregaron canchas en este período.'}</p></div><div className="court-directory-recent-tabs" aria-label="Período de últimas canchas"><button type="button" className={recentWindow === 'WEEK' ? 'is-active' : ''} aria-pressed={recentWindow === 'WEEK'} onClick={() => setRecentWindow('WEEK')}>7 días</button><button type="button" className={recentWindow === 'MONTH' ? 'is-active' : ''} aria-pressed={recentWindow === 'MONTH'} onClick={() => setRecentWindow('MONTH')}>30 días</button></div></header>
      {recentCourts.length ? <div className="court-directory-recent-grid">{recentCourts.slice(0, 8).map((court) => <article key={court.id} className="court-directory-recent-card"><div><span>{court.courtType ? communityCourtTypeLabels[court.courtType] : 'Tipo sin informar'}</span><time dateTime={court.createdAt}>{recentDateLabel(court.createdAt)}</time></div><h3>{court.institutionName}</h3>{court.institutionName !== court.name && <p>{court.name}</p>}<small>{[court.locality, court.province, country ? null : court.country].filter(Boolean).join(', ')}</small><button type="button" className="inline-link" onClick={() => selectRecentCourt(court)}>Ver en el mapa</button></article>)}</div> : <div className="court-directory-recent-empty"><strong>¿Conocés una cancha que falta?</strong><span>Podés sumarla desde el relevamiento de Argentina.</span></div>}
    </section>

    <div className={`court-directory-filter-panel${filtersOpen ? ' is-open' : ''}`}>
      <div className="court-directory-filter-heading">
        <div><strong>Más formas de explorar</strong><span>Combiná ubicación, tipo y características.</span></div>
        <button type="button" className="court-directory-filter-toggle" aria-expanded={filtersOpen} aria-controls="court-directory-filters" onClick={() => setFiltersOpen((current) => !current)}>
          <span>Filtros{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span><span className="filter-toggle-icon" aria-hidden="true">⌄</span>
        </button>
      </div>
      <div className="court-directory-quick-filters" aria-label="Filtros rápidos">
        <button type="button" className={sortBy === 'DISTANCE' ? 'is-active' : ''} aria-pressed={sortBy === 'DISTANCE'} onClick={locate} disabled={locating}>{locating ? 'Ubicando...' : 'Cerca mío'}</button>
        <button type="button" className={currentlyInUse ? 'is-active' : ''} aria-pressed={currentlyInUse} onClick={() => setCurrentlyInUse((current) => !current)}>En uso</button>
        <button type="button" className={hasSchool ? 'is-active' : ''} aria-pressed={hasSchool} onClick={() => setHasSchool((current) => !current)}>Con escuelita</button>
        <button type="button" className={hasPhotos ? 'is-active' : ''} aria-pressed={hasPhotos} onClick={() => setHasPhotos((current) => !current)}>Con fotos</button>
        <button type="button" className={hasContact ? 'is-active' : ''} aria-pressed={hasContact} onClick={() => setHasContact((current) => !current)}>Con contacto</button>
      </div>
      {locationError && <p className="court-directory-location-error" role="alert">{locationError}</p>}
      {filtersOpen && <section id="court-directory-filters" className="court-directory-filters" aria-label="Filtros de canchas">
        <label>País<select value={country} onChange={(event) => setCountry(event.target.value)}><option value="">Todos</option>{pelotaCountries.map((item) => <option key={item.code} value={item.name}>{item.name}</option>)}</select></label>
        <label>Tipo<select value={courtType} onChange={(event) => setCourtType(event.target.value as CommunityCourtType | '')}><option value="">Todos</option>{Object.entries(communityCourtTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Jugadores<select value={gender} onChange={(event) => setGender(event.target.value as CommunityPlayerGender | '')}><option value="">Todos</option>{Object.entries(communityGenderLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Edad<input type="number" min="0" max="120" placeholder="Ej. 45" value={age} onChange={(event) => setAge(event.target.value)} /></label>
      </section>}
    </div>

    {activeFilters.length > 0 && <div className="court-directory-active-filters"><span>Filtros activos</span>{activeFilters.map((filter) => <button type="button" key={filter.label} onClick={filter.clear}>{filter.label}<span aria-hidden="true">×</span></button>)}<button type="button" className="clear-all" onClick={clearFilters}>Limpiar todo</button></div>}
    <div className="court-directory-summary"><strong>{visible.length}</strong><span>{visible.length === 1 ? 'cancha encontrada' : 'canchas encontradas'}</span><strong>{totalPlayers}</strong><span>jugadores/as registrados</span></div>
    <div className="court-directory-result-tools"><label>Ordenar resultados<select value={sortBy} onChange={(event) => changeSort(event.target.value as CommunityCourtSort)}><option value="DEFAULT">Orden predeterminado</option><option value="NAME">Nombre (A–Z)</option><option value="LOCALITY">Localidad (A–Z)</option><option value="DISTANCE">Distancia a mi ubicación</option><option value="PLAYERS">Más jugadores/as</option><option value="OLDEST">Inauguración más antigua</option><option value="NEWEST">Inauguración más reciente</option></select></label></div>
    {error && <div className="inline-state" role="alert">{error}</div>}
    <div className="court-directory-view-toggle" aria-label="Vista de resultados"><button type="button" aria-pressed={mobileView === 'map'} className={mobileView === 'map' ? 'is-active' : ''} onClick={() => setMobileView('map')}>Mapa</button><button type="button" aria-pressed={mobileView === 'list'} className={mobileView === 'list' ? 'is-active' : ''} onClick={() => setMobileView('list')}>Listado</button></div>
    {loading ? <div className="inline-state">Cargando mapa de canchas...</div> : !visible.length ? <div className="edition-empty"><p className="eyebrow">Sin coincidencias</p><h2>No encontramos canchas con esos filtros</h2><p>Probá otra búsqueda o sumá una cancha que todavía no figure.</p><button type="button" className="secondary-button" onClick={clearFilters}>Limpiar filtros</button><Link to="/canchas/nueva" className="primary-button">Agregar cancha</Link></div> : <>
      <div ref={mapViewportRef} id="court-directory-map" className={`court-directory-map-view${mobileView === 'map' ? ' is-mobile-active' : ''}`}>{mapReady ? <Suspense fallback={<div className="court-map court-map-loading">Preparando el mapa...</div>}><LazyCourtMap courts={visible} selectedCourtId={selectedCourtId} onCourtSelect={(court) => setSelectedCourtId(court.id)} onCourtDetails={showCourtDetails} className="court-directory-map" /></Suspense> : <div className="court-map court-map-loading">El mapa se cargará al acercarte.</div>}</div>
      <div className={`court-directory-list-view${mobileView === 'list' ? ' is-mobile-active' : ''}`}><div className="community-court-grid">{pageCourts.map((court) => <article id={`cancha-${court.id}`} className={`community-court-card${court.id === selectedCourtId ? ' is-selected' : ''}`} key={court.id}>
      {(court.photos ?? []).length > 0 && <div className={`community-court-gallery${court.photos.length === 1 ? ' is-single' : ''}`}>{court.photos.map((photo, index) => <button type="button" key={photo.id} onClick={() => openCarousel(court.id, photo.id)} aria-label={`Abrir foto ${index + 1} de ${court.name}`}><img src={resolveApiAssetUrl(photo.url) ?? undefined} alt={`${court.name}, foto ${index + 1}`} loading="lazy" decoding="async" /></button>)}</div>}
      <div className="community-court-identity">
        {court.crestUrl && <img className="community-court-crest" src={resolveApiAssetUrl(court.crestUrl) ?? undefined} alt={`Escudo de ${court.institutionName}`} loading="lazy" decoding="async" />}
        <div><p className="eyebrow">{court.organizationType ? `${communityCourtOrganizationLabels[court.organizationType]} · ` : ''}{court.courtType ? `${communityCourtTypeLabels[court.courtType]} · ` : ''}{court.country}</p><h2>{court.institutionName}</h2>{court.institutionName !== court.name && <p className="community-court-name"><span>Cancha:</span> {court.name}</p>}<p>{court.locality}, {court.province}</p>{court.address && <small>{court.address}</small>}</div>
      </div>
      <div className="community-court-measures"><span><strong>{court.totalPlayers}</strong> jugadores/as</span>{distances.get(court.id) !== null && <span><strong>{formatDistance(distances.get(court.id)!)}</strong> de distancia</span>}{court.lengthMeters && <span><strong>{court.lengthMeters} m</strong> de largo</span>}{court.widthMeters && <span><strong>{court.widthMeters} m</strong> de ancho</span>}</div>
      <div className="community-court-features">{courtFeatureLabels(court).map((feature) => <span key={feature}>{feature}</span>)}</div>
      {court.history && <details className="community-court-history"><summary>Historia de la cancha</summary><p>{court.history}</p></details>}
      {(court.contactName || court.contactPhone || court.contactEmail || court.contactUrl || court.contactInstagram || court.hasCourtKeeper) && <details className="community-court-contact"><summary>Datos de contacto</summary><div><span>{court.hasCourtKeeper ? 'Tiene canchero' : 'No tiene canchero'}</span>{court.contactName && <strong>{court.contactName}</strong>}{court.contactPhone && <a href={`tel:${court.contactPhone.replace(/[^+\d]/g, '')}`}>{court.contactPhone}</a>}{court.contactEmail && <a href={`mailto:${court.contactEmail}`}>{court.contactEmail}</a>}{court.contactUrl && <a href={court.contactUrl} target="_blank" rel="noreferrer">Web ↗</a>}{court.contactInstagram && <a href={court.contactInstagram} target="_blank" rel="noreferrer">Instagram ↗</a>}</div></details>}
      <ul>{court.playerGroups.map((group, index) => <li key={group.id ?? `${group.gender}-${index}`}><strong>{group.playerCount}</strong><span>{communityGenderLabels[group.gender]} · {ageRangeLabel(group)}</span></li>)}</ul>
      {isFrontonsNetCourt(court) && <div className="community-court-source"><span>Fuente</span><a href={frontonsNetHomepage} target="_blank" rel="noreferrer">Frontons.net ↗</a>{frontonsNetRecordUrl(court.sourceUrl) && <a href={frontonsNetRecordUrl(court.sourceUrl)!} target="_blank" rel="noreferrer">Ver ficha original ↗</a>}</div>}
      <button type="button" className="inline-link" onClick={() => selectCourt(court)}>Ver en el mapa</button>
    </article>)}</div>{resultPages > 1 && <div className="activity-pagination court-directory-pagination"><button type="button" className="secondary-button" disabled={visiblePage <= 1} onClick={() => setResultPage((current) => Math.max(1, current - 1))}>Anterior</button><span>{`Página ${visiblePage} de ${resultPages}`}</span><button type="button" className="secondary-button" disabled={visiblePage >= resultPages} onClick={() => setResultPage((current) => Math.min(resultPages, current + 1))}>Siguiente</button></div>}</div></>}
    {carouselIndex !== null && <CourtPhotoCarousel slides={photoSlides} initialIndex={carouselIndex} onClose={() => setCarouselIndex(null)} />}
  </section>;
}

export function defaultDirectoryCountry(
  locale = typeof navigator === 'undefined' ? '' : navigator.language,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
) {
  const argentinaTimeZone = timeZone === 'America/Buenos_Aires' || timeZone.startsWith('America/Argentina/');
  const argentinaLocale = /(?:^|[-_])AR$/i.test(locale);
  if (argentinaTimeZone) return 'Argentina';
  if (timeZone && !['UTC', 'Etc/UTC'].includes(timeZone)) return '';
  return argentinaLocale ? 'Argentina' : '';
}

export function recentCommunityCourts<T extends Pick<CommunityCourtCatalogItem, 'id' | 'country' | 'createdAt'>>(
  courts: T[],
  country: string,
  days: 7 | 30,
  now = new Date(),
) {
  const cutoff = now.getTime() - days * 24 * 60 * 60 * 1000;
  return courts.filter((court) => {
    const createdAt = Date.parse(court.createdAt);
    return Number.isFinite(createdAt) && createdAt >= cutoff && createdAt <= now.getTime() && (!country || normalize(court.country) === normalize(country));
  }).sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt) || right.id - left.id);
}

export function filterCommunityCourts<T extends CommunityCourt>(courts: T[], filters: { search: string; country: string; courtType?: CommunityCourtType | ''; gender: CommunityPlayerGender | ''; age?: number; currentlyInUse?: boolean; hasSchool?: boolean; hasPhotos?: boolean; hasContact?: boolean }) {
  const term = normalize(filters.search);
  return courts.filter((court) => {
    const catalogFields = court as CommunityCourt & Partial<Pick<CommunityCourtCatalogItem, 'searchText' | 'hasPhotos' | 'hasContact'>>;
    const searchable = catalogFields.searchText ?? normalize([court.name, court.institutionName, court.organizationType, court.locality, court.province, court.country, court.address, court.history, court.inaugurationDate, court.contactName, court.contactUrl, court.contactInstagram].filter(Boolean).join(' '));
    if (term && !searchable.includes(term)) return false;
    if (filters.country && court.country !== filters.country) return false;
    if (filters.courtType && court.courtType !== filters.courtType) return false;
    if (filters.currentlyInUse && !court.currentlyInUse) return false;
    if (filters.hasSchool && !court.hasSchool) return false;
    if (filters.hasPhotos && !(catalogFields.hasPhotos ?? Boolean(court.photos.length))) return false;
    if (filters.hasContact && !(catalogFields.hasContact ?? courtHasContact(court))) return false;
    if ((filters.gender || filters.age !== undefined) && !court.playerGroups.some((group) => (
      (!filters.gender || group.gender === filters.gender)
      && (filters.age === undefined || ((group.minAge === null || group.minAge <= filters.age) && (group.maxAge === null || group.maxAge >= filters.age)))
    ))) return false;
    return true;
  });
}

export function sortCommunityCourts<T extends CommunityCourt>(courts: T[], sortBy: CommunityCourtSort, distances: Map<number, number | null> = new Map()) {
  if (sortBy === 'DEFAULT') return courts;
  const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
  return [...courts].sort((left, right) => {
    if (sortBy === 'NAME') return collator.compare(left.name, right.name);
    if (sortBy === 'LOCALITY') return collator.compare(left.locality, right.locality) || collator.compare(left.province, right.province) || collator.compare(left.name, right.name);
    if (sortBy === 'DISTANCE') return (distances.get(left.id) ?? Infinity) - (distances.get(right.id) ?? Infinity);
    if (sortBy === 'PLAYERS') return right.totalPlayers - left.totalPlayers || collator.compare(left.name, right.name);
    const leftDate = left.inaugurationDate ? Date.parse(left.inaugurationDate) : null;
    const rightDate = right.inaugurationDate ? Date.parse(right.inaugurationDate) : null;
    if (leftDate === null && rightDate === null) return collator.compare(left.name, right.name);
    if (leftDate === null) return 1;
    if (rightDate === null) return -1;
    return sortBy === 'OLDEST' ? leftDate - rightDate : rightDate - leftDate;
  });
}

export function calculateDirectoryStats(courts: CommunityCourt[]) {
  const countryCounts = new Map<string, { country: string; count: number }>();
  for (const court of courts) {
    const key = normalize(court.country);
    const current = countryCounts.get(key);
    countryCounts.set(key, { country: current?.country ?? court.country.trim(), count: (current?.count ?? 0) + 1 });
  }
  return {
    courts: courts.length,
    localities: new Set(courts.map((court) => `${normalize(court.country)}|${normalize(court.province)}|${normalize(court.locality)}`)).size,
    players: courts.reduce((total, court) => total + court.totalPlayers, 0),
    byCountry: [...countryCounts.values()].sort((left, right) => right.count - left.count || left.country.localeCompare(right.country, 'es', { sensitivity: 'base' })),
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
  return Boolean(court.contactName || court.contactPhone || court.contactEmail || court.contactUrl || court.contactInstagram);
}

function formatDistance(distance: number) {
  return distance < 1 ? `${Math.round(distance * 1000)} m` : `${distance < 10 ? distance.toFixed(1) : Math.round(distance)} km`;
}

function recentDateLabel(value: string) {
  const days = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / (24 * 60 * 60 * 1000)));
  if (days === 0) return 'Agregada hoy';
  if (days === 1) return 'Agregada ayer';
  return `Hace ${days} días`;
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
