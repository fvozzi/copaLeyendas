import { expect, it } from 'vitest';
import { pelotaCountries, pelotaCountryGeocodingCode } from './court-directory';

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
