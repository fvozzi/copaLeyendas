import { expect, it } from 'vitest';
import { frontonBackLabels, frontonWallLabels, frontonsNetRecordUrl, isFrontonsNetCourt, pelotaCountries, pelotaCountryGeocodingCode } from './court-directory';

it('offers the countries with federations affiliated to international Basque pelota', () => {
  const names = pelotaCountries.map((country) => country.name);

  expect(names).toEqual(expect.arrayContaining([
    'Argentina', 'España', 'Euskadi', 'Francia', 'Portugal', 'México', 'Estados Unidos', 'Italia', 'Uruguay', 'República de Guinea',
  ]));
  expect(new Set(pelotaCountries.map((country) => country.code)).size).toBe(pelotaCountries.length);
  expect(names).not.toContain('Surinam');
  expect(names).not.toContain('Guinea Ecuatorial');
});

it('uses Spain only as Euskadi geocoding scope while keeping a distinct federation code', () => {
  expect(pelotaCountries.find((country) => country.name === 'Euskadi')?.code).toBe('eus');
  expect(pelotaCountryGeocodingCode('Euskadi')).toBe('es');
  expect(pelotaCountryGeocodingCode('Argentina')).toBe('ar');
});

it('offers frontons with only one long side wall', () => {
  expect(frontonWallLabels.LEFT_ONLY).toBe('Pared izquierda larga (sin derecha)');
  expect(frontonWallLabels.RIGHT_ONLY).toBe('Pared derecha larga (sin izquierda)');
});

it('offers a fronton without a rebound wall', () => {
  expect(frontonBackLabels.NO_REBOUND).toBe('Sin rebote');
});

it('recognizes only genuine Frontons.net sources and exposes their original record', () => {
  expect(isFrontonsNetCourt({ sourceName: 'Frontons.net', sourceUrl: null })).toBe(true);
  expect(isFrontonsNetCourt({ sourceName: null, sourceUrl: 'https://www.frontons.net/fronton/42' })).toBe(true);
  expect(isFrontonsNetCourt({ sourceName: null, sourceUrl: 'https://frontons.net.evil.example/fronton/42' })).toBe(false);
  expect(frontonsNetRecordUrl('https://www.frontons.net/fronton/42')).toBe('https://www.frontons.net/fronton/42');
  expect(frontonsNetRecordUrl('https://www.frontons.net')).toBeNull();
});
