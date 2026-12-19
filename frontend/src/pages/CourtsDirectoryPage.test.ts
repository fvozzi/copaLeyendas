import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { getPublicCourtCatalog, getPublicCourtDetails } from '../lib/api';
import type { CommunityCourt } from '../types';
import { calculateDirectoryStats, CourtsDirectoryPage, defaultDirectoryCountry, distanceInKilometers, filterCommunityCourts, recentCommunityCourts, sortCommunityCourts } from './CourtsDirectoryPage';

vi.mock('../components/CourtMap', () => ({ CourtMap: () => null }));
vi.mock('../lib/api', () => ({
  getPublicCourtCatalog: vi.fn(async () => ({ items: [], stats: { courts: 0, localities: 0, players: 0, byCountry: [] } })),
  getPublicCourtDetails: vi.fn(async () => []),
  resolveApiAssetUrl: (path: string) => path,
}));

const courts: CommunityCourt[] = [
  { id: 1, name: 'Cancha principal', organizationType: 'CLUB', institutionName: 'Club Paraná', crestUrl: '/escudo.webp', country: 'Argentina', province: 'Entre Ríos', locality: 'Paraná', address: null, courtType: 'TRINQUET', frontisFinish: 'TRADITIONAL', courtColor: 'WHITE', history: 'Sede del primer torneo barrial.', inaugurationDate: '1950-05-10', contactName: 'Secretaría del club', contactPhone: '+54 9 11 1234-5678', contactEmail: 'club@example.com', contactUrl: 'https://example.com', hasSchool: true, hasCourtKeeper: true, currentlyInUse: true, photos: [{ id: 1, url: '/foto.jpg', originalName: 'foto.jpg' }], trinquetShareMaterial: 'WOOD', trinquetShareMaterialOther: null, frontonWallOrientation: null, frontonTambur: null, frontonHasCacerola: null, frontonBackType: null, frontonReboundMaterial: null, latitude: -31, longitude: -60, locationConfirmed: true, lengthMeters: null, widthMeters: null, totalPlayers: 20, createdAt: '', playerGroups: [{ gender: 'FEMALE', minAge: 18, maxAge: 59, playerCount: 20 }] },
  { id: 2, name: 'Frontón Sur', organizationType: 'ASSOCIATION', institutionName: 'Asociación Sur', crestUrl: null, country: 'Uruguay', province: 'Montevideo', locality: 'Montevideo', address: null, courtType: 'FRONTON', frontisFinish: 'HARD_STONE', courtColor: 'BLUE', history: null, inaugurationDate: null, contactName: null, contactPhone: null, contactEmail: null, contactUrl: null, hasSchool: false, hasCourtKeeper: false, currentlyInUse: false, photos: [], trinquetShareMaterial: null, trinquetShareMaterialOther: null, frontonWallOrientation: 'LEFT_LONG', frontonTambur: 'BOTH', frontonHasCacerola: true, frontonBackType: 'REBOUND', frontonReboundMaterial: 'Material', latitude: -34, longitude: -56, locationConfirmed: true, lengthMeters: null, widthMeters: null, totalPlayers: 12, createdAt: '', playerGroups: [{ gender: 'MALE', minAge: 60, maxAge: 80, playerCount: 12 }] },
];

it('focuses Argentina for Argentine browsers and keeps the global view elsewhere', () => {
  expect(defaultDirectoryCountry('es-AR', 'UTC')).toBe('Argentina');
  expect(defaultDirectoryCountry('es-ES', 'America/Argentina/Cordoba')).toBe('Argentina');
  expect(defaultDirectoryCountry('es-AR', 'Europe/Madrid')).toBe('');
  expect(defaultDirectoryCountry('es-UY', 'America/Montevideo')).toBe('');
});

it('lists the newest courts within 7 or 30 days and respects the country focus', () => {
  const now = new Date('2027-03-31T12:00:00Z');
  const recent = [
    { id: 1, country: 'Argentina', createdAt: '2027-03-30T12:00:00Z' },
    { id: 2, country: 'Uruguay', createdAt: '2027-03-29T12:00:00Z' },
    { id: 3, country: 'Argentina', createdAt: '2027-03-10T12:00:00Z' },
    { id: 4, country: 'Argentina', createdAt: '2027-02-01T12:00:00Z' },
  ];
  expect(recentCommunityCourts(recent, 'Argentina', 7, now).map((court) => court.id)).toEqual([1]);
  expect(recentCommunityCourts(recent, '', 30, now).map((court) => court.id)).toEqual([1, 2, 3]);
});

it('filters public courts by location, sex and age range', () => {
  expect(filterCommunityCourts(courts, { search: 'parana', country: '', gender: 'FEMALE', age: 40 }).map((court) => court.id)).toEqual([1]);
  expect(filterCommunityCourts(courts, { search: '', country: '', gender: 'FEMALE', age: 70 })).toEqual([]);
  expect(filterCommunityCourts(courts, { search: '', country: 'Uruguay', gender: '', age: 70 }).map((court) => court.id)).toEqual([2]);
  expect(filterCommunityCourts(courts, { search: '', country: '', courtType: 'FRONTON', gender: '' }).map((court) => court.id)).toEqual([2]);
  expect(filterCommunityCourts(courts, { search: 'primer torneo', country: '', gender: '' }).map((court) => court.id)).toEqual([1]);
  expect(filterCommunityCourts(courts, { search: '1950', country: '', gender: '' }).map((court) => court.id)).toEqual([1]);
  expect(filterCommunityCourts(courts, { search: 'secretaria', country: '', gender: '' }).map((court) => court.id)).toEqual([1]);
  expect(filterCommunityCourts(courts, { search: '', country: '', gender: '', age: 17 })).toEqual([]);
  expect(filterCommunityCourts(courts, { search: '', country: '', gender: '', currentlyInUse: true }).map((court) => court.id)).toEqual([1]);
  expect(filterCommunityCourts(courts, { search: '', country: '', gender: '', hasSchool: true }).map((court) => court.id)).toEqual([1]);
  expect(filterCommunityCourts(courts, { search: '', country: '', gender: '', hasPhotos: true }).map((court) => court.id)).toEqual([1]);
  expect(filterCommunityCourts(courts, { search: '', country: '', gender: '', hasContact: true }).map((court) => court.id)).toEqual([1]);
});

it('calculates compact public indicators and geographic distance', () => {
  const repeatedCountry = { ...courts[0], id: 3, country: ' argentina ', province: 'Santa Fe', locality: 'Rosario', totalPlayers: 8 };
  expect(calculateDirectoryStats([...courts, repeatedCountry])).toEqual({
    courts: 3,
    localities: 3,
    players: 40,
    byCountry: [{ country: 'Argentina', count: 2 }, { country: 'Uruguay', count: 1 }],
  });
  expect(distanceInKilometers({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 })).toBeCloseTo(111.19, 1);
});

it('orders filtered results by name, players, age and distance without mutating the source', () => {
  const originalIds = courts.map((court) => court.id);
  expect(sortCommunityCourts(courts, 'NAME').map((court) => court.id)).toEqual([1, 2]);
  expect(sortCommunityCourts(courts, 'PLAYERS').map((court) => court.id)).toEqual([1, 2]);
  expect(sortCommunityCourts(courts, 'OLDEST').map((court) => court.id)).toEqual([1, 2]);
  expect(sortCommunityCourts(courts, 'DISTANCE', new Map([[1, 20], [2, 5]])).map((court) => court.id)).toEqual([2, 1]);
  expect(courts.map((court) => court.id)).toEqual(originalIds);
});

it('starts with collapsed filters on mobile and lets the user expand them', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(getPublicCourtCatalog).mockClear();
  const originalLanguage = Object.getOwnPropertyDescriptor(window.navigator, 'language');
  Object.defineProperty(window.navigator, 'language', { configurable: true, value: 'es-AR' });
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })) });
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);

  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(CourtsDirectoryPage))));
  expect(container.textContent).toContain('Canchas de Pelota a Paleta');
  expect(container.textContent).not.toContain('Sudamérica');
  const toggle = container.querySelector('.court-directory-filter-toggle') as HTMLButtonElement;
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(container.querySelector('#court-directory-filters')).toBeNull();
  const searchPanel = container.querySelector('.court-directory-search-panel')!;
  const mobileAdd = container.querySelector('.court-directory-add')!;
  expect(searchPanel.querySelector('h2')?.textContent).toBe('Encontrá una cancha');
  expect(searchPanel.querySelector('input[type="search"]')?.getAttribute('placeholder')).toBe('Nombre de cancha, club, localidad o provincia');
  expect(searchPanel.compareDocumentPosition(container.querySelector('.court-directory-stats')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(searchPanel.compareDocumentPosition(mobileAdd) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(container.querySelectorAll('.court-directory-add')).toHaveLength(1);
  expect(container.querySelector<HTMLAnchorElement>('.court-directory-source-note a')?.href).toBe('https://www.frontons.net/');
  const sortSelect = container.querySelector('.court-directory-result-tools select') as HTMLSelectElement;
  expect(sortSelect).not.toBeNull();
  expect(sortSelect.options).toHaveLength(7);
  expect([...sortSelect.options].map((option) => option.textContent)).toContain('Distancia a mi ubicación');
  expect(container.querySelector('.court-directory-view-toggle button[aria-pressed="true"]')?.textContent).toBe('Mapa');
  expect(getPublicCourtCatalog).toHaveBeenCalledWith('Argentina');

  const worldButton = [...container.querySelectorAll<HTMLButtonElement>('.court-directory-argentina-actions button')].find((button) => button.textContent === 'Ver el mapa mundial')!;
  await act(async () => worldButton.click());
  expect(getPublicCourtCatalog).toHaveBeenLastCalledWith();

  await act(async () => toggle.click());
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  expect(container.querySelector('#court-directory-filters')).not.toBeNull();

  await act(async () => root.unmount());
  container.remove();
  if (originalLanguage) Object.defineProperty(window.navigator, 'language', originalLanguage);
  else Reflect.deleteProperty(window.navigator, 'language');
});

it('uses the institution as the main card title and the court name as secondary information', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) });
  const frontonsCourt = { ...courts[0], createdAt: new Date().toISOString(), sourceName: 'Frontons.net', sourceUrl: 'https://www.frontons.net/trinquet/1' };
  vi.mocked(getPublicCourtCatalog).mockResolvedValueOnce({
    items: [{ ...frontonsCourt, photos: [], hasPhotos: true, hasContact: true, searchText: 'cancha principal club parana' }],
    stats: { courts: 1, localities: 1, players: 20, byCountry: [{ country: 'Argentina', count: 1 }] },
  });
  vi.mocked(getPublicCourtDetails).mockResolvedValueOnce([frontonsCourt]);
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(CourtsDirectoryPage))));

  const card = container.querySelector('#cancha-1')!;
  expect(card.querySelector('h2')?.textContent).toBe('Club Paraná');
  expect(card.querySelector('.community-court-name')?.textContent).toContain('Cancha principal');
  expect(card.querySelector<HTMLAnchorElement>('.community-court-source a[href="https://www.frontons.net"]')).not.toBeNull();
  expect(card.querySelector<HTMLAnchorElement>('.community-court-source a[href="https://www.frontons.net/trinquet/1"]')).not.toBeNull();
  const stats = container.querySelector('.court-directory-stats')!;
  expect(container.querySelector('.court-directory-argentina-count')?.textContent).toContain('Argentina1');
  expect(stats.textContent).toContain('1Canchas en todo el mundo');
  expect(stats.textContent).not.toContain('Con escuelita');
  expect(container.querySelector('.court-directory-recent')?.textContent).toContain('Últimas agregadas');
  expect(container.querySelector('.court-directory-recent-card h3')?.textContent).toBe('Club Paraná');

  await act(async () => root.unmount());
  container.remove();
});

it('renders only one 24-court detail page while keeping the complete map catalog', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) });
  const catalog = Array.from({ length: 25 }, (_, index) => ({ ...courts[0], id: index + 1, name: `Cancha ${index + 1}`, institutionName: `Club ${index + 1}`, photos: [], hasPhotos: false, hasContact: true, searchText: `cancha ${index + 1}` }));
  vi.mocked(getPublicCourtCatalog).mockResolvedValueOnce({ items: catalog, stats: { courts: 25, localities: 1, players: 500, byCountry: [{ country: 'Argentina', count: 25 }] } });
  vi.mocked(getPublicCourtDetails).mockImplementation(async (ids) => catalog.filter((court) => ids.includes(court.id)));
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(CourtsDirectoryPage))));

  expect(container.querySelectorAll('.community-court-card')).toHaveLength(24);
  expect(container.querySelector('.court-directory-pagination')?.textContent).toContain('Página 1 de 2');
  await act(async () => [...container.querySelectorAll<HTMLButtonElement>('.court-directory-pagination button')].find((button) => button.textContent === 'Siguiente')!.click());
  expect(container.querySelectorAll('.community-court-card')).toHaveLength(1);

  await act(async () => root.unmount());
  container.remove();
});
