import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { deleteAdminCommunityCourt, getAdminCommunityCourtDuplicates, getAdminCommunityCourts, markAdminCommunityCourtReviewed, mergeAdminCommunityCourtDuplicate, mergeHighConfidenceAdminCommunityCourtDuplicates } from '../lib/api';
import type { AdminCommunityCourtDuplicatePage, AdminCommunityCourtPage, AdminCommunityCourtSummary } from '../types';
import { AdminCommunityCourtsPage, filterAdminCommunityCourts, offsetCoordinates } from './AdminCommunityCourtsPage';

vi.mock('../lib/api', () => ({
  getAdminCommunityCourts: vi.fn(), getAdminCommunityCourtDuplicates: vi.fn(), mergeAdminCommunityCourtDuplicate: vi.fn(), mergeHighConfidenceAdminCommunityCourtDuplicates: vi.fn(), deleteAdminCommunityCourt: vi.fn(), confirmAndPublishAdminCommunityCourt: vi.fn(), markAdminCommunityCourtReviewed: vi.fn(), previewCommunityCourtImport: vi.fn(), confirmCommunityCourtImport: vi.fn(), searchCommunityCourtLocation: vi.fn(),
}));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { role: 'DIRECTOR' } }) }));

let root: Root;
let container: HTMLDivElement;
afterEach(async () => { if (root) await act(async () => root.unmount()); container?.remove(); vi.resetAllMocks(); });

const page = (items: AdminCommunityCourtSummary[], overrides: Partial<AdminCommunityCourtPage> = {}): AdminCommunityCourtPage => ({
  items, total: items.length, page: 1, pageSize: 100, pages: 1, countries: ['Argentina', 'Uruguay'], ...overrides,
});

it('lists public directory courts and lets a director delete a duplicate after confirmation', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const item = { id: 7, name: 'Central', organizationType: 'CLUB', institutionName: 'Club Central', country: 'Argentina', province: 'Buenos Aires', locality: 'Azul', courtType: 'TRINQUET', locationConfirmed: true, active: true } as AdminCommunityCourtSummary;
  vi.mocked(getAdminCommunityCourts).mockResolvedValueOnce(page([item])).mockResolvedValueOnce(page([]));
  vi.mocked(deleteAdminCommunityCourt).mockResolvedValue({ id: 7 });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(AdminCommunityCourtsPage))));

  expect(container.textContent).toContain('Directorio de canchas');
  expect(container.textContent).toContain('Central');
  expect(container.textContent).toContain('independientes de las canchas operativas');
  expect(container.querySelector<HTMLAnchorElement>('a[href="/app/directorio-canchas/7/editar"]')?.textContent).toBe('Editar');
  const deleteButton = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Eliminar')!;
  await act(async () => deleteButton.click());
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('no se puede deshacer'));
  expect(deleteAdminCommunityCourt).toHaveBeenCalledWith(7);
  expect(container.textContent).not.toContain('Club Central');
});

it('filters courts to quickly find the record that needs editing', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const courts = [
    { id: 7, name: 'Trinquete Alfredo Miguelez', organizationType: 'CLUB', institutionName: 'Azul Athletic Club', country: 'Argentina', province: 'Buenos Aires', locality: 'Azul', courtType: 'TRINQUET', locationConfirmed: true, active: true },
    { id: 8, name: 'Rinconcito', organizationType: 'PRIVATE_ESTABLISHMENT', institutionName: 'Rinconcito', country: 'Argentina', province: 'Buenos Aires', locality: 'Capilla del Señor', courtType: 'FRONTON', locationConfirmed: true, active: true },
  ] as AdminCommunityCourtSummary[];
  vi.mocked(getAdminCommunityCourts).mockImplementation(async (params = {}) => page(params.search ? [courts[1]] : courts));
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(AdminCommunityCourtsPage))));

  const search = container.querySelector<HTMLInputElement>('input[aria-label="Buscar cancha del directorio"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(search, 'capilla');
    search.dispatchEvent(new Event('input', { bubbles: true }));
    search.closest('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });

  expect(container.textContent).toContain('Rinconcito');
  expect(container.textContent).not.toContain('Trinquete Alfredo Miguelez');
  expect(container.querySelector<HTMLAnchorElement>('a[href="/app/directorio-canchas/8/editar"]')?.textContent).toBe('Editar');
  expect(getAdminCommunityCourts).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'capilla', page: 1 }));
});

it('paginates and filters the directory by country on the server', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(getAdminCommunityCourts).mockImplementation(async (params = {}) => page([], { page: params.page ?? 1, total: 250, pages: 3 }));
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(AdminCommunityCourtsPage))));

  const country = container.querySelector<HTMLSelectElement>('select[aria-label="Filtrar por país"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(country, 'Uruguay');
    country.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(getAdminCommunityCourts).toHaveBeenLastCalledWith(expect.objectContaining({ country: 'Uruguay', page: 1 }));

  const next = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Siguiente')!;
  await act(async () => next.click());
  expect(getAdminCommunityCourts).toHaveBeenLastCalledWith(expect.objectContaining({ country: 'Uruguay', page: 2 }));
});

it('marks a pending court as reviewed from the directory', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const item = { id: 9, name: 'Cancha pendiente', organizationType: 'CLUB', institutionName: 'Club Pendiente', country: 'Argentina', province: 'Jujuy', locality: 'San Pedro', courtType: 'TRINQUET', locationConfirmed: false, currentlyInUse: true, needsReview: true, active: true } as AdminCommunityCourtSummary;
  vi.mocked(getAdminCommunityCourts).mockResolvedValue(page([item]));
  vi.mocked(markAdminCommunityCourtReviewed).mockResolvedValue({ ...item, needsReview: false } as never);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(AdminCommunityCourtsPage))));

  expect(container.textContent).toContain('Requiere revisión');
  await act(async () => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Marcar revisada')!.click());

  expect(markAdminCommunityCourtReviewed).toHaveBeenCalledWith(9);
  expect(container.querySelector('.status-review')).toBeNull();
  expect([...container.querySelectorAll('button')].some((button) => button.textContent === 'Marcar revisada')).toBe(false);
});

it('reviews a duplicate pair and explicitly chooses which record to keep', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(getAdminCommunityCourts).mockResolvedValue(page([]));
  const duplicatePage: AdminCommunityCourtDuplicatePage = {
    total: 1, page: 1, pageSize: 25, pages: 1, countries: ['Francia'], highConfidencePairs: 1, highConfidenceRemovals: 1,
    items: [{
      confidence: 'HIGH', distanceMeters: 14, reasons: ['Coincide el subtipo trinquete.'],
      left: { id: 1375, name: "Trinquete de Villenave-d'Ornon", institutionName: "Trinquete de Villenave-d'Ornon", country: 'Francia', province: 'Sin informar', locality: "Villenave-d'Ornon", address: "33140 Villenave-d'Ornon", latitude: 44.788256, longitude: -0.567805, courtType: 'TRINQUET', sourceName: 'Frontons.net', sourceUrl: 'https://frontons.net/trinquete/1375', sourceSubtype: 'trinquete', photoCount: 1, active: true },
      right: { id: 1376, name: "Trinquete de Villenave-d'Ornon", institutionName: "Trinquete de Villenave-d'Ornon", country: 'Francia', province: 'Sin informar', locality: "Villenave-d'Ornon", address: "33140 Villenave-d'Ornon", latitude: 44.788383, longitude: -0.567797, courtType: 'TRINQUET', sourceName: 'Frontons.net', sourceUrl: 'https://frontons.net/trinquete/1376', sourceSubtype: 'trinquete', photoCount: 0, active: true },
    }],
  };
  vi.mocked(getAdminCommunityCourtDuplicates).mockResolvedValueOnce(duplicatePage).mockResolvedValueOnce({ ...duplicatePage, total: 0, items: [] });
  vi.mocked(mergeAdminCommunityCourtDuplicate).mockResolvedValue({ kept: {} as never, removedId: 1376 });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(AdminCommunityCourtsPage))));

  await act(async () => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Revisar duplicados')!.click());
  expect(container.textContent).toContain('14 m');
  const keepButtons = [...container.querySelectorAll('button')].filter((button) => button.textContent === 'Conservar esta ficha');
  await act(async () => keepButtons[0].click());

  expect(mergeAdminCommunityCourtDuplicate).toHaveBeenCalledWith(1375, 1376);
  expect(container.textContent).toContain('Se fusionó la ficha #1376 dentro de la #1375');
});

it('merges every high-confidence duplicate with one confirmed action', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(getAdminCommunityCourts).mockResolvedValue(page([]));
  const court = (id: number) => ({ id, name: 'Frontón de Leganés', institutionName: 'Frontón de Leganés', country: 'España', province: 'Madrid', locality: 'Leganés', address: '28914 Leganés', latitude: 40.3197, longitude: -3.7729, courtType: 'FRONTON' as const, sourceName: 'Frontons.net', sourceUrl: `https://frontons.net/fronton-pared-izquierda/${id}`, sourceSubtype: 'frontón de pared izquierda', photoCount: 0, active: true });
  const duplicates: AdminCommunityCourtDuplicatePage = {
    total: 1, page: 1, pageSize: 25, pages: 1, countries: ['España'], highConfidencePairs: 1, highConfidenceRemovals: 1,
    items: [{ left: court(3301), right: court(3314), distanceMeters: 8, confidence: 'HIGH', reasons: ['Coincide la dirección.'] }],
  };
  vi.mocked(getAdminCommunityCourtDuplicates).mockResolvedValueOnce(duplicates).mockResolvedValueOnce({ ...duplicates, total: 0, highConfidencePairs: 0, highConfidenceRemovals: 0, items: [] });
  vi.mocked(mergeHighConfidenceAdminCommunityCourtDuplicates).mockResolvedValue({ mergedGroups: 1, removed: 1, keptIds: [3301] });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(AdminCommunityCourtsPage))));

  await act(async () => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Revisar duplicados')!.click());
  await act(async () => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Fusionar y eliminar 1 duplicado')!.click());

  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('única transacción'));
  expect(mergeHighConfidenceAdminCommunityCourtDuplicates).toHaveBeenCalledWith(undefined);
  expect(container.textContent).toContain('Se fusionaron 1 grupos y se eliminaron 1 fichas duplicadas');
});

it('matches names and locations without requiring accents', () => {
  const courts = [{ id: 1, name: 'Peña Central', institutionName: 'Asociación Atlética', country: 'Argentina', province: 'Córdoba', locality: 'Jesús María', locationConfirmed: false, active: false } as AdminCommunityCourtSummary];
  expect(filterAdminCommunityCourts(courts, 'pena')).toEqual(courts);
  expect(filterAdminCommunityCourts(courts, 'jesus maria')).toEqual(courts);
  expect(filterAdminCommunityCourts(courts, 'visible')).toEqual([]);
  expect(filterAdminCommunityCourts(courts, '', 'PENDING')).toEqual(courts);
  expect(filterAdminCommunityCourts(courts, '', 'CONFIRMED')).toEqual([]);
});

it('separates approximate markers that share a locality', () => {
  const center = { latitude: -36.7769, longitude: -59.8585 };
  expect(offsetCoordinates(center, 0)).toEqual(center);
  expect(offsetCoordinates(center, 1)).not.toEqual(center);
  expect(offsetCoordinates(center, 2)).not.toEqual(offsetCoordinates(center, 1));
});
