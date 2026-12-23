import { describe, expect, it, vi } from 'vitest';
import { DashboardService } from './dashboard.service';
import { distributeShirts } from './shirt-distribution';
vi.mock('../posts/content-post.entity', () => ({ ContentPost: class ContentPost {} }));
vi.mock('../registrations/pair-registration.entity', () => ({ PairRegistration: class PairRegistration {} }));
vi.mock('../registrations/registration-access-grant.entity', () => ({ RegistrationAccessGrant: class RegistrationAccessGrant {} }));
vi.mock('../tournaments/tournament.entity', () => ({ Tournament: class Tournament {} }));
vi.mock('../tournaments/tournament-category.entity', () => ({ TournamentCategory: class TournamentCategory {} }));
vi.mock('../tournaments/zone.entity', () => ({ Zone: class Zone {} }));
vi.mock('../tournaments/zone-entry.entity', () => ({ ZoneEntry: class ZoneEntry {} }));
vi.mock('../categories/category.entity', () => ({ Category: class Category {} }));

const shirtAssignments = () => ({
  getShirtDistribution: vi.fn(async (registrations, zoneEntries) => distributeShirts(registrations, zoneEntries)),
});

describe('shirt summary', () => {
  it('returns zero tournament indicators when there is no active tournament', async () => {
    const empty = { find: vi.fn(async () => []) };
    const service = new DashboardService(empty as never, empty as never, empty as never,
      { findOne: vi.fn(async () => null) } as never, empty as never, empty as never, empty as never, shirtAssignments() as never);
    const summary = await service.getSummary();
    expect(summary.activeTournament).toBeNull();
    expect(summary.players).toEqual({ total: 0, withCuil: 0 });
    expect(summary.registrations.total).toBe(0);
    expect(summary.accessGrants.total).toBe(0);
  });
  it('counts CUIL progress only for Argentine players registered in the active tournament', async () => {
    const registration = {
      playerOneDni: '12.345.678', playerOneCuil: '20-12345678-9', playerOneCountry: 'Argentina',
      playerTwoDni: '23.456.789', playerTwoCuil: null, playerTwoCountry: 'Argentina',
      playerThreeDni: 'UY-123', playerThreeCuil: null, playerThreeCountry: 'Uruguay',
    };
    const empty = { find: vi.fn(async () => []) };
    const service = new DashboardService(empty as never, { find: vi.fn(async () => [registration]) } as never, empty as never,
      { findOne: vi.fn(async () => ({ id: 7, name: 'Copa 2027' })) } as never, empty as never, empty as never, empty as never, shirtAssignments() as never);
    expect((await service.getSummary()).players).toEqual({ total: 2, withCuil: 1 });
  });
  it('ignores a saved default size when the third player is absent, but counts actual third players', async () => {
    const registration = { locality: { name: 'Equipo' }, playerOneName: 'One', playerTwoName: 'Two', playerThreeName: ' ', playerOneShirtSize: 'M', playerTwoShirtSize: 'M', playerThreeShirtSize: 'M' };
    const empty = { find: vi.fn(async () => []) };
    const service = new DashboardService(empty as never, { find: vi.fn(async () => [registration]) } as never, empty as never, { findOne: vi.fn(async () => ({ id: 1, name: 'Copa' })) } as never, empty as never, empty as never, empty as never, shirtAssignments() as never);
    expect((await service.getSummary()).registrations.shirtSizes).toEqual({ M: 2 });
    registration.playerThreeName = 'Three';
    expect((await service.getSummary()).registrations.shirtSizes).toEqual({ M: 3 });
  });
  it('passes active tournament zone assignments into the shirt distribution', async () => {
    const registration = { id: 12, categoryId: 3, category: { name: 'Goma A' }, locality: { name: 'Equipo' },
      playerOneName: 'Ana', playerOneShirtSize: 'M', playerTwoName: 'Bea', playerTwoShirtSize: 'L' };
    const zone = { id: 5, name: 'Zona B', venue: { name: 'Club' }, tournamentCategory: { categoryId: 3, category: { name: 'Goma A' } } };
    const empty = { find: vi.fn(async () => []) };
    const entries = { find: vi.fn(async () => [{ registrationId: 12, zoneId: 5 }]) };
    const assignments = shirtAssignments();
    const service = new DashboardService(empty as never, { find: vi.fn(async () => [registration]) } as never,
      empty as never, { findOne: vi.fn(async () => ({ id: 1, name: 'Copa' })) } as never,
      empty as never, { find: vi.fn(async () => [zone]) } as never, entries as never, assignments as never);
    const summary = await service.getSummary();
    expect(entries.find).toHaveBeenCalledWith({ where: [{ zoneId: 5 }] });
    expect(assignments.getShirtDistribution).toHaveBeenCalledWith([registration], [{ registrationId: 12, zoneId: 5, zoneName: 'Zona B', categoryId: 3, seed: undefined }]);
    expect(summary.registrations.shirtDistribution.models.flatMap(model => model.players).map(player => player.zone)).toEqual(['Zona B', 'Zona B']);
  });
});

describe('category capacity summary', () => {
  it('counts reopened tokens as used without double counting active or revoked tokens', async () => {
    const grants = [
      { status: 'ACTIVE', consumedAt: null },
      { status: 'ACTIVE', consumedAt: new Date() },
      { status: 'USED', consumedAt: new Date() },
      { status: 'REVOKED', consumedAt: new Date() },
    ];
    const empty = { find: vi.fn(async () => []) };
    const service = new DashboardService(empty as never, empty as never,
      { find: vi.fn(async () => grants) } as never, { findOne: vi.fn(async () => ({ id: 1, name: 'Copa' })) } as never,
      empty as never, empty as never, empty as never, shirtAssignments() as never);
    expect((await service.getSummary()).accessGrants.byStatus).toEqual({ ACTIVE: 1, USED: 2, REVOKED: 1 });
  });
  it('counts all generated grants separately from director-confirmed registrations and includes empty categories', async () => {
    const a = { id: 1, name: 'Damas A' };
    const b = { id: 2, name: 'Damas B' };
    const registrations = ['RECEIVED', 'UNDER_REVIEW', 'CONFIRMED', 'WAITLIST', 'REJECTED'].map((status) => ({ categoryId: 1, category: a, status }));
    const grants = ['ACTIVE', 'USED', 'REVOKED'].map((status) => ({ categoryId: 1, category: a, status }));
    const empty = { find: vi.fn(async () => []) };
    const registrationsRepository = { find: vi.fn(async () => registrations) };
    const accessGrantsRepository = { find: vi.fn(async () => grants) };
    const service = new DashboardService(empty as never, registrationsRepository as never,
      accessGrantsRepository as never, { findOne: vi.fn(async () => ({ id: 9, name: 'Copa activa' })) } as never,
      { find: vi.fn(async () => [{ category: a }, { category: b }]) } as never, empty as never, empty as never, shirtAssignments() as never);
    const summary = await service.getSummary();
    expect(registrationsRepository.find).toHaveBeenCalledWith(expect.objectContaining({ where: { accessGrant: { tournamentId: 9 } } }));
    expect(accessGrantsRepository.find).toHaveBeenCalledWith(expect.objectContaining({ where: { tournamentId: 9 } }));
    expect(summary.accessGrants.byCategory).toEqual({ 'Damas A': 3, 'Damas B': 0 });
    expect(summary.registrations.byCategory).toEqual({ 'Damas A': 5, 'Damas B': 0 });
    expect(summary.registrations.confirmedByCategory).toEqual({ 'Damas A': 1, 'Damas B': 0 });
    expect(summary.registrations.byCategoryAndStatus).toEqual({
      'Damas A': { RECEIVED: 1, UNDER_REVIEW: 1, CONFIRMED: 1, WAITLIST: 1, REJECTED: 1 },
      'Damas B': { RECEIVED: 0, UNDER_REVIEW: 0, CONFIRMED: 0, WAITLIST: 0, REJECTED: 0 },
    });
  });
});
