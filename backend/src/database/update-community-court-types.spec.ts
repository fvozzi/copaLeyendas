import { describe, expect, it } from 'vitest';
import { parseCommunityCourtImportCsv } from '../court-directory/court-directory-import.service';
import { CommunityCourt, CommunityCourtType } from '../court-directory/community-court.entity';
import { buildTypeUpdatePlan } from './update-community-court-types';

describe('buildTypeUpdatePlan', () => {
  it('updates only high-confidence existing matches and reports the rest', () => {
    const csv = [
      'registro_id,nombre_institucion,pais,provincia,localidad,tipo_cancha',
      'CBA-1,Club Central,Argentina,Córdoba,Córdoba,TRINQUET',
      'FMP-1,Club Norte,Argentina,Buenos Aires,Avellaneda,TRINQUET',
      'NO-1,Club Inexistente,Argentina,Buenos Aires,Tandil,TRINQUET',
    ].join('\n');
    const courts = [
      { id: 1, name: 'Cancha Central', institutionName: 'Club Central', country: 'Argentina', province: 'Cordoba', locality: 'Cordoba', address: null, latitude: -31.4, longitude: -64.2, courtType: null, photos: [] },
      { id: 2, name: 'Club Norte', institutionName: 'Club Norte', country: 'Argentina', province: 'Buenos Aires', locality: 'Avellaneda', address: null, latitude: -34.6, longitude: -58.4, courtType: CommunityCourtType.TRINQUET, photos: [] },
    ] as unknown as CommunityCourt[];

    const plan = buildTypeUpdatePlan(parseCommunityCourtImportCsv(csv), courts);

    expect(plan.updates.map((item) => item.court.id)).toEqual([1]);
    expect(plan.alreadyCorrect).toHaveLength(1);
    expect(plan.unmatched.map((item) => item.candidate.recordId)).toEqual(['NO-1']);
    expect(plan.conflicts).toEqual([]);
  });
});
