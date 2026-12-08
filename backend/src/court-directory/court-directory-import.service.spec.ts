import { describe, expect, it, vi } from 'vitest';
import { CommunityCourtOrganizationType } from './community-court.entity';
import { CourtDirectoryImportService, parseCommunityCourtImportCsv, previewCandidate } from './court-directory-import.service';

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
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ institutionName: 'Club Nuevo, Norte', active: false, locationConfirmed: false, latitude: -36.7769 }));
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ institutionName: 'Club Coordenado', active: true, locationConfirmed: true }));
    expect(create).not.toHaveBeenCalledWith(expect.objectContaining({ institutionName: 'Club Deportivo Alberti' }));
  });
});
