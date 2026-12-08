import { ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreateCommunityCourtDto, UpdateCommunityCourtDto } from './court-directory.dto';
import { FrontonBackType, FrontonWallOrientation } from './community-court.entity';

describe('community court multipart payload', () => {
  it('supports frontons with only one long side wall', () => {
    expect(Object.values(FrontonWallOrientation)).toEqual(expect.arrayContaining(['LEFT_ONLY', 'RIGHT_ONLY']));
    expect(Object.values(FrontonBackType)).toContain('NO_REBOUND');
  });

  it('preserves false FormData booleans through the application ValidationPipe', async () => {
    const payload = {
      name: 'Cancha Central', organizationType: 'ASSOCIATION', institutionName: 'Asociación Central', country: 'Argentina', province: 'Buenos Aires', locality: 'Azul',
      courtType: 'FRONTON', frontisFinish: 'HARD_STONE', courtColor: 'YELLOW', hasSchool: 'false', hasCourtKeeper: 'false', currentlyInUse: 'false',
      inaugurationDate: '1950-05-10',
      contactName: 'Secretaría del club', contactPhone: '+54 9 11 1234-5678', contactEmail: 'club@example.com', contactUrl: 'example.com', contactInstagram: '@clubcentral',
      frontonWallOrientation: 'LEFT_ONLY', frontonTambur: 'BOTH', frontonHasCacerola: 'false', frontonBackType: 'NO_REBOUND',
      latitude: '-36.77', longitude: '-59.85', locationConfirmed: 'false', active: 'false',
      playerGroups: JSON.stringify([{ gender: 'MIXED', minAge: null, maxAge: 17, playerCount: 20 }]),
    };
    const pipe = new ValidationPipe({
      transform: true,
      whitelist: true,
      transformOptions: { enableImplicitConversion: true },
    });
    const dto = await pipe.transform(payload, { type: 'body', metatype: UpdateCommunityCourtDto });

    expect(dto.hasSchool).toBe(false);
    expect(dto.hasCourtKeeper).toBe(false);
    expect(dto.currentlyInUse).toBe(false);
    expect(dto.frontonHasCacerola).toBe(false);
    expect(dto.locationConfirmed).toBe(false);
    expect(dto.active).toBe(false);
    expect(dto.playerGroups).toEqual([{ gender: 'MIXED', minAge: null, maxAge: 17, playerCount: 20 }]);
  });

  it('truncates a long history and ignores invalid optional data instead of rejecting the court', async () => {
    const dto = plainToInstance(CreateCommunityCourtDto, {
      name: 'Cancha Central', organizationType: 'CLUB', institutionName: 'Club Central', country: 'Argentina', province: 'Buenos Aires', locality: 'Azul',
      courtType: 'TRINQUET', trinquetShareMaterial: 'WOOD', frontisFinish: 'TRADITIONAL', courtColor: 'WHITE', hasSchool: 'false', hasCourtKeeper: 'false', currentlyInUse: 'true',
      history: 'a'.repeat(25_000), inaugurationDate: 'fecha incorrecta', contactEmail: 'correo incorrecto', lengthMeters: '999', widthMeters: 'texto',
      latitude: '-36.77', longitude: '-59.85', playerGroups: '[]',
    }, { enableImplicitConversion: true });

    expect(await validate(dto)).toEqual([]);
    expect(dto.history).toHaveLength(20_000);
    expect(dto.inaugurationDate).toBeUndefined();
    expect(dto.contactEmail).toBeUndefined();
    expect(dto.lengthMeters).toBeUndefined();
    expect(dto.widthMeters).toBeUndefined();
    expect(dto.playerGroups).toEqual([]);
  });
});
