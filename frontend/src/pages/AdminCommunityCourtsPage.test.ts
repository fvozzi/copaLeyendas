import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { deleteAdminCommunityCourt, getAdminCommunityCourts } from '../lib/api';
import type { AdminCommunityCourt } from '../types';
import { AdminCommunityCourtsPage } from './AdminCommunityCourtsPage';

vi.mock('../lib/api', () => ({ getAdminCommunityCourts: vi.fn(), deleteAdminCommunityCourt: vi.fn() }));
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
