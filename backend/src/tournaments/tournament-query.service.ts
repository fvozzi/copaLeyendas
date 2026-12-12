import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tournament } from './tournament.entity';
import { TournamentCategory } from './tournament-category.entity';
import { Zone } from './zone.entity';
import { PairRegistration } from '../registrations/pair-registration.entity';
import { ZoneEntry } from './zone-entry.entity';
import { RegistrationStatus } from '../registrations/registration.enums';
import { TournamentMatch } from './tournament-match.entity';
import { TournamentStatus } from './tournament.enums';
import { Court } from '../courts/court.entity';
import { programRelations } from './program-view';
import { TournamentScheduleSlot } from './tournament-schedule-slot.entity';
import { publicCourt, publicPair, publicProgramView, publicVenue } from './public-program-view';
import { standings } from './zone-standings';
import { Locality } from '../localities/locality.entity';
import { Player } from '../players/player.entity';
import { TournamentPlayerAssignment } from '../players/tournament-player-assignment.entity';
import { readMatchResultPhoto, removeMatchResultPhoto, storeMatchPhotoBuffer } from './match-result-photo-storage';
import { renderMatchLogoWatermark } from './match-result-card';

@Injectable()
export class TournamentQueryService {
  constructor(@InjectRepository(Tournament) private readonly tournaments: Repository<Tournament>, @InjectRepository(TournamentCategory) private readonly categories: Repository<TournamentCategory>, @InjectRepository(Zone) private readonly zones: Repository<Zone>, @InjectRepository(ZoneEntry) private readonly entries: Repository<ZoneEntry>, @InjectRepository(PairRegistration) private readonly registrations: Repository<PairRegistration>, @InjectRepository(TournamentMatch) private readonly matches: Repository<TournamentMatch>, @InjectRepository(Court) private readonly courts: Repository<Court>, @InjectRepository(Locality) private readonly localities: Repository<Locality>, @InjectRepository(Player) private readonly players: Repository<Player>, @InjectRepository(TournamentPlayerAssignment) private readonly playerAssignments: Repository<TournamentPlayerAssignment>) {}
  async detail(id: number) {
    const tournament = await this.tournaments.findOneBy({ id });
    if (!tournament) throw new NotFoundException('Torneo no encontrado');
    const [categories, zones] = await Promise.all([
      this.categories.find({ where: { tournamentId: id }, relations: { category: true } }),
      this.zones.find({ where: { tournamentCategory: { tournamentId: id } }, relations: { venue: true, tournamentCategory: { category: true } } }),
    ]);
    const entries = zones.length
      ? await this.entries.find({ where: zones.map((zone) => ({ zoneId: zone.id })), relations: { registration: { locality: true } }, order: { seed: 'ASC', id: 'ASC' } })
      : [];
    return {
      ...tournament,
      categories,
      zones: zones.map((zone) => ({ ...zone, entries: entries.filter((entry) => entry.zoneId === zone.id) })),
    };
  }
  async zone(id: number) { const zone = await this.zones.findOne({ where: { id }, relations: { venue: true, tournamentCategory: { category: true } } }); if (!zone) throw new NotFoundException('Zona no encontrada'); return { ...zone, entries: await this.entries.find({ where: { zoneId: id }, relations: { registration: { locality: true } }, order: { seed: 'ASC', id: 'ASC' } }) }; }
  async availableRegistrations(tournamentCategoryId: number) { const category = await this.categories.findOne({ where: { id: tournamentCategoryId } }); if (!category) throw new NotFoundException('Categoria de torneo no encontrada'); const assigned = await this.entries.createQueryBuilder('entry').innerJoin('entry.zone', 'zone').where('zone.tournamentCategoryId = :id', { id: tournamentCategoryId }).select('entry.registrationId', 'id').getRawMany<{ id: number }>(); return this.registrations.createQueryBuilder('registration').leftJoinAndSelect('registration.category', 'category').leftJoinAndSelect('registration.locality', 'locality').innerJoin('registration.accessGrant', 'accessGrant').where('registration.categoryId = :categoryId', { categoryId: category.categoryId }).andWhere('accessGrant.tournamentId = :tournamentId', { tournamentId: category.tournamentId }).andWhere('registration.status = :status', { status: RegistrationStatus.CONFIRMED }).andWhere(assigned.length ? 'registration.id NOT IN (:...ids)' : '1=1', { ids: assigned.map((item) => item.id) }).orderBy('locality.name', 'ASC').getMany(); }
  async registrationPlacements(tournamentCategoryId: number) {
    const category = await this.categories.findOne({ where: { id: tournamentCategoryId } });
    if (!category) throw new NotFoundException('Categoria de torneo no encontrada');
    const [registrations, entries, localities] = await Promise.all([
      this.registrations.createQueryBuilder('registration').leftJoinAndSelect('registration.category', 'category').leftJoinAndSelect('registration.locality', 'locality').innerJoin('registration.accessGrant', 'accessGrant').where('registration.categoryId = :categoryId', { categoryId: category.categoryId }).andWhere('accessGrant.tournamentId = :tournamentId', { tournamentId: category.tournamentId }).andWhere('registration.status = :status', { status: RegistrationStatus.CONFIRMED }).orderBy('locality.name', 'ASC').addOrderBy('registration.id', 'ASC').getMany(),
      this.entries.find({ where: { zone: { tournamentCategoryId } }, relations: { zone: true } }),
      this.localities.find({ where: { categoryId: category.categoryId, active: true }, order: { name: 'ASC', id: 'ASC' } }),
    ]);
    const assignments = localities.length
      ? await this.playerAssignments.createQueryBuilder('assignment')
        .innerJoinAndSelect('assignment.player', 'player')
        .where('assignment.tournamentId = :tournamentId', { tournamentId: category.tournamentId })
        .andWhere('assignment.localityId IN (:...localityIds)', { localityIds: localities.map((locality) => locality.id) })
        .orderBy('assignment.id', 'ASC')
        .getMany()
      : [];
    const playersByLocality = new Map<number, Player[]>();
    for (const assignment of assignments) playersByLocality.set(assignment.localityId, [...(playersByLocality.get(assignment.localityId) ?? []), assignment.player]);
    const registrationsByLocality = new Map<number, PairRegistration[]>();
    for (const registration of registrations) registrationsByLocality.set(registration.localityId, [...(registrationsByLocality.get(registration.localityId) ?? []), registration]);

    const claimedRegistrations = new Set<number>();
    const candidates = localities.flatMap((locality) => {
      const players = playersByLocality.get(locality.id) ?? [];
      if (players.length < 2 || players.length > 3) return [];
      const direct = registrationsByLocality.get(locality.id) ?? [];
      const rosterDnis = new Set(players.map((player) => player.dni.trim()));
      const matching = direct.length ? direct : registrations.filter((registration) => sameRoster(registration, rosterDnis));
      if (!matching.length) return [this.registrationPlacement(null, locality, players, entries)];
      matching.forEach((registration) => claimedRegistrations.add(registration.id));
      return matching.map((registration) => this.registrationPlacement(registration, locality, players, entries));
    });

    // Keep confirmed registrations whose locality is no longer active or whose
    // roster is incomplete available as well: Direction must always be able to
    // move every participant already present in this category.
    for (const registration of registrations) {
      if (claimedRegistrations.has(registration.id)) continue;
      candidates.push(this.registrationPlacement(registration, registration.locality, [], entries));
    }
    return candidates.sort((left, right) => left.locality.name.localeCompare(right.locality.name, 'es'));
  }
  private registrationPlacement(registration: PairRegistration | null, locality: Locality, players: Player[], entries: ZoneEntry[]) {
    const entry = registration ? entries.find((item) => item.registrationId === registration.id) : undefined;
    return {
      registration,
      registrationId: registration?.id ?? null,
      localityId: locality.id,
      locality,
      playerOneName: players[0]?.fullName ?? registration?.playerOneName ?? '',
      playerTwoName: players[1]?.fullName ?? registration?.playerTwoName ?? '',
      playerThreeName: players[2]?.fullName ?? registration?.playerThreeName ?? null,
      zoneId: entry?.zoneId ?? null,
      zoneName: entry?.zone.name ?? null,
      seed: entry?.seed ?? null,
    };
  }
  async currentPublic() {
    const tournament = await this.tournaments.findOne({ where: { status: TournamentStatus.ACTIVE }, order: { startsAt: 'ASC', id: 'ASC' } });
    if (!tournament) return { tournament: null, courts: [] };

    const [zones, matches, courts, slots, detail] = await Promise.all([
      this.zones.find({ where: { tournamentCategory: { tournamentId: tournament.id } }, relations: { venue: true, tournamentCategory: { category: true } }, order: { name: 'ASC' } }),
      this.matches.find({ where: { zone: { tournamentCategory: { tournamentId: tournament.id } } }, relations: { zone: { tournamentCategory: { category: true } }, homeRegistration: { locality: true }, awayRegistration: { locality: true }, scheduleSlot: { court: { venue: true } } }, order: { zoneId: 'ASC', matchOrder: 'ASC' } }),
      this.courts.find({ where: { active: true, venue: { active: true } }, relations: { venue: true }, order: { name: 'ASC' } }),
      this.matches.manager.getRepository(TournamentScheduleSlot).find({ where: { tournamentId: tournament.id }, relations: programRelations, order: { sequence: 'ASC' } }),
      this.detail(tournament.id),
    ]);
    const entries = zones.length ? await this.entries.find({ where: zones.map((zone) => ({ zoneId: zone.id })), relations: { registration: { locality: true } }, order: { seed: 'ASC', id: 'ASC' } }) : [];
    const publicSlots = publicProgramView(detail, slots).slots;

    return {
      tournament: {
        ...tournament,
        zones: zones.map((zone) => ({
          id: zone.id,
          name: zone.name,
          category: zone.tournamentCategory.category.name,
          venue: publicVenue(zone.venue),
          standings: standings(entries.filter((entry) => entry.zoneId === zone.id), matches.filter((match) => match.zoneId === zone.id)).map((row) => ({ ...row, registration: publicPair(row.registration) })),
          matches: publicSlots.filter((slot) => slot.match?.zoneId === zone.id).map((slot) => slot.match),
        })),
        knockout: publicSlots.filter((slot) => slot.stage !== 'ZONE'),
      },
      courts: courts.map((court) => publicCourt(court)),
    };
  }
  async currentPublicMap() {
    const tournament = await this.tournaments.findOne({ where: { status: TournamentStatus.ACTIVE }, order: { startsAt: 'ASC', id: 'ASC' } });
    if (!tournament) return { detail: null, slots: [] };
    const [detail, slots] = await Promise.all([
      this.detail(tournament.id),
      this.matches.manager.getRepository(TournamentScheduleSlot).find({
        where: { tournamentId: tournament.id }, relations: programRelations, order: { sequence: 'ASC' },
      }),
    ]);
    return publicProgramView(detail, slots);
  }
  async publicMatchPhoto(id: number) {
    const match = await this.matches.findOne({ where: { id }, relations: { scheduleSlot: { tournament: true } } });
    if (!match?.resultPhotoStoredName || !match.resultPhotoMimeType || match.scheduleSlot?.tournament?.status !== TournamentStatus.ACTIVE) throw new NotFoundException('Foto no encontrada');
    try {
      return { content: await readMatchResultPhoto(match.resultPhotoStoredName), contentType: match.resultPhotoMimeType };
    } catch {
      throw new NotFoundException('Foto no encontrada');
    }
  }
  async publicCleanMatchPhoto(id: number) {
    const match = await this.matches.findOne({ where: { id }, relations: { scheduleSlot: { tournament: true } } });
    if (!match || match.scheduleSlot?.tournament?.status !== TournamentStatus.ACTIVE) throw new NotFoundException('Foto no encontrada');
    if (match.resultCleanPhotoStoredName) {
      try {
        return { content: await readMatchResultPhoto(match.resultCleanPhotoStoredName), contentType: 'image/jpeg' };
      } catch {
        // Regenerate a missing derivative from the preserved source photo below.
      }
    }
    if (!match.resultSourcePhotoStoredName) throw new NotFoundException('Foto no encontrada');
    let storedName: string | null = null;
    try {
      const content = await renderMatchLogoWatermark(await readMatchResultPhoto(match.resultSourcePhotoStoredName));
      storedName = await storeMatchPhotoBuffer(content, '.jpg');
      await this.matches.update(id, { resultCleanPhotoStoredName: storedName });
      return { content, contentType: 'image/jpeg' };
    } catch {
      if (storedName) await removeMatchResultPhoto(storedName);
      throw new NotFoundException('Foto no encontrada');
    }
  }
}

function sameRoster(registration: PairRegistration, rosterDnis: Set<string>) {
  const registrationDnis = [registration.playerOneDni, registration.playerTwoDni, registration.playerThreeDni]
    .map((dni) => dni?.trim())
    .filter((dni): dni is string => Boolean(dni));
  return registrationDnis.length === rosterDnis.size && registrationDnis.every((dni) => rosterDnis.has(dni));
}
