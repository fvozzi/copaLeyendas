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
  vi.clearAllMocks();
});

it('finds a player by document and emphasizes the estimated next match', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(getPlayerPortal).mockResolvedValue({
    tournament: { id: 1, name: 'Copa 2027', startsAt: '2027-02-26', endsAt: '2027-02-28', city: 'Buenos Aires' },
    player: { fullName: 'Ana Pérez', documentNumber: '••••3456' },
    teams: [{ id: 20, name: 'Córdoba', category: 'Damas A', players: ['Ana Pérez', 'Bea Díaz'] }],
    matches: [{ id: 11, sequence: 8, status: 'READY', stage: 'ZONE', zoneName: 'Zona B', category: 'Damas A', scheduledAt: '2027-02-26T17:00:00Z', estimatedAt: '2027-02-26T17:40:00Z', matchesAhead: 2, court: { id: 8, name: 'Cancha 1', venue: { id: 4, name: 'Club Centro', address: 'Mitre 10', city: 'Buenos Aires', provinceName: 'CABA' } }, opponent: { id: 30, name: 'Rosario', players: ['Rival Uno', 'Rival Dos'] }, score: null },
      { id: 12, sequence: 15, status: 'READY', stage: 'ZONE', zoneName: 'Zona B', category: 'Damas A', scheduledAt: '2027-02-26T19:00:00Z', estimatedAt: '2027-02-26T19:00:00Z', matchesAhead: 4, court: { id: 8, name: 'Cancha 1', venue: { id: 4, name: 'Club Centro', address: 'Mitre 10', city: 'Buenos Aires', provinceName: 'CABA' } }, opponent: { id: 31, name: 'Junín', players: ['Otra Uno', 'Otra Dos'] }, score: null }],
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
  expect(container.querySelector('.my-copa-next')?.textContent).toContain('Quedan 2 partidos antes del tuyo');
  expect(container.querySelector('.my-copa-next')?.textContent).toContain('Rosario');
  expect(container.textContent).toContain('Club Centro · Cancha 1');
  expect(container.querySelector('.my-copa-following')?.textContent).toContain('Junín');
  expect(container.querySelector('.my-copa-following')?.textContent).toContain('Horario tentativo');
  expect(container.querySelectorAll('.my-copa-following .my-copa-match')).toHaveLength(1);
});

it('uses the authenticated draft preview without publishing the tournament', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(getPlayerPortalPreview).mockResolvedValue({
    tournament: { id: 9, name: 'Prueba Mi Copa', startsAt: null, endsAt: null, city: null },
    player: { fullName: 'Ana Pérez', documentNumber: '••••3456' }, teams: [], matches: [], nextMatch: null,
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
