import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreateCommunityCourtDto } from './court-directory.dto';

describe('community court multipart payload', () => {
  it('transforms JSON player groups and string booleans from FormData', async () => {
    const dto = plainToInstance(CreateCommunityCourtDto, {
      name: 'Cancha Central', organizationType: 'ASSOCIATION', institutionName: 'Asociación Central', country: 'Argentina', province: 'Buenos Aires', locality: 'Azul',
      courtType: 'FRONTON', frontisFinish: 'HARD_STONE', courtColor: 'YELLOW', hasSchool: 'false', hasCourtKeeper: 'true', currentlyInUse: 'true',
      inaugurationDate: '1950-05-10',
      contactName: 'Secretaría del club', contactPhone: '+54 9 11 1234-5678', contactEmail: 'club@example.com', contactUrl: 'example.com', contactInstagram: '@clubcentral',
      frontonWallOrientation: 'LEFT_LONG', frontonTambur: 'BOTH', frontonHasCacerola: 'false', frontonBackType: 'FREE_LIFT',
      latitude: '-36.77', longitude: '-59.85',
      playerGroups: JSON.stringify([{ gender: 'MIXED', minAge: null, maxAge: 17, playerCount: 20 }]),
    }, { enableImplicitConversion: true });

    expect(await validate(dto)).toEqual([]);
    expect(dto.hasSchool).toBe(false);
    expect(dto.hasCourtKeeper).toBe(true);
    expect(dto.currentlyInUse).toBe(true);
    expect(dto.frontonHasCacerola).toBe(false);
    expect(dto.playerGroups).toEqual([{ gender: 'MIXED', minAge: null, maxAge: 17, playerCount: 20 }]);
  });
});
