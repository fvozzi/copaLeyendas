import { describe, expect, it } from 'vitest';
import { parseCsv, parseManifest, parsePhotoImportArguments } from './import-community-court-photos';

describe('community court photo manifest', () => {
  it('parses quoted commas, escaped quotes and line endings', () => {
    expect(parseCsv('a,b\r\n"uno, dos","dice ""hola"""\r\n')).toEqual([
      ['a', 'b'],
      ['uno, dos', 'dice "hola"'],
    ]);
  });

  it('maps the expected manifest columns', () => {
    const rows = parseManifest('\uFEFFregistro_id,nombre_cancha,archivo,tamano_bytes,foto_url_origen,ficha_fuente\nID-1,"Cancha, Club",foto-01.jpg,123,https://img.example/1.jpg,https://example.com/cancha\n');
    expect(rows).toEqual([{
      registro_id: 'ID-1',
      nombre_cancha: 'Cancha, Club',
      archivo: 'foto-01.jpg',
      tamano_bytes: '123',
      foto_url_origen: 'https://img.example/1.jpg',
      ficha_fuente: 'https://example.com/cancha',
    }]);
  });

  it('supports an idempotent full repair that skips isolated errors', () => {
    const options = parsePhotoImportArguments([
      '--manifest', './manifest.csv', '--photos-dir', './fotos', '--apply', '--continue-on-error',
    ]);

    expect(options).toMatchObject({ apply: true, continueOnError: true });
    expect(options.manifestPath).toMatch(/manifest\.csv$/);
    expect(options.photosDir).toMatch(/fotos$/);
  });
});
