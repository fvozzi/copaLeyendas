import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ContentPost } from '../posts/content-post.entity';
import { PairRegistration } from '../registrations/pair-registration.entity';
import { RegistrationAccessGrant } from '../registrations/registration-access-grant.entity';
import { TournamentStatus } from '../tournaments/tournament.enums';
import { Tournament } from '../tournaments/tournament.entity';
import { Zone } from '../tournaments/zone.entity';
import { ZoneEntry } from '../tournaments/zone-entry.entity';
import { Category } from '../categories/category.entity';
import { RegistrationStatus } from '../registrations/registration.enums';
import { PlayersService } from '../players/players.service';
import { buildShirtProjectionWorkbook } from './shirt-projection';

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(ContentPost)
    private readonly postsRepository: Repository<ContentPost>,
    @InjectRepository(PairRegistration)
    private readonly registrationsRepository: Repository<PairRegistration>,
    @InjectRepository(RegistrationAccessGrant)
    private readonly accessGrantsRepository: Repository<RegistrationAccessGrant>,
    @InjectRepository(Tournament)
    private readonly tournamentsRepository: Repository<Tournament>,
    @InjectRepository(Zone)
    private readonly zonesRepository: Repository<Zone>,
    @InjectRepository(ZoneEntry)
    private readonly zoneEntriesRepository: Repository<ZoneEntry>,
    @InjectRepository(Category)
    private readonly categoriesRepository: Repository<Category>,
    private readonly playersService: PlayersService,
  ) {}

  async getSummary() {
    const [posts, registrations, accessGrants, tournament, categories, players] = await Promise.all([
      this.postsRepository.find(),
      this.registrationsRepository.find({ relations: { category: true, locality: true, accessGrant: true } }),
      this.accessGrantsRepository.find({ relations: { category: true, locality: true } }),
      this.tournamentsRepository.findOne({ where: { status: TournamentStatus.ACTIVE }, order: { startsAt: 'ASC', id: 'ASC' } }),
      this.categoriesRepository.find({ order: { sortOrder: 'ASC', name: 'ASC' } }),
      this.playersService.getCuilProgress(),
    ]);
    const tournamentRegistrations = tournament ? registrations.filter((registration) => registration.accessGrant?.tournamentId == null || registration.accessGrant.tournamentId === tournament.id) : registrations;
    const tournamentAccessGrants = tournament ? accessGrants.filter((grant) => grant.tournamentId == null || grant.tournamentId === tournament.id) : accessGrants;
    const zones = tournament ? await this.zonesRepository.find({ where: { tournamentCategory: { tournamentId: tournament.id } }, relations: { venue: true, tournamentCategory: { category: true } } }) : [];
    const zoneEntries = zones.length ? await this.zoneEntriesRepository.find({ where: zones.map(zone => ({ zoneId: zone.id })) }) : [];
    const zonesById = new Map(zones.map(zone => [zone.id, zone]));
    const shirtDistribution = await this.playersService.getShirtDistribution(tournamentRegistrations, zoneEntries.flatMap(entry => {
      const zone = zonesById.get(entry.zoneId);
      return zone ? [{ registrationId: entry.registrationId, zoneId: zone.id, zoneName: zone.name, categoryId: zone.tournamentCategory.categoryId, seed: entry.seed }] : [];
    }));

    return {
      posts: {
        total: posts.length,
        published: posts.filter((post) => post.published).length,
        featured: posts.filter((post) => post.featured).length,
        bySection: countBy(posts, 'section'),
      },
      players,
      registrations: {
        total: tournamentRegistrations.length,
        byCategory: countByCategory(tournamentRegistrations, categories),
        confirmedByCategory: countByCategory(tournamentRegistrations.filter((registration) => registration.status === RegistrationStatus.CONFIRMED), categories),
        byCategoryAndStatus: countRegistrationStatusesByCategory(tournamentRegistrations, categories),
        byStatus: countBy(tournamentRegistrations, 'status'),
        shirtSizes: shirtDistribution.totals,
        shirtDistribution,
      },
      accessGrants: {
        total: tournamentAccessGrants.length,
        byCategory: countByCategory(tournamentAccessGrants, categories),
        byStatus: countBy(tournamentAccessGrants.map((grant) => ({
          status: grant.status === 'ACTIVE' && grant.consumedAt ? 'USED' : grant.status,
        })), 'status'),
      },
      matchesByVenue: summarizeMatchesByVenue(tournament?.name ?? null, zones),
    };
  }

  async exportShirtProjection() {
    const distribution = (await this.getSummary()).registrations.shirtDistribution;
    if (!distribution.total) throw new BadRequestException('No hay una distribución actual de talles para proyectar.');
    return {
      filename: 'proyeccion-camisetas-200.xlsx',
      content: await buildShirtProjectionWorkbook(distribution, 50),
    };
  }
}

function summarizeMatchesByVenue(tournamentName: string | null, zones: Zone[]) {
  const venues = new Map<string, { venue: string; categories: Set<string>; matches: number }>();
  for (const zone of zones) {
    const current = venues.get(zone.venue.name) ?? { venue: zone.venue.name, categories: new Set<string>(), matches: 0 };
    current.categories.add(zone.tournamentCategory.category.name);
    current.matches += 4;
    venues.set(zone.venue.name, current);
  }
  const rows = [...venues.values()].sort((left, right) => left.venue.localeCompare(right.venue)).map((item) => ({ venue: item.venue, categories: [...item.categories].sort(), matches: item.matches }));
  return { tournamentName, venues: rows, totalMatches: rows.reduce((total, item) => total + item.matches, 0) };
}

function countBy<T>(items: T[], key: keyof T & string) {
  return items.reduce<Record<string, number>>((accumulator, item) => {
    const value = String((item as Record<string, unknown>)[key] ?? 'unknown');
    accumulator[value] = (accumulator[value] ?? 0) + 1;
    return accumulator;
  }, {});
}

function countByCategory(items: { categoryId: number; category: Category }[], categories: Category[]) {
  const counts = Object.fromEntries(categories.map((category) => [category.name, 0])) as Record<string, number>;
  for (const item of items) {
    const name = item.category?.name ?? `Categoria ${item.categoryId}`;
    counts[name] = (counts[name] ?? 0) + 1;
  }
  return counts;
}

function countRegistrationStatusesByCategory(items: PairRegistration[], categories: Category[]) {
  const statuses = Object.values(RegistrationStatus);
  const counts = Object.fromEntries(categories.map((category) => [
    category.name, Object.fromEntries(statuses.map((status) => [status, 0])),
  ])) as Record<string, Record<RegistrationStatus, number>>;
  for (const item of items) {
    const name = item.category?.name ?? `Categoria ${item.categoryId}`;
    counts[name] ??= Object.fromEntries(statuses.map((status) => [status, 0])) as Record<RegistrationStatus, number>;
    counts[name][item.status] += 1;
  }
  return counts;
}
