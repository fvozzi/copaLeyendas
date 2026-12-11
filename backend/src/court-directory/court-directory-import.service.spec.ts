import { describe, expect, it, vi } from 'vitest';
import { CommunityCourtOrganizationType } from './community-court.entity';
import { CourtDirectoryImportService, parseCommunityCourtImportCsv, previewCandidate, previewCandidates } from './court-directory-import.service';

const csv = [
  'registro_id,nombre_institucion,nombre_cancha,pais,provincia,localidad,direccion,latitud,longitud,tipo_institucion,tipo_cancha,fuente_principal',
  'AR-0001,Club Deportivo Alberti,,Argentina,Buenos Aires,Alberti,,,,CLUB,,Federación Bonaerense',
  'AR-0002,"Club Nuevo, Norte",,Argentina,Buenos Aires,Azul,,,,CLUB,,Federación Bonaerense',
  'AR-0003,Club Coordenado,,Argentina,Buenos Aires,Tandil,Mitre 100,-37.321,-59.133,CLUB,TRINQUET,Federación Metropolitana',
].join('\r\n');

const file = { originalname: 'base.csv', buffer: Buffer.from(csv) } as Express.Multer.File;
const existingCourt = {
  id: 10, name: 'Trinquete Alberto L. Butti', institutionName: 'Club Deportivo Alberti', organizationType: CommunityCourtOrganizationType.CLUB,
  country: 'Argentina', province: 'Buenos Aires', locality: 'Alberti', address: 'Dorrego', latitude: -35.03, longitude: -60.28,
  active: true, photos: [{ id: 1 }],
};

describe('community court bulk import', () => {
  it('parses quoted CSV fields and blocks a new record without coordinates', () => {
    const candidates = parseCommunityCourtImportCsv(csv);
    expect(candidates).toHaveLength(3);
    expect(candidates[1].institutionName).toBe('Club Nuevo, Norte');
    expect(previewCandidate(candidates[0], [existingCourt] as never[])).toMatchObject({ action: 'EXISTING', existing: { id: 10 } });
    expect(previewCandidate(candidates[1], [existingCourt] as never[])).toMatchObject({ action: 'LOCATION_REQUIRED' });
    expect(previewCandidate(candidates[2], [existingCourt] as never[])).toMatchObject({ action: 'READY' });
  });

  it('finds a duplicate through the indexed comparison among thousands of unrelated courts', () => {
    const candidate = parseCommunityCourtImportCsv(csv)[0];
    const unrelated = Array.from({ length: 3_000 }, (_, index) => ({
      ...existingCourt,
      id: index + 100,
      name: `Cancha ${index}`,
      institutionName: `Institución ${index}`,
      province: `Provincia ${index}`,
      locality: `Localidad ${index}`,
      latitude: -20 + index / 10_000,
      longitude: -70 + index / 10_000,
      photos: [],
    }));

    expect(previewCandidates([candidate], [...unrelated, existingCourt] as never[])[0]).toMatchObject({ action: 'EXISTING', existing: { id: 10 } });
  });

  it('rechecks duplicates and imports only selected ready rows as hidden', async () => {
    const create = vi.fn((value) => value);
    const save = vi.fn(async (values: Array<Record<string, unknown>>) => values.map((value, index) => ({ ...value, id: 100 + index })));
    const repository = { find: vi.fn(async () => [existingCourt]), create, save };
    const service = new CourtDirectoryImportService(repository as never);

    const result = await service.confirm(file, JSON.stringify(['AR-0001', 'AR-0002', 'AR-0003']), JSON.stringify({
      'AR-0002': { latitude: -36.7769, longitude: -59.8585, locationConfirmed: false },
    }));

    expect(result).toMatchObject({ created: 2, published: 1, hidden: 1, skipped: 1, createdIds: [100, 101] });
    expect(save).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledWith(expect.any(Array), { chunk: 250 });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ institutionName: 'Club Nuevo, Norte', active: false, locationConfirmed: false, latitude: -36.7769 }));
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ institutionName: 'Club Coordenado', active: true, locationConfirmed: true }));
    expect(create).not.toHaveBeenCalledWith(expect.objectContaining({ institutionName: 'Club Deportivo Alberti' }));
  });

  it('imports a medium-confidence match when it is explicitly marked for review', async () => {
    const reviewCsv = [
      'registro_id,nombre_institucion,nombre_cancha,pais,provincia,localidad,direccion,latitud,longitud,requiere_revision,actualmente_en_uso',
      'AR-REVIEW-1,Cancha Alternativa,,Argentina,Buenos Aires,Alberti,Sin número,-35.0273,-60.28,true,true',
    ].join('\r\n');
    const reviewFile = { originalname: 'review.csv', buffer: Buffer.from(reviewCsv) } as Express.Multer.File;
    const create = vi.fn((value) => value);
    const save = vi.fn(async (values: Array<Record<string, unknown>>) => values.map((value, index) => ({ ...value, id: 200 + index })));
    const repository = { find: vi.fn(async () => [existingCourt]), create, save };
    const service = new CourtDirectoryImportService(repository as never);

    const candidate = parseCommunityCourtImportCsv(reviewCsv)[0];
    expect(candidate).toMatchObject({ requestedReview: true, currentlyInUse: true });
    expect(previewCandidate(candidate, [existingCourt] as never[])).toMatchObject({ action: 'REVIEW' });

    const result = await service.confirm(reviewFile, JSON.stringify([]), undefined, JSON.stringify(['AR-REVIEW-1']));

    expect(result).toMatchObject({ created: 1, published: 1, hidden: 0, needsReview: 1, skipped: 0 });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ institutionName: 'Cancha Alternativa', active: true, needsReview: true, currentlyInUse: true }));
  });

  it('saves a maximum-size import in database-safe chunks', async () => {
    const rows = Array.from({ length: 2_000 }, (_, index) => [
      `WORLD-${index + 1}`, `Cancha ${index + 1}`, '', 'Francia', 'Sin informar', `Localidad ${index + 1}`, '',
      40 + index / 100_000, 1 + index / 100_000, 'OTHER', index % 10 === 0 ? 'TRINQUET' : 'FRONTON', 'Frontons.net',
    ].join(','));
    const largeCsv = [csv.split('\r\n')[0], ...rows].join('\r\n');
    const largeFile = { originalname: 'global.csv', buffer: Buffer.from(largeCsv) } as Express.Multer.File;
    const save = vi.fn(async (values: Array<Record<string, unknown>>) => values.map((value, index) => ({ ...value, id: index + 1 })));
    const repository = { find: vi.fn(async () => []), create: vi.fn((value) => value), save };
    const service = new CourtDirectoryImportService(repository as never);

    const result = await service.confirm(largeFile, JSON.stringify(rows.map((_, index) => `WORLD-${index + 1}`)));

    expect(result).toMatchObject({ created: 2_000, published: 2_000, hidden: 0, skipped: 0 });
    expect(save).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ institutionName: 'Cancha 1' })]), { chunk: 250 });
  });
});
