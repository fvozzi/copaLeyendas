import { expect, it } from 'vitest';
import { preferredTournamentId, visibleTournaments } from './tournament-selection';
import type { Tournament } from '../types';

const tournament = (id: number, status: Tournament['status']): Tournament => ({
  id, name: `Torneo ${id}`, status, feePerPlayer: 0, startsAt: null, endsAt: null, playingDays: [], city: null,
});

it('prioritizes active, then draft, and hides completed editions by default', () => {
  const items = [tournament(1, 'COMPLETED'), tournament(2, 'DRAFT'), tournament(3, 'ACTIVE')];
  expect(preferredTournamentId(items)).toBe(3);
  expect(visibleTournaments(items, false).map((item) => item.id)).toEqual([3, 2]);
  expect(visibleTournaments(items, true).map((item) => item.id)).toEqual([3, 2, 1]);
  expect(preferredTournamentId([tournament(1, 'COMPLETED'), tournament(2, 'DRAFT')])).toBe(2);
  expect(preferredTournamentId([tournament(1, 'COMPLETED')])).toBe(1);
});
