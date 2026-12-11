import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { CommunityCourt } from '../types';
import { courtMarkerStyle, CourtMapPopupContent } from './CourtMap';

let root: Root;
let container: HTMLDivElement;
afterEach(async () => { if (root) await act(async () => root.unmount()); container?.remove(); });

const court: CommunityCourt = {
  id: 12, name: 'Cancha principal', institutionName: 'Club Paraná', organizationType: 'CLUB', crestUrl: null,
  country: 'Argentina', province: 'Entre Ríos', locality: 'Paraná', address: 'Urquiza 123', courtType: 'TRINQUET',
  frontisFinish: 'TRADITIONAL', courtColor: 'WHITE', history: null, inaugurationDate: null, contactName: null,
  contactPhone: null, contactEmail: null, contactUrl: null, hasSchool: true, hasCourtKeeper: false, currentlyInUse: true,
  trinquetShareMaterial: 'WOOD', trinquetShareMaterialOther: null, frontonWallOrientation: null, frontonTambur: null,
  frontonHasCacerola: null, frontonBackType: null, frontonReboundMaterial: null, latitude: -31, longitude: -60, locationConfirmed: true,
  lengthMeters: null, widthMeters: null, photos: [], totalPlayers: 20, createdAt: '', playerGroups: [],
  sourceName: 'Frontons.net', sourceUrl: 'https://www.frontons.net/fronton/12',
};

it('shows useful court information and links to the full card', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const onDetails = vi.fn();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(createElement(CourtMapPopupContent, { court, onDetails })));

  expect(container.querySelector('.court-map-popup-title')?.textContent).toBe('Club Paraná');
  expect(container.querySelector('.court-map-popup-court')?.textContent).toContain('Cancha principal');
  expect(container.textContent).toContain('Trinquete');
  expect(container.textContent).toContain('Con escuelita');
  expect(container.textContent).toContain('20 jugadores/as registrados');
  expect(container.querySelector<HTMLAnchorElement>('.court-map-popup-source a')?.href).toBe('https://www.frontons.net/');
  const link = container.querySelector<HTMLAnchorElement>('a[href="#cancha-12"]')!;
  await act(async () => link.click());
  expect(onDetails).toHaveBeenCalledWith(court);
});

it('uses review and inactivity colors before the court-type color', () => {
  expect(courtMarkerStyle({ courtType: 'TRINQUET', currentlyInUse: true, needsReview: false }, false).fillColor).toBe('#173f39');
  expect(courtMarkerStyle({ courtType: 'TRINQUET', currentlyInUse: false, needsReview: false }, false).fillColor).toBe('#7a8588');
  expect(courtMarkerStyle({ courtType: 'FRONTON', currentlyInUse: false, needsReview: true }, false).fillColor).toBe('#d6922e');
});
