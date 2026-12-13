import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { deleteTournament, getTournaments } from '../lib/api';
import { AdminTournamentsPage } from './AdminTournamentsPage';

vi.mock('../lib/api', () => ({ createTournament: vi.fn(), updateTournament: vi.fn(), deleteTournament: vi.fn(), getTournaments: vi.fn() }));

afterEach(() => { vi.resetAllMocks(); document.body.innerHTML = ''; });

it('only offers permanent deletion for a draft tournament and requires its exact name', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(getTournaments).mockResolvedValue([
    { id: 1, name: 'Copa real', feePerPlayer: 0, startsAt: null, endsAt: null, playingDays: [], city: null, status: 'ACTIVE' },
    { id: 2, name: 'Prueba Mi Copa', feePerPlayer: 0, startsAt: null, endsAt: null, playingDays: [], city: null, status: 'DRAFT' },
  ]);
  vi.mocked(deleteTournament).mockResolvedValue({ success: true, teams: 2, registrations: 2, players: 4 });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(AdminTournamentsPage))));
  const deletes = [...container.querySelectorAll<HTMLButtonElement>('button')].filter((button) => button.textContent === 'Eliminar');
  expect(deletes).toHaveLength(1);
  await act(async () => deletes[0].click());
  const confirmation = document.querySelector<HTMLInputElement>('[role="dialog"] input')!;
  expect(confirmation).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(confirmation, 'Prueba Mi Copa');
    confirmation.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const permanent = [...document.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === 'Eliminar definitivamente')!;
  expect(permanent.disabled).toBe(false);
  await act(async () => permanent.click());
  expect(deleteTournament).toHaveBeenCalledWith(2);
  await act(async () => root.unmount());
});
