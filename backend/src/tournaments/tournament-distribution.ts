import { inferredKnockoutStage, ZoneMethodology } from './tournament-methodology';

export interface DistributionRegistration {
  id: number;
  localityId: number;
  localityName: string;
  label: string;
  locked?: boolean;
}

export interface DistributionCategoryInput {
  id: number;
  name: string;
  registrations: DistributionRegistration[];
  plannedTeamCount?: number;
  capacities?: number[] | null;
  methodology?: ZoneMethodology;
  qualifiersPerZone?: number;
  crossVenueSemifinals?: boolean;
}

export interface DistributionVenueInput {
  id: number;
  name: string;
}

export interface DistributionExistingAssignment {
  zoneIndex: number;
  venueId: number;
  locked?: boolean;
}

export interface DistributionZonePlan {
  id?: number;
  name: string;
  capacity: number;
  venue?: DistributionVenueInput | null;
  venueAssignment?: 'AUTOMATIC' | 'MANUAL' | 'APPLIED';
  registrations: DistributionRegistration[];
}

export interface DistributionCategoryPlan {
  tournamentCategoryId: number;
  categoryName: string;
  registrationCount: number;
  plannedTeamCount: number;
  capacities: number[];
  layoutMode: 'AUTOMATIC' | 'MANUAL';
  methodology: ZoneMethodology;
  qualifiersPerZone: number;
  crossVenueSemifinals: boolean;
  nextStage: 'QUARTERFINAL' | 'SEMIFINAL' | 'FINAL' | null;
  venue: DistributionVenueInput | null;
  zones: DistributionZonePlan[];
  warnings: string[];
}

/**
 * Tournament rule: prefer zones of three, then zones of four, and only mix
 * both sizes when neither homogeneous option can contain the exact total.
 */
export function calculateZoneCapacities(total: number) {
  if (!Number.isInteger(total) || total < 0) throw new Error('La cantidad de parejas debe ser un entero positivo.');
  if (total === 0) return [];
  // The competition bracket supports up to four zones. Between 12 and 16
  // pairs we keep those four zones and only change their individual size.
  const zoneCount = Math.min(4, Math.floor(total / 3));
  if (zoneCount > 0 && total >= zoneCount * 3 && total <= zoneCount * 4) {
    const extras = total - zoneCount * 3;
    return Array.from({ length: zoneCount }, (_, index) => index < extras ? 4 : 3);
  }
  throw new Error(`No se pueden distribuir exactamente ${total} parejas en zonas de 3 o 4.`);
}

function zoneName(index: number) {
  return `Zona ${String.fromCharCode(65 + index)}`;
}

export function planTournamentDistribution(
  categories: DistributionCategoryInput[],
  venues: DistributionVenueInput[],
  venuePlans = new Map<string, number>(),
  existingAssignments = new Map<string, DistributionExistingAssignment>(),
) {
  const venueLoad = new Map(venues.map((venue) => [venue.id, 0]));
  const localityVenueHistory = new Map<number, Map<number, number>>();
  const plans: DistributionCategoryPlan[] = [];

  for (const category of categories) {
    const warnings: string[] = [];
    const methodology = category.methodology ?? ZoneMethodology.PROVINCE;
    const qualifiersPerZone = category.qualifiersPerZone ?? 2;
    const crossVenueSemifinals = category.crossVenueSemifinals ?? false;
    let capacities: number[] = [];
    try {
      capacities = category.capacities?.length
        ? validateConfiguredCapacities(category.capacities)
        : calculateZoneCapacities(Math.max(category.registrations.length, category.plannedTeamCount ?? 0));
    } catch (error) {
      warnings.push(error instanceof Error ? error.message : 'No se pudo calcular la cantidad de zonas.');
    }
    const availablePlaces = capacities.reduce((sum, capacity) => sum + capacity, 0);
    const plannedTeamCount = Math.max(category.registrations.length, category.plannedTeamCount ?? 0);
    if (category.registrations.length > availablePlaces && capacities.length) warnings.push(`Hay ${category.registrations.length} parejas y solo ${availablePlaces} lugares configurados. Agregá una zona o aumentá su capacidad.`);
    if (plannedTeamCount > availablePlaces && capacities.length) warnings.push(`Hay ${plannedTeamCount} parejas previstas y solo ${availablePlaces} lugares configurados.`);
    if (category.capacities?.length && category.registrations.length < availablePlaces) {
      const pending = availablePlaces - category.registrations.length;
      warnings.push(`${pending === 1 ? 'Queda' : 'Quedan'} ${pending} ${pending === 1 ? 'lugar disponible' : 'lugares disponibles'} para próximas parejas confirmadas.`);
    }
    const nextStage = inferredKnockoutStage(capacities.length, qualifiersPerZone);
    if (capacities.length && !nextStage) warnings.push(`${capacities.length * qualifiersPerZone} parejas clasificadas no forman un cuadro directo. Configurá zonas y clasificadas para obtener 2, 4 u 8 equipos en la etapa siguiente.`);
    if (!category.registrations.length) warnings.push('No hay parejas confirmadas en esta categoria.');
    if (!venues.length) warnings.push('No hay sedes activas disponibles.');

    const localityGroups = new Map<number, DistributionRegistration[]>();
    for (const registration of category.registrations) {
      localityGroups.set(registration.localityId, [...(localityGroups.get(registration.localityId) ?? []), registration]);
    }
    for (const group of localityGroups.values()) {
      if (capacities.length && group.length > capacities.length) {
        warnings.push(`${group[0].localityName} tiene ${group.length} parejas y solo hay ${capacities.length} zonas: no es posible separarlas.`);
      }
    }

    const zones: DistributionZonePlan[] = capacities.map((capacity, index) => {
      const plannedVenueId = venuePlans.get(`${category.id}:${index}`);
      const plannedVenue = venues.find((venue) => venue.id === plannedVenueId) ?? null;
      return { name: zoneName(index), capacity, venue: plannedVenue, venueAssignment: plannedVenue ? 'MANUAL' : undefined, registrations: [] };
    });
    if (zones.some((zone) => !zone.venue)) {
      warnings.push('Dirección debe asignar una sede a cada zona antes de distribuir las parejas y generar los partidos.');
      plans.push({ tournamentCategoryId: category.id, categoryName: category.name, registrationCount: category.registrations.length, plannedTeamCount, capacities, layoutMode: category.capacities?.length ? 'MANUAL' : 'AUTOMATIC', methodology, qualifiersPerZone, crossVenueSemifinals, nextStage, venue: null, zones, warnings });
      continue;
    }
    const preference = (registration: DistributionRegistration) => existingAssignments.get(`${category.id}:${registration.id}`);
    const lockedRegistrations = category.registrations.filter((registration) => preference(registration)?.locked);
    for (const registration of lockedRegistrations) {
      const assignment = preference(registration)!;
      const target = zones[assignment.zoneIndex];
      if (!target) {
        warnings.push(`${registration.label} estaba fijada en una zona que ya no existe.`);
        continue;
      }
      if (target.registrations.length >= target.capacity) {
        warnings.push(`${target.name} no tiene lugar para conservar a ${registration.label}.`);
        continue;
      }
      target.registrations.push({ ...registration, locked: true });
      venueLoad.set(target.venue!.id, (venueLoad.get(target.venue!.id) ?? 0) + 1);
      const history = localityVenueHistory.get(registration.localityId) ?? new Map<number, number>();
      history.set(target.venue!.id, (history.get(target.venue!.id) ?? 0) + 1);
      localityVenueHistory.set(registration.localityId, history);
    }
    const unlockedRegistrations = category.registrations.filter((registration) => !preference(registration)?.locked);
    localityGroups.clear();
    for (const registration of unlockedRegistrations) {
      localityGroups.set(registration.localityId, [...(localityGroups.get(registration.localityId) ?? []), registration]);
    }
    const remainingPreferences = new Map<number, number>();
    for (const registration of unlockedRegistrations) {
      const preferred = preference(registration);
      if (preferred && preferred.zoneIndex < zones.length) remainingPreferences.set(preferred.zoneIndex, (remainingPreferences.get(preferred.zoneIndex) ?? 0) + 1);
    }
    const preferredCount = (group: DistributionRegistration[]) => group.filter((registration) => preference(registration)).length;
    const orderedGroups = [...localityGroups.values()].sort((left, right) => right.length - left.length || preferredCount(right) - preferredCount(left) || left[0].localityName.localeCompare(right[0].localityName, 'es'));
    for (const group of orderedGroups) {
      const venue = [...venues].filter((candidate) => zones.filter((zone) => zone.venue?.id === candidate.id && zone.registrations.length < zone.capacity).length >= group.length)
        .sort((left, right) => {
          const preserved = (candidate: DistributionVenueInput) => group.filter((registration) => preference(registration)?.venueId === candidate.id).length;
          const history = (candidate: DistributionVenueInput) => group.reduce((sum, registration) => sum + (localityVenueHistory.get(registration.localityId)?.get(candidate.id) ?? 0), 0);
          const fixed = (candidate: DistributionVenueInput) => zones.filter((zone) => zone.venueAssignment === 'MANUAL' && zone.venue?.id === candidate.id && zone.registrations.length < zone.capacity).length;
          return preserved(right) - preserved(left) || history(right) - history(left) || fixed(right) - fixed(left) || (venueLoad.get(left.id) ?? 0) - (venueLoad.get(right.id) ?? 0) || left.name.localeCompare(right.name, 'es');
        })[0];
      if (!venue) {
        warnings.push(`${group[0].localityName} no puede ubicarse en una sola sede con la asignación actual de zonas.`);
        continue;
      }
      for (const registration of [...group].sort((left, right) => Number(Boolean(preference(right))) - Number(Boolean(preference(left))) || left.id - right.id)) {
        const preferred = preference(registration);
        if (preferred && preferred.zoneIndex < zones.length) remainingPreferences.set(preferred.zoneIndex, Math.max(0, (remainingPreferences.get(preferred.zoneIndex) ?? 0) - 1));
        const target = zones
          .map((zone, index) => ({ zone, index }))
          .filter(({ zone }) => zone.venue?.id === venue.id && zone.registrations.length < zone.capacity && !zone.registrations.some((item) => item.localityId === registration.localityId))
          .sort((left, right) => Number(right.index === preferred?.zoneIndex) - Number(left.index === preferred?.zoneIndex)
            || Math.max(0, right.zone.capacity - right.zone.registrations.length - (remainingPreferences.get(right.index) ?? 0)) - Math.max(0, left.zone.capacity - left.zone.registrations.length - (remainingPreferences.get(left.index) ?? 0))
            || (left.zone.registrations.length / left.zone.capacity) - (right.zone.registrations.length / right.zone.capacity)
            || (right.zone.capacity - right.zone.registrations.length) - (left.zone.capacity - left.zone.registrations.length)
            || left.index - right.index)[0];
        if (!target) {
          if (!warnings.some((warning) => warning.includes('no es posible separarlas'))) warnings.push('No fue posible completar las zonas respetando la separacion por localidad.');
          break;
        }
        target.zone.registrations.push(registration);
      }
      venueLoad.set(venue.id, (venueLoad.get(venue.id) ?? 0) + group.length);
      for (const registration of group) {
        const history = localityVenueHistory.get(registration.localityId) ?? new Map<number, number>();
        history.set(venue.id, (history.get(venue.id) ?? 0) + 1);
        localityVenueHistory.set(registration.localityId, history);
      }
    }
    const assignedVenueIds = new Set(zones.flatMap((zone) => zone.venue ? [zone.venue.id] : []));
    const venue = assignedVenueIds.size === 1 ? zones[0]?.venue ?? null : null;
    if (crossVenueSemifinals && !validCrossVenueSemifinalZones(zones, qualifiersPerZone)) {
      warnings.push('El cruce de semifinales entre sedes requiere cuatro zonas, dos clasificadas por zona y exactamente dos sedes con dos zonas cada una.');
    }
    plans.push({ tournamentCategoryId: category.id, categoryName: category.name, registrationCount: category.registrations.length, plannedTeamCount, capacities, layoutMode: category.capacities?.length ? 'MANUAL' : 'AUTOMATIC', methodology, qualifiersPerZone, crossVenueSemifinals, nextStage, venue, zones, warnings });
  }
  return plans;
}

export function validCrossVenueSemifinalZones(zones: Pick<DistributionZonePlan, 'venue'>[], qualifiersPerZone: number) {
  if (zones.length !== 4 || qualifiersPerZone !== 2 || zones.some((zone) => !zone.venue)) return false;
  const countByVenue = new Map<number, number>();
  for (const zone of zones) countByVenue.set(zone.venue!.id, (countByVenue.get(zone.venue!.id) ?? 0) + 1);
  return countByVenue.size === 2 && [...countByVenue.values()].every((count) => count === 2);
}

function validateConfiguredCapacities(capacities: number[]) {
  if (capacities.length < 1 || capacities.length > 4) throw new Error('Configurá entre una y cuatro zonas.');
  if (capacities.some((capacity) => capacity !== 3 && capacity !== 4)) throw new Error('Cada zona debe tener capacidad para 3 o 4 parejas.');
  return [...capacities];
}
