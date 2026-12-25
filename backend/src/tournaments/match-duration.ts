import type { TournamentScheduleSlot } from './tournament-schedule-slot.entity';

export function matchMinutes(slot: TournamentScheduleSlot) {
  return slot.tournamentCategory?.category?.matchDurationMinutes ?? slot.court?.venue?.matchDurationMinutes ?? 40;
}
