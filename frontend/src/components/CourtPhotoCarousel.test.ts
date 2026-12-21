import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { CommunityCourt } from '../types';
import { buildCourtPhotoSlides, CourtPhotoCarousel } from './CourtPhotoCarousel';

vi.mock('../lib/api', () => ({ resolveApiAssetUrl: (path: string) => path }));

let root: Root;
let container: HTMLDivElement;
afterEach(async () => { if (root) await act(async () => root.unmount()); container?.remove(); });

const minimalCourt = (id: number, name: string, photos: CommunityCourt['photos']): CommunityCourt => ({
  id, name, institutionName: name, organizationType: 'CLUB', crestUrl: null, country: 'Argentina', province: 'Buenos Aires', locality: 'Azul', address: null,
  courtType: 'TRINQUET', frontisFinish: 'TRADITIONAL', courtColor: 'WHITE', history: null, inaugurationDate: null, contactName: null, contactPhone: null,
  contactEmail: null, contactUrl: null, hasSchool: false, hasCourtKeeper: false, currentlyInUse: true, photos, trinquetShareMaterial: 'WOOD', trinquetShareMaterialOther: null,
  frontonWallOrientation: null, frontonTambur: null, frontonHasCacerola: null, frontonBackType: null, frontonReboundMaterial: null, latitude: -34, longitude: -58, locationConfirmed: true,
  lengthMeters: null, widthMeters: null, totalPlayers: 1, createdAt: '', playerGroups: [{ gender: 'MALE', minAge: 20, maxAge: 60, playerCount: 1 }],
});

it('accepts optimized catalog entries before their photos are loaded', () => {
  expect(buildCourtPhotoSlides([{ id: 1, name: 'Cancha resumida', institutionName: 'Club' }])).toEqual([]);
});

it('flattens the photos in visible court order and advances to the next court', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const slides = buildCourtPhotoSlides([
    minimalCourt(1, 'Cancha Norte', [{ id: 11, url: '/norte-1.jpg', originalName: 'norte-1.jpg' }, { id: 12, url: '/norte-2.jpg', originalName: 'norte-2.jpg' }]),
    minimalCourt(2, 'Cancha Sur', [{ id: 21, url: '/sur-1.jpg', originalName: 'sur-1.jpg' }]),
  ]);
  expect(slides.map((slide) => `${slide.courtId}-${slide.photoId}`)).toEqual(['1-11', '1-12', '2-21']);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(CourtPhotoCarousel, { slides, initialIndex: 1, onClose: vi.fn() })));

  expect(container.textContent).toContain('Cancha Norte');
  expect(container.textContent).toContain('Siguiente cancha');
  expect(container.querySelector('img')?.classList.contains('court-photo-carousel-image')).toBe(true);
  expect(container.querySelector('img')?.getAttribute('draggable')).toBe('false');
  const next = [...container.querySelectorAll('button')].find((button) => button.textContent?.includes('Siguiente cancha'))!;
  await act(async () => next.click());
  expect(container.textContent).toContain('Cancha Sur');
  expect(container.querySelector('img')?.getAttribute('src')).toBe('/sur-1.jpg');

  const stage = container.querySelector('.court-photo-carousel-stage')!;
  const touchStart = new Event('touchstart', { bubbles: true });
  Object.defineProperty(touchStart, 'touches', { value: [{ clientX: 180 }] });
  const touchEnd = new Event('touchend', { bubbles: true });
  Object.defineProperty(touchEnd, 'changedTouches', { value: [{ clientX: 40 }] });
  await act(async () => { stage.dispatchEvent(touchStart); stage.dispatchEvent(touchEnd); });
  expect(container.textContent).toContain('Cancha Norte');
  expect(container.querySelector('img')?.getAttribute('src')).toBe('/norte-1.jpg');
});
