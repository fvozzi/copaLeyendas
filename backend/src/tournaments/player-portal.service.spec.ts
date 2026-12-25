import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlayerPortalService, normalizeDocument } from './player-portal.service';
import { MatchStatus, TournamentStatus } from './tournament.enums';

vi.mock('../registrations/pair-registration.entity', () => ({ PairRegistration: class PairRegistration {} }));
vi.mock('../players/player.entity', () => ({ Player: class Player {} }));
vi.mock('../players/tournament-player-assignment.entity', () => ({ TournamentPlayerAssignment: class TournamentPlayerAssignment {} }));
vi.mock('./tournament.entity', () => ({ Tournament: class Tournament {} }));
vi.mock('./tournament-category.entity', () => ({ TournamentCategory: class TournamentCategory {} }));
vi.mock('./tournament-schedule-slot.entity', () => ({ TournamentScheduleSlot: class TournamentScheduleSlot {} }));
vi.mock('./player-push-subscription.entity', () => ({ PlayerPushSubscription: class PlayerPushSubscription {} }));
vi.mock('./zone-entry.entity', () => ({ ZoneEntry: class ZoneEntry {} }));

afterEach(() => vi.useRealTimers());

describe('PlayerPortalService', () => {
  it('normalizes Argentine and foreign document formats without assuming a numeric DNI', () => {
    expect(normalizeDocument(' 32.123.456 ')).toBe('32123456');
    expect(normalizeDocument('ar-12 345/x')).toBe('AR12345X');
  });

  it('finds a confirmed player and projects the next match from the pending court queue', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-02-26T14:00:00Z'));
    const venue = { id: 4, name: 'Club Centro', address: 'Mitre 10', city: 'Buenos Aires', provinceName: 'CABA', matchDurationMinutes: 40 };
    const court = { id: 8, name: 'Cancha 1', venueId: 4, venue };
    const ownRegistration = {
      id: 20, categoryId: 2, status: 'CONFIRMED', representingText: 'Córdoba',
      playerOneName: 'Ana Pérez', playerOneDni: 'AR-12.345/X', playerTwoName: 'Bea Díaz', playerTwoDni: '30111222',
      playerThreeName: null, playerThreeDni: null, substituteName: null, substituteDni: null,
      locality: { id: 6, name: 'Córdoba', provinceName: 'Córdoba' }, category: { id: 2, name: 'Damas A' },
    };
    const rival = {
      id: 30, representingText: 'Rosario', playerOneName: 'Rival Uno', playerOneDni: '1', playerTwoName: 'Rival Dos', playerTwoDni: '2',
      playerThreeName: null, substituteName: null, locality: { id: 7, name: 'Rosario' },
    };
    const earlier = {
      id: 1, tournamentId: 1, sequence: 1, courtId: 8, court, scheduledAt: new Date('2027-02-26T13:00:00Z'),
      match: { id: 10, status: MatchStatus.IN_PROGRESS, homeRegistrationId: 50, awayRegistrationId: 60 },
      tournamentCategory: { category: { name: 'Damas A', matchDurationMinutes: 55 } }, stage: 'ZONE', zoneName: 'Zona A',
    };
    const own = {
      id: 2, tournamentId: 1, sequence: 2, courtId: 8, court, scheduledAt: new Date('2027-02-26T13:40:00Z'),
      match: { id: 11, status: MatchStatus.READY, zoneId: 5, zone: { id: 5, name: 'Zona A' }, homeRegistrationId: 20, awayRegistrationId: 30, homeRegistration: ownRegistration, awayRegistration: rival, homeScore: null, awayScore: null, startedAt: null },
      tournamentCategory: { category: { name: 'Damas A' }, qualifiersPerZone: 2 }, stage: 'ZONE', zoneName: 'Zona A',
    };
    const tournament = { id: 1, name: 'Copa 2027', status: TournamentStatus.DRAFT, startsAt: '2027-02-26', endsAt: '2027-02-28', city: 'Buenos Aires' };
    const tournamentRepository = { findOne: vi.fn(async () => null), findOneBy: vi.fn(async () => tournament) };
    const service = new PlayerPortalService(
      tournamentRepository as never,
      { find: vi.fn(async () => [{ categoryId: 2, category: { id: 2, name: 'Damas A' } }]) } as never,
      { find: vi.fn(async () => [ownRegistration]) } as never,
      { findOne: vi.fn(async () => null) } as never,
      { find: vi.fn(async () => []) } as never,
      { find: vi.fn(async () => [{ id: 1, zoneId: 5, registrationId: 20, registration: ownRegistration }, { id: 2, zoneId: 5, registrationId: 30, registration: rival }]) } as never,
      { find: vi.fn(async () => [earlier, own]) } as never,
      { find: vi.fn(async () => []) } as never,
      { get: vi.fn(() => undefined) } as never,
    );

    const dashboard = await service.lookup(' ar 12.345/x ', 1);

    expect(tournamentRepository.findOneBy).toHaveBeenCalledWith({ id: 1 });
    expect(tournamentRepository.findOne).not.toHaveBeenCalled();
    expect(dashboard.player).toMatchObject({ fullName: 'Ana Pérez', documentNumber: '••••345X' });
    expect(dashboard.nextMatch).toMatchObject({ id: 11, matchesAhead: 1, estimatedAt: '2027-02-26T14:55:00.000Z' });
    expect(dashboard.nextMatch?.opponent).toMatchObject({ name: 'Rosario' });
    expect(dashboard.zones).toMatchObject([{
      id: 5,
      name: 'Zona A',
      qualifiersPerZone: 2,
      standings: [{ own: true }, { own: false }],
      matches: [{ id: 11 }],
    }]);
  });

  it('uses the edition roster when an old registration snapshot has a different document', async () => {
    const tournament = { id: 1, name: 'Copa 2027', status: TournamentStatus.DRAFT, startsAt: '2027-02-26', endsAt: '2027-02-28', city: 'Buenos Aires' };
    const ownRegistration = {
      id: 20, categoryId: 2, localityId: 6, status: 'CONFIRMED', representingText: 'Urquiza',
      playerOneName: 'Vic Arque', playerOneDni: '111', playerTwoName: 'Facundo Vozzi', playerTwoDni: 'DNI-HISTORICO',
      playerThreeName: null, playerThreeDni: null, substituteName: null, substituteDni: null,
      locality: { id: 6, name: 'Urquiza', provinceName: 'CABA' }, category: { id: 2, name: 'Segunda' },
    };
    const rival = { id: 30, locality: { id: 7, name: 'De La Garma' }, representingText: 'De La Garma', playerOneName: 'Rival Uno', playerTwoName: 'Rival Dos', playerThreeName: null, substituteName: null };
    const ownSlot = {
      id: 2, tournamentId: 1, sequence: 6, courtId: 8, court: { id: 8, name: 'Cancha 1', venue: { id: 4, name: 'Ciudad de Buenos Aires', matchDurationMinutes: 40 } }, scheduledAt: new Date('2027-02-26T13:40:00Z'),
      match: { id: 11, status: MatchStatus.READY, homeRegistrationId: 30, awayRegistrationId: 20, homeRegistration: rival, awayRegistration: ownRegistration, homeScore: null, awayScore: null, startedAt: null },
      tournamentCategory: { category: { name: 'Segunda' } }, stage: 'ZONE', zoneName: 'Zona A',
    };
    const service = new PlayerPortalService(
      { findOne: vi.fn(async () => null), findOneBy: vi.fn(async () => tournament) } as never,
      { find: vi.fn(async () => [{ categoryId: 2, category: { id: 2, name: 'Segunda' } }]) } as never,
      { find: vi.fn(async () => [ownRegistration]) } as never,
      { findOne: vi.fn(async () => ({ id: 99, dni: '27634975', fullName: 'Facundo Vozzi' })) } as never,
      { find: vi.fn(async () => [{ tournamentId: 1, playerId: 99, localityId: 6, categoryId: 2 }]) } as never,
      { find: vi.fn(async () => []) } as never,
      { find: vi.fn(async () => [ownSlot]) } as never,
      { find: vi.fn(async () => []) } as never,
      { get: vi.fn(() => undefined) } as never,
    );

    const dashboard = await service.lookup('27.634.975', 1);

    expect(dashboard.player).toMatchObject({ fullName: 'Facundo Vozzi' });
    expect(dashboard.teams).toEqual([expect.objectContaining({ id: 20, name: 'Urquiza' })]);
    expect(dashboard.nextMatch).toMatchObject({ id: 11, sequence: 6, opponent: expect.objectContaining({ name: 'De La Garma' }) });
  });
});
