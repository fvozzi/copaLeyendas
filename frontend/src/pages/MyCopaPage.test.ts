import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { MyCopaPage } from './MyCopaPage';
import { getPlayerPortal, getPlayerPortalPreview } from '../lib/api';

vi.mock('../lib/api', () => ({
  getPlayerPortal: vi.fn(), getPlayerPortalPreview: vi.fn(), getPlayerPushConfig: vi.fn(), subscribePlayerPush: vi.fn(), subscribePlayerPreviewPush: vi.fn(), sendPlayerPreviewTestNotification: vi.fn(), unsubscribePlayerPush: vi.fn(),
}));

let root: Root;
let container: HTMLDivElement;

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  container?.remove();
  localStorage.clear();
  vi.useRealTimers();
  vi.clearAllMocks();
});

it('restores the saved player, retries after a failed refresh and stops on logout', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  localStorage.setItem('copa_leyendas_player_document', '12345678');
  const data = {
    tournament: { id: 1, name: 'Copa', startsAt: '2027-02-26', endsAt: '2027-02-28', city: 'Azul' },
    player: { fullName: 'Ana Pérez', documentNumber: '••••5678' },
    teams: [], matches: [], zones: [], nextMatch: null, estimateUpdatedAt: new Date().toISOString(),
  };
  vi.mocked(getPlayerPortal).mockResolvedValueOnce(data).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(data);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(MyCopaPage))));
  expect(getPlayerPortal).toHaveBeenCalledWith('12345678');
  await act(async () => vi.advanceTimersByTimeAsync(30000));
  expect(container.textContent).toContain('Hola, Ana');
  expect(container.textContent).toContain('No pudimos actualizar');
  await act(async () => window.dispatchEvent(new Event('online')));
  expect(container.textContent).not.toContain('No pudimos actualizar');
  await act(async () => container.querySelector<HTMLButtonElement>('.my-copa-heading button')!.click());
  await act(async () => vi.advanceTimersByTimeAsync(30000));
  expect(getPlayerPortal).toHaveBeenCalledTimes(3);
  expect(localStorage.getItem('copa_leyendas_player_document')).toBeNull();
});

it('finds a player by document and emphasizes the estimated next match', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(getPlayerPortal).mockResolvedValue({
    tournament: { id: 1, name: 'Copa 2027', startsAt: '2027-02-26', endsAt: '2027-02-28', city: 'Buenos Aires' },
    player: { fullName: 'Ana Pérez', documentNumber: '••••3456' },
    teams: [{ id: 20, name: 'Córdoba', category: 'Damas A', players: ['Ana Pérez', 'Bea Díaz'] }],
    matches: [{ id: 11, sequence: 8, status: 'READY', stage: 'ZONE', zoneName: 'Zona B', category: 'Damas A', scheduledAt: '2027-02-26T17:00:00Z', estimatedAt: '2027-02-26T17:40:00Z', matchesAhead: 2, court: { id: 8, name: 'Cancha 1', venue: { id: 4, name: 'Club Centro', address: 'Mitre 10', city: 'Buenos Aires', provinceName: 'CABA' } }, opponent: { id: 30, name: 'Rosario', players: ['Rival Uno', 'Rival Dos'] }, score: null },
      { id: 12, sequence: 15, status: 'READY', stage: 'ZONE', zoneName: 'Zona B', category: 'Damas A', scheduledAt: '2027-02-26T19:00:00Z', estimatedAt: '2027-02-26T19:00:00Z', matchesAhead: 4, court: { id: 8, name: 'Cancha 1', venue: { id: 4, name: 'Club Centro', address: 'Mitre 10', city: 'Buenos Aires', provinceName: 'CABA' } }, opponent: { id: 31, name: 'Junín', players: ['Otra Uno', 'Otra Dos'] }, score: null }],
    zones: [{ id: 5, name: 'Zona B', category: 'Damas A', qualifiersPerZone: 2,
      standings: [{ position: 1, registrationId: 20, team: { id: 20, name: 'Córdoba', players: ['Ana Pérez', 'Bea Díaz'] }, own: true, played: 1, wins: 1, losses: 0, pointsFor: 15, pointsAgainst: 9, tablePoints: 2 }, { position: 2, registrationId: 30, team: { id: 30, name: 'Rosario', players: ['Rival Uno', 'Rival Dos'] }, own: false, played: 1, wins: 0, losses: 1, pointsFor: 9, pointsAgainst: 15, tablePoints: 0 }],
      matches: [{ id: 10, sequence: 3, status: 'PLAYED', home: { id: 20, name: 'Córdoba', players: ['Ana Pérez', 'Bea Díaz'] }, away: { id: 30, name: 'Rosario', players: ['Rival Uno', 'Rival Dos'] }, homeScore: 15, awayScore: 9, scheduledAt: '2027-02-26T14:00:00Z', court: { id: 8, name: 'Cancha 1', venue: { id: 4, name: 'Club Centro', address: 'Mitre 10', city: 'Buenos Aires', provinceName: 'CABA' } } }],
      possibleNextMatches: [{ id: 50, sequence: 21, stage: 'QUARTERFINAL', condition: 'Si terminás 1.º en Zona B', opponent: { name: '2.º de Zona C', players: [] }, scheduledAt: '2027-02-27T17:00:00Z', court: { id: 8, name: 'Cancha 1', venue: { id: 4, name: 'Club Centro', address: 'Mitre 10', city: 'Buenos Aires', provinceName: 'CABA' } } }],
    }],
    nextMatch: { id: 11, sequence: 8, status: 'READY', stage: 'ZONE', zoneName: 'Zona B', category: 'Damas A', scheduledAt: '2027-02-26T17:00:00Z', estimatedAt: '2027-02-26T17:40:00Z', matchesAhead: 2, court: { id: 8, name: 'Cancha 1', venue: { id: 4, name: 'Club Centro', address: 'Mitre 10', city: 'Buenos Aires', provinceName: 'CABA' } }, opponent: { id: 30, name: 'Rosario', players: ['Rival Uno', 'Rival Dos'] }, score: null },
    estimateUpdatedAt: '2027-02-26T16:20:00Z',
  });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(MyCopaPage))));
  const input = container.querySelector<HTMLInputElement>('#player-document')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '32123456');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => container.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));

  expect(getPlayerPortal).toHaveBeenCalledWith('32123456');
  expect(localStorage.getItem('copa_leyendas_player_document')).toBe('32123456');
  expect(container.querySelector('.my-copa-next')?.textContent).toContain('Quedan 2 partidos antes del tuyo');
  expect(container.querySelector('.my-copa-next')?.textContent).toContain('Rosario');
  expect(container.querySelector('.my-copa-next h2')?.textContent).toMatch(/\d{2}:\d{2}/);
  expect(container.querySelector('.my-copa-next h2')?.textContent).not.toContain('Aproximadamente');
  expect(container.querySelector('.my-copa-next')?.textContent).toContain('Hora aproximada');
  expect(container.textContent).toContain('Club Centro · Cancha 1');
  expect(container.querySelector('.my-copa-following')?.textContent).toContain('Junín');
  expect(container.querySelector('.my-copa-following')?.textContent).toContain('Horario tentativo');
  expect(container.querySelectorAll('.my-copa-following .my-copa-match')).toHaveLength(1);
  expect(container.querySelector('.my-copa-zone')?.textContent).toContain('Clasifican 2');
  expect(container.querySelector('.my-copa-zone-table tr.is-own')?.textContent).toContain('Córdoba');
  expect(container.querySelector('.my-copa-zone')?.textContent).toContain('15 – 9');
  expect(container.querySelector('.my-copa-possibilities')?.textContent).toContain('2.º de Zona C');
});

it('uses the authenticated draft preview without publishing the tournament', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(getPlayerPortalPreview).mockResolvedValue({
    tournament: { id: 9, name: 'Prueba Mi Copa', startsAt: null, endsAt: null, city: null },
    player: { fullName: 'Ana Pérez', documentNumber: '••••3456' }, teams: [], matches: [], zones: [], nextMatch: null,
    estimateUpdatedAt: '2027-02-26T16:20:00Z',
  });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { initialEntries: ['/mi-copa?previewTournamentId=9'], future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(MyCopaPage))));
  const input = container.querySelector<HTMLInputElement>('#player-document')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, '32123456');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => container.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));

  expect(getPlayerPortalPreview).toHaveBeenCalledWith(9, '32123456');
  expect(getPlayerPortal).not.toHaveBeenCalled();
  expect(container.textContent).toContain('Vista previa administrativa');
  expect(container.textContent).toContain('no aparece en la web pública');
});
