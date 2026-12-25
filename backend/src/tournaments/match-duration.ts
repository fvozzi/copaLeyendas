import type { TournamentScheduleSlot } from './tournament-schedule-slot.entity';

export function matchMinutes(slot: TournamentScheduleSlot, venue = slot.court?.venue) {
  return slot.tournamentCategory?.category?.matchDurationMinutes ?? venue?.matchDurationMinutes ?? 40;
}
