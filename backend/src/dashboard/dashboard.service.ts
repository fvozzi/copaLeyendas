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
import { TournamentCategory } from '../tournaments/tournament-category.entity';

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
    @InjectRepository(TournamentCategory)
    private readonly tournamentCategoriesRepository: Repository<TournamentCategory>,
    @InjectRepository(Zone)
    private readonly zonesRepository: Repository<Zone>,
    @InjectRepository(ZoneEntry)
    private readonly zoneEntriesRepository: Repository<ZoneEntry>,
    private readonly playersService: PlayersService,
  ) {}

  async getSummary() {
    const [posts, tournament] = await Promise.all([
      this.postsRepository.find(),
      this.tournamentsRepository.findOne({ where: { status: TournamentStatus.ACTIVE }, order: { startsAt: 'ASC', id: 'ASC' } }),
    ]);
    const [tournamentRegistrations, tournamentAccessGrants, tournamentCategories, zones] = tournament
      ? await Promise.all([
        this.registrationsRepository.find({
          where: { accessGrant: { tournamentId: tournament.id } },
          relations: { category: true, locality: true, accessGrant: true },
        }),
        this.accessGrantsRepository.find({
          where: { tournamentId: tournament.id },
          relations: { category: true, locality: true },
        }),
        this.tournamentCategoriesRepository.find({
          where: { tournamentId: tournament.id },
          relations: { category: true },
          order: { id: 'ASC' },
        }),
        this.zonesRepository.find({
          where: { tournamentCategory: { tournamentId: tournament.id } },
          relations: { venue: true, tournamentCategory: { category: true } },
        }),
      ])
      : [[], [], [], []] as [PairRegistration[], RegistrationAccessGrant[], TournamentCategory[], Zone[]];
    const categories = tournamentCategories.map((item) => item.category);
    const players = summarizeCuilProgress(tournamentRegistrations);
    const zoneEntries = zones.length ? await this.zoneEntriesRepository.find({ where: zones.map(zone => ({ zoneId: zone.id })) }) : [];
    const zonesById = new Map(zones.map(zone => [zone.id, zone]));
    const shirtDistribution = await this.playersService.getShirtDistribution(tournamentRegistrations, zoneEntries.flatMap(entry => {
      const zone = zonesById.get(entry.zoneId);
      return zone ? [{ registrationId: entry.registrationId, zoneId: zone.id, zoneName: zone.name, categoryId: zone.tournamentCategory.categoryId, seed: entry.seed }] : [];
    }));

    return {
      activeTournament: tournament ? { id: tournament.id, name: tournament.name } : null,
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

function summarizeCuilProgress(registrations: PairRegistration[]) {
  const players = new Map<string, boolean>();
  const add = (dni: string | null | undefined, cuil: string | null | undefined, country: string | null | undefined) => {
    if (normalizeCountry(country) !== 'argentina') return;
    const document = String(dni ?? '').trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (!document) return;
    players.set(document, (players.get(document) ?? false) || Boolean(cuil?.trim()));
  };
  for (const registration of registrations) {
    add(registration.playerOneDni, registration.playerOneCuil, registration.playerOneCountry);
    add(registration.playerTwoDni, registration.playerTwoCuil, registration.playerTwoCountry);
    if (registration.playerThreeDni) add(registration.playerThreeDni, registration.playerThreeCuil, registration.playerThreeCountry);
  }
  return { total: players.size, withCuil: [...players.values()].filter(Boolean).length };
}

function normalizeCountry(country: string | null | undefined) {
  return (country?.trim() || 'Argentina').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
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
