import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { deleteAdminCommunityCourt, getAdminCommunityCourts } from '../lib/api';
import type { AdminCommunityCourt } from '../types';
import { AdminCommunityCourtsPage, filterAdminCommunityCourts, offsetCoordinates } from './AdminCommunityCourtsPage';

vi.mock('../lib/api', () => ({
  getAdminCommunityCourts: vi.fn(), deleteAdminCommunityCourt: vi.fn(), confirmAndPublishAdminCommunityCourt: vi.fn(), previewCommunityCourtImport: vi.fn(), confirmCommunityCourtImport: vi.fn(), searchCommunityCourtLocation: vi.fn(),
}));
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { role: 'DIRECTOR' } }) }));

let root: Root;
let container: HTMLDivElement;
afterEach(async () => { if (root) await act(async () => root.unmount()); container?.remove(); vi.resetAllMocks(); });

it('lists public directory courts and lets a director delete a duplicate after confirmation', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(getAdminCommunityCourts).mockResolvedValue([{ id: 7, name: 'Central', organizationType: 'CLUB', institutionName: 'Club Central', country: 'Argentina', province: 'Buenos Aires', locality: 'Azul', courtType: 'TRINQUET', active: true } as AdminCommunityCourt]);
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
    { id: 7, name: 'Trinquete Alfredo Miguelez', organizationType: 'CLUB', institutionName: 'Azul Athletic Club', country: 'Argentina', province: 'Buenos Aires', locality: 'Azul', courtType: 'TRINQUET', active: true },
    { id: 8, name: 'Rinconcito', organizationType: 'PRIVATE_ESTABLISHMENT', institutionName: 'Rinconcito', country: 'Argentina', province: 'Buenos Aires', locality: 'Capilla del Señor', courtType: 'FRONTON', active: true },
  ] as AdminCommunityCourt[];
  vi.mocked(getAdminCommunityCourts).mockResolvedValue(courts);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(AdminCommunityCourtsPage))));

  const search = container.querySelector<HTMLInputElement>('input[aria-label="Buscar cancha del directorio"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(search, 'capilla');
    search.dispatchEvent(new Event('input', { bubbles: true }));
  });

  expect(container.textContent).toContain('Rinconcito');
  expect(container.textContent).not.toContain('Trinquete Alfredo Miguelez');
  expect(container.querySelector<HTMLAnchorElement>('a[href="/app/directorio-canchas/8/editar"]')?.textContent).toBe('Editar');
});

it('matches names and locations without requiring accents', () => {
  const courts = [{ id: 1, name: 'Peña Central', institutionName: 'Asociación Atlética', country: 'Argentina', province: 'Córdoba', locality: 'Jesús María', active: false } as AdminCommunityCourt];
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
