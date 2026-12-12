import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AdminPlayersPage } from './AdminPlayersPage';
import { getLocalities, getPlayerPhoto, getPlayers, getTournaments, updatePlayer } from '../lib/api';
vi.mock('../lib/api', () => ({ getLocalities: vi.fn(), getPlayerPhoto: vi.fn(), getPlayers: vi.fn(), getTournaments: vi.fn(), createPlayer: vi.fn(), deletePlayer: vi.fn(), downloadPlayersExport: vi.fn(), updatePlayer: vi.fn() }));
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:photo'); static revokeObjectURL = vi.fn(); });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  vi.mocked(getPlayers).mockResolvedValue([{ id: 1, fullName: 'Player One', hasPhoto: true }, { id: 2, fullName: 'Player Two', hasPhoto: false }] as never);
  vi.mocked(getLocalities).mockResolvedValue([]);
  vi.mocked(getTournaments).mockResolvedValue([{ id: 10, name: 'Copa 2026', status: 'ACTIVE' }] as never);
  vi.mocked(getPlayerPhoto).mockResolvedValue(new Blob(['photo'], { type: 'image/webp' }));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
it('keeps every sortable column header available on mobile layouts', async () => {
  await act(async () => root.render(createElement(AdminPlayersPage)));
  const tableRegion = container.querySelector('.players-data-card .preserve-table-mobile');
  expect(tableRegion?.getAttribute('role')).toBe('region');
  expect(tableRegion?.querySelector('.admin-grid-scroll-hint')?.textContent).toContain('Tocá un encabezado para ordenar');
  expect(container.querySelectorAll('.players-data-card thead .admin-grid-sort')).toHaveLength(14);
});
it('opens a saved photo and offers a download only for players with a photo', async () => {
  await act(async () => root.render(createElement(AdminPlayersPage)));
  const view = Array.from(container.querySelectorAll('button')).filter((button) => button.textContent === 'Ver foto');
  expect(view).toHaveLength(1);
  expect(container.textContent).toContain('Sin foto');
  await act(async () => view[0].click());
  expect(getPlayerPhoto).toHaveBeenCalledWith(1);
  expect(document.querySelector('img[alt="Foto de Player One"]')?.getAttribute('src')).toBe('blob:photo');
});
it('downloads the authenticated photo with the player name and image extension', async () => {
  const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.download).toBe('Player One.webp');
    expect(this.href).toBe('blob:photo');
  });
  await act(async () => root.render(createElement(AdminPlayersPage)));
  const download = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Descargar')!;
  await act(async () => download.click());
  expect(getPlayerPhoto).toHaveBeenCalledWith(1);
  expect(clicked).toHaveBeenCalledOnce();
});

it('shows the brand, birth date and Instagram, distinguishing no agreement from missing data', async () => {
  vi.mocked(getPlayers).mockResolvedValue([
    { id: 1, fullName: 'Player One', birthDate: '1980-04-03', instagram: '@jugadora', hasCommercialAgreement: true, commercialAgreementDetails: 'Dabber' },
    { id: 2, fullName: 'Player Two', hasCommercialAgreement: false },
    { id: 3, fullName: 'Player Three', hasCommercialAgreement: null },
  ] as never);
  await act(async () => root.render(createElement(AdminPlayersPage)));
  const rows = container.querySelectorAll('tbody tr');
  expect(rows[0].querySelector('[data-label="Marca / acuerdo"]')?.textContent).toBe('Dabber');
  expect(rows[0].querySelector('[data-label="Nacimiento"]')?.textContent).toBe('03/04/1980');
  expect(rows[0].querySelector('[data-label="Instagram"]')?.textContent).toBe('@jugadora');
  expect(rows[1].querySelector('[data-label="Marca / acuerdo"]')?.textContent).toBe('Sin acuerdo');
  expect(rows[2].querySelector('[data-label="Marca / acuerdo"]')?.textContent).toBe('Sin datos');
});

it('shows the category of each player and a clear value when it is unknown', async () => {
  vi.mocked(getPlayers).mockResolvedValue([
    { id: 1, fullName: 'Player One', categoryName: 'Silvina Cimadamore' },
    { id: 2, fullName: 'Player Two', categoryName: null },
  ] as never);
  await act(async () => root.render(createElement(AdminPlayersPage)));
  const rows = container.querySelectorAll('tbody tr');
  expect(rows[0].querySelector('[data-label="Categoria"]')?.textContent).toBe('Silvina Cimadamore');
  expect(rows[1].querySelector('[data-label="Categoria"]')?.textContent).toBe('Sin asignar');
});

it('shows the assigned shirt brand and color', async () => {
  vi.mocked(getPlayers).mockResolvedValue([
    { id: 1, fullName: 'Player One', shirtModel: 'Guastavino Color 2' },
    { id: 2, fullName: 'Player Two', shirtModel: null },
  ] as never);
  await act(async () => root.render(createElement(AdminPlayersPage)));
  const rows = container.querySelectorAll('tbody tr');
  expect(rows[0].querySelector('[data-label="Camiseta"]')?.textContent).toBe('Guastavino Color 2');
  expect(rows[1].querySelector('[data-label="Camiseta"]')?.textContent).toBe('Sin asignar');
});

it('allows changing the persisted shirt model from the player editor', async () => {
  vi.mocked(getPlayers).mockResolvedValue([{
    id: 1, fullName: 'Player One', dni: '12345678', localityId: null,
    shirtModel: 'Guastavino Color 2',
  }] as never);
  vi.mocked(updatePlayer).mockResolvedValue({} as never);
  await act(async () => root.render(createElement(AdminPlayersPage)));
  const edit = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Editar')!;
  await act(async () => edit.click());
  const modelSelect = Array.from(document.querySelectorAll('label')).find((label) => label.textContent?.includes('Modelo asignado'))!.querySelector('select')!;
  expect(modelSelect.value).toBe('Guastavino Color 2');
  await act(async () => {
    modelSelect.value = 'Dabber Color 4';
    modelSelect.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const save = Array.from(document.querySelectorAll('button')).find((button) => button.textContent === 'Guardar')!;
  await act(async () => save.click());
  expect(updatePlayer).toHaveBeenCalledWith(1, expect.objectContaining({ shirtModel: 'Dabber Color 4' }));
});

it('sends an explicit null when removing the locality assignment', async () => {
  vi.mocked(getPlayers).mockResolvedValue([{
    id: 1, fullName: 'Player One', dni: '12345678', sex: 'FEMALE', assignments: [{ id: 2, tournamentId: 10, playerId: 1, localityId: 7, locality: { id: 7, name: 'Equipo', provinceName: 'Buenos Aires' } }],
  }] as never);
  vi.mocked(getLocalities).mockResolvedValue([{ id: 7, name: 'Equipo', provinceName: 'Buenos Aires' }] as never);
  vi.mocked(updatePlayer).mockResolvedValue({} as never);
  await act(async () => root.render(createElement(AdminPlayersPage)));
  const edit = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Editar')!;
  await act(async () => edit.click());
  const locality = Array.from(document.querySelectorAll('label')).find((label) => label.textContent?.includes('Equipo / localidad en esa edición'))!.querySelector('select')!;
  await act(async () => { locality.value = ''; locality.dispatchEvent(new Event('change', { bubbles: true })); });
  const form = document.querySelector('form')!;
  await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  expect(updatePlayer).toHaveBeenCalledWith(1, expect.objectContaining({ tournamentId: 10, localityId: null }));
});

it('keeps the player dialog open and shows update errors inside it', async () => {
  vi.mocked(getPlayers).mockResolvedValue([{ id: 1, fullName: 'Player One', dni: '12345678', localityId: 7 }] as never);
  vi.mocked(updatePlayer).mockRejectedValue(new Error('No se pudo desasignar la jugadora.'));
  await act(async () => root.render(createElement(AdminPlayersPage)));
  const edit = Array.from(container.querySelectorAll('button')).find((button) => button.textContent === 'Editar')!;
  await act(async () => edit.click());
  const form = document.querySelector('form')!;
  await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(dialog).toBeTruthy();
  expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('No se pudo desasignar la jugadora.');
});
