import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPublicCourt, getPublicCourts, searchCommunityCourtLocation } from '../lib/api';
import type { CommunityCourt } from '../types';
import { CourtSubmissionPage, findSimilarCommunityCourts } from './CourtSubmissionPage';

vi.mock('../components/CourtMap', () => ({ CourtMap: ({ onPositionChange }: { onPositionChange: (position: { latitude: number; longitude: number }) => void }) => createElement('button', { type: 'button', id: 'choose-location', onClick: () => onPositionChange({ latitude: -34.6, longitude: -58.4 }) }, 'Elegir punto') }));
vi.mock('../lib/api', () => ({ createPublicCourt: vi.fn(), getPublicCourts: vi.fn(async () => []), getAdminCommunityCourt: vi.fn(), searchCommunityCourtLocation: vi.fn(), updateAdminCommunityCourt: vi.fn(), resolveApiAssetUrl: (path: string) => path }));

let root: Root;
let container: HTMLDivElement;
beforeEach(() => { vi.mocked(getPublicCourts).mockResolvedValue([]); });
afterEach(async () => { if (root) await act(async () => root.unmount()); container?.remove(); vi.resetAllMocks(); });

it('detects similar names without treating them as a validation error', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const existing = { id: 8, name: 'Cancha Central', institutionName: 'Club Central', locality: 'Azul', province: 'Buenos Aires', photos: [] } as unknown as CommunityCourt;
  expect(findSimilarCommunityCourts([existing], 'Cancha Sentral', '', undefined)).toEqual([existing]);
  vi.mocked(getPublicCourts).mockResolvedValue([existing]);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(CourtSubmissionPage))));
  const nameInput = [...container.querySelectorAll('label')].find((label) => label.textContent?.startsWith('Nombre de la cancha'))?.querySelector('input') as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(nameInput, 'Cancha Sentral');
    nameInput.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(container.textContent).toContain('Encontramos canchas con nombres parecidos');
  expect(container.textContent).toContain('podés continuar y publicar igualmente');
  expect(container.querySelector('.court-duplicate-warning')).not.toBeNull();
  expect(container.querySelector('.court-form-error-summary')).toBeNull();
});

it('explains clearly when required fields prevent saving', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  Object.defineProperty(window, 'requestAnimationFrame', { value: (callback: FrameRequestCallback) => { callback(0); return 1; }, configurable: true });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(CourtSubmissionPage))));

  await act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });

  expect(createPublicCourt).not.toHaveBeenCalled();
  expect(container.textContent).toContain('No pudimos guardar la cancha');
  expect(container.textContent).toContain('Nos falta la localidad o algún nombre');
  expect(container.textContent).toContain('Nombre de la cancha');
  expect(container.textContent).toContain('Localidad');
  expect(container.querySelector('.court-form-error-summary')?.textContent).not.toContain('Ubicación exacta en el mapa');
  expect(container.querySelector('.court-form-error-summary')?.textContent).not.toContain('Cantidad de jugadores/as');
});

it('auto-locates and saves while truncating or ignoring invalid optional data', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  Object.defineProperty(window, 'scrollTo', { value: vi.fn(), configurable: true });
  vi.mocked(searchCommunityCourtLocation).mockResolvedValue({ latitude: -36.77, longitude: -59.85, displayName: 'Azul, Buenos Aires, Argentina' });
  vi.mocked(createPublicCourt).mockImplementation(async (payload) => ({ id: 2, totalPlayers: 0, createdAt: '', crestUrl: null, ...payload, photos: [], playerGroups: payload.playerGroups }));
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(CourtSubmissionPage))));

  setValue('Nombre de la cancha', 'Central');
  setValue('Localidad', 'Azul');
  setValue('Correo electrónico', 'esto no es un correo');
  setValue('Historia de la cancha', 'h'.repeat(25_000));
  await act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });

  expect(searchCommunityCourtLocation).toHaveBeenCalledWith({ query: 'Azul, Argentina', countryCode: 'ar' });
  expect(createPublicCourt).toHaveBeenCalledWith(expect.objectContaining({ name: 'Central', institutionName: 'Central', province: 'Sin informar', latitude: -36.77, longitude: -59.85, locationConfirmed: false, contactEmail: null, playerGroups: [], history: 'h'.repeat(20_000) }), [], null);
  expect(container.textContent).toContain('ya forma parte del mapa');
  expect(container.textContent).toContain('La historia se guardó hasta el límite');
  expect(container.textContent).toContain('Se omitió el correo');

  function setValue(labelText: string, value: string) {
    const label = [...container.querySelectorAll('label')].find((candidate) => candidate.textContent?.startsWith(labelText));
    const control = label?.querySelector('input,textarea') as HTMLInputElement | HTMLTextAreaElement;
    act(() => {
      const prototype = control instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(control, value);
      control.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
});

it('submits the exact map point and a configurable player group', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  Object.defineProperty(window, 'scrollTo', { value: vi.fn(), configurable: true });
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:court-photo'), configurable: true });
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
  vi.mocked(createPublicCourt).mockImplementation(async (payload) => ({ id: 1, totalPlayers: 30, createdAt: '', crestUrl: null, ...payload, playerGroups: payload.playerGroups, photos: [] }));
  vi.mocked(searchCommunityCourtLocation).mockResolvedValue({ latitude: -34.61, longitude: -58.42, displayName: 'Morón, Buenos Aires, Argentina' });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(MemoryRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, createElement(CourtSubmissionPage))));

  setLabelValue('Nombre de la cancha', 'Central');
  setLabelValue('Tipo de institución', 'ASSOCIATION');
  setLabelValue('Nombre de la asociación', 'Asociación Central');
  setLabelValue('Provincia / departamento / estado', 'Buenos Aires');
  setLabelValue('Localidad', 'Morón');
  const searchButton = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Buscar localidad') as HTMLButtonElement;
  await act(async () => searchButton.click());
  expect(searchCommunityCourtLocation).toHaveBeenCalledWith({ query: 'Morón, Buenos Aires, Argentina', countryCode: 'ar' });
  expect(container.textContent).toContain('Tradicional');
  expect(container.textContent).toContain('Duro / piedra o mármol');
  setLabelValue('Tipo de frontis', 'HARD_STONE');
  expect(container.textContent).toContain('Amarillo');
  expect(container.textContent).toContain('Celeste');
  expect(container.textContent).toContain('Otro');
  setLabelValue('Color', 'LIGHT_BLUE');
  setLabelValue('Historia de la cancha', 'Construida por vecinos en 1950.');
  setLabelValue('Fecha de inauguración', '1950-05-10');
  setLabelValue('Nombre o institución', 'Secretaría del club');
  setLabelValue('Teléfono / WhatsApp', '+54 9 11 1234-5678');
  setLabelValue('Correo electrónico', 'club@example.com');
  setLabelValue('Web', 'example.com');
  setLabelValue('Instagram', '@clubcentral');
  await clickLabelCheckbox('Cuenta con escuelita');
  await clickLabelCheckbox('Tiene canchero');
  const crest = new File(['escudo'], 'escudo.png', { type: 'image/png' });
  const crestInput = [...container.querySelectorAll('label')].find((label) => label.textContent?.startsWith('Escudo del club'))?.querySelector('input[type="file"]') as HTMLInputElement;
  Object.defineProperty(crestInput, 'files', { value: [crest], configurable: true });
  await act(async () => { crestInput.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(container.textContent).toContain('Quitar nuevo escudo');
  const photo = new File(['foto'], 'cancha.jpg', { type: 'image/jpeg' });
  const photoInput = [...container.querySelectorAll('label')].find((label) => label.textContent?.startsWith('Agregar fotos'))?.querySelector('input[type="file"]') as HTMLInputElement;
  Object.defineProperty(photoInput, 'files', { value: [photo], configurable: true });
  await act(async () => { photoInput.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(container.textContent).toContain('cancha.jpg');
  expect(container.textContent).toContain('Material del share');
  setLabelValue('Tipo de cancha', 'FRONTON');
  expect(container.textContent).not.toContain('Material del share');
  expect(container.textContent).toContain('Orientación de las paredes');
  expect(container.textContent).toContain('Pared izquierda larga (sin derecha)');
  expect(container.textContent).toContain('Pared derecha larga (sin izquierda)');
  expect(container.textContent).toContain('Sin rebote');
  setLabelValue('Orientación de las paredes', 'RIGHT_ONLY');
  setLabelValue('Tambur', 'BOTH');
  setLabelValue('Material del rebote', 'Material');
  await clickLabelCheckbox('Tiene cacerola');
  setInputValueByAria('Mujeres, entre 0 y 20', '30');
  await act(async () => { (container.querySelector('#choose-location') as HTMLButtonElement).click(); });
  await act(async () => { container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });

  expect(createPublicCourt).toHaveBeenCalledWith(expect.objectContaining({ name: 'Central', organizationType: 'ASSOCIATION', institutionName: 'Asociación Central', locality: 'Morón', latitude: -34.6, longitude: -58.4, locationConfirmed: true, frontisFinish: 'HARD_STONE', courtColor: 'LIGHT_BLUE', history: 'Construida por vecinos en 1950.', inaugurationDate: '1950-05-10', contactName: 'Secretaría del club', contactPhone: '+54 9 11 1234-5678', contactEmail: 'club@example.com', contactUrl: 'https://example.com/', contactInstagram: 'https://www.instagram.com/clubcentral/', hasSchool: true, hasCourtKeeper: true, currentlyInUse: true, courtType: 'FRONTON', frontonWallOrientation: 'RIGHT_ONLY', frontonTambur: 'BOTH', frontonHasCacerola: true, frontonBackType: 'REBOUND', frontonReboundMaterial: 'Material', playerGroups: [{ gender: 'FEMALE', minAge: 0, maxAge: 20, playerCount: 30 }] }), [photo], crest);

  function setInputValueByAria(label: string, value: string) {
    const control = container.querySelector(`input[aria-label="${label}"]`) as HTMLInputElement;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(control, value);
      control.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  async function clickLabelCheckbox(labelText: string) {
    const label = [...container.querySelectorAll('label')].find((candidate) => candidate.textContent?.startsWith(labelText));
    await act(async () => { (label?.querySelector('input') as HTMLInputElement).click(); });
  }

  function setLabelValue(labelText: string, value: string) {
    const label = [...container.querySelectorAll('label')].find((candidate) => candidate.textContent?.startsWith(labelText));
    const control = label?.querySelector('input,select,textarea') as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
    act(() => {
      const prototype = control instanceof HTMLSelectElement ? HTMLSelectElement.prototype : control instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(control, value);
      control.dispatchEvent(new Event(control instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
    });
  }
});
