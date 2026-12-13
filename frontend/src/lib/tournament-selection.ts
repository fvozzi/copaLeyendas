import type { Tournament } from '../types';

const statusOrder: Record<Tournament['status'], number> = { ACTIVE: 0, DRAFT: 1, COMPLETED: 2 };

export function orderedTournaments(items: Tournament[]) {
  return [...items].sort((left, right) => statusOrder[left.status] - statusOrder[right.status]
    || (right.startsAt ?? '').localeCompare(left.startsAt ?? '')
    || right.id - left.id);
}

export function preferredTournamentId(items: Tournament[]) {
  return orderedTournaments(items)[0]?.id ?? 0;
}

export function visibleTournaments(items: Tournament[], showCompleted: boolean) {
  const ordered = orderedTournaments(items);
  const current = ordered.filter((item) => item.status !== 'COMPLETED');
  return showCompleted || !current.length ? ordered : current;
}

export function tournamentOptionLabel(item: Tournament) {
  const status = item.status === 'ACTIVE' ? 'Activo' : item.status === 'DRAFT' ? 'Borrador' : 'Finalizado';
  return `${item.name} · ${status}`;
}
