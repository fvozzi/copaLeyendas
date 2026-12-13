import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AdminTournamentRostersPage } from './AdminTournamentRostersPage';
import { getLocalities, getPlayers, getTournamentRosters, getTournaments } from '../lib/api';

vi.mock('../lib/api', () => ({
  getLocalities: vi.fn(), getPlayers: vi.fn(), getTournamentRosters: vi.fn(), getTournaments: vi.fn(), saveTournamentRoster: vi.fn(),
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  vi.mocked(getTournaments).mockResolvedValue([{ id: 10, name: 'Copa Leyendas 2027', status: 'ACTIVE' }] as never);
  vi.mocked(getLocalities).mockResolvedValue([{ id: 7, name: 'Azul', provinceName: 'Buenos Aires', active: true }] as never);
  vi.mocked(getPlayers).mockResolvedValue([{ id: 1, fullName: 'Ana Pérez', dni: '12345678', assignments: [] }] as never);
  vi.mocked(getTournamentRosters).mockResolvedValue({
    tournament: { id: 10, name: 'Copa Leyendas 2027', status: 'ACTIVE' },
    summaries: [{ tournamentCategoryId: 4, categoryId: 2, categoryName: 'Damas A', plannedTeamCount: 16, teamCount: 20, registeredTeamCount: 18, confirmedTeamCount: 14, playerCount: 40 }],
    teams: [{ categoryId: 2, categoryName: 'Damas A', localityId: 7, localityName: 'Azul', provinceName: 'Buenos Aires', players: [{ id: 1, fullName: 'Ana Pérez', dni: '12345678' }], accessGrantStatus: 'USED', registrationStatus: 'CONFIRMED', registrationId: 90 }],
  } as never);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.clearAllMocks();
});

it('shows category capacity and the edition-specific team roster', async () => {
  await act(async () => root.render(createElement(MemoryRouter, null, createElement(AdminTournamentRostersPage))));
  expect(container.textContent).toContain('Equipos por categoría');
  expect(container.textContent).toContain('20 / 16 equipos');
  expect(container.textContent).toContain('Supera la planificación por 4');
  expect(container.textContent).toContain('Azul');
  expect(container.textContent).toContain('Ana Pérez');
  expect(container.textContent).toContain('Confirmada');
  const team = container.querySelector<HTMLDetailsElement>('.roster-team-card')!;
  expect(team.open).toBe(false);
  expect(team.querySelector('summary')?.textContent).toBe('Azul+');
});
