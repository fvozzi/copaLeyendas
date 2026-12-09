import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { deleteAdminCommunityCourt, getAdminCommunityCourts } from '../lib/api';
import type { AdminCommunityCourtPage, AdminCommunityCourtSummary } from '../types';
import { AdminCommunityCourtsPage, filterAdminCommunityCourts, offsetCoordinates } from './AdminCommunityCourtsPage';

vi.mock('../lib/api', () => ({
  getAdminCommunityCourts: vi.fn(), deleteAdminCommunityCourt: vi.fn(), confirmAndPublishAdminCommunityCourt: vi.fn(), previewCommunityCourtImport: vi.fn(), confirmCommunityCourtImport: vi.fn(), searchCommunityCourtLocation: vi.fn(),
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
