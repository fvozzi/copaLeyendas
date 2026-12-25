import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Raw, Repository } from 'typeorm';
import webPush from 'web-push';
import { Player } from '../players/player.entity';
import { TournamentPlayerAssignment } from '../players/tournament-player-assignment.entity';
import { PairRegistration } from '../registrations/pair-registration.entity';
import { RegistrationStatus } from '../registrations/registration.enums';
import { MatchStatus, TournamentStatus } from './tournament.enums';
import { Tournament } from './tournament.entity';
import { TournamentCategory } from './tournament-category.entity';
import { TournamentScheduleSlot } from './tournament-schedule-slot.entity';
import { programRelations } from './program-view';
import { matchMinutes } from './match-duration';
import { PlayerPushSubscription } from './player-push-subscription.entity';
import type { PlayerPushSubscriptionDto } from './player-portal.dto';
import { ZoneEntry } from './zone-entry.entity';
import { standings } from './zone-standings';

const finalStatuses = new Set([MatchStatus.PLAYED, MatchStatus.CANCELLED]);

@Injectable()
export class PlayerPortalService {
  private readonly logger = new Logger(PlayerPortalService.name);
  private readonly publicKey: string | null;
  private readonly privateKey: string | null;

  constructor(
    @InjectRepository(Tournament) private readonly tournaments: Repository<Tournament>,
    @InjectRepository(TournamentCategory) private readonly categories: Repository<TournamentCategory>,
    @InjectRepository(PairRegistration) private readonly registrations: Repository<PairRegistration>,
    @InjectRepository(Player) private readonly players: Repository<Player>,
    @InjectRepository(TournamentPlayerAssignment) private readonly assignments: Repository<TournamentPlayerAssignment>,
    @InjectRepository(ZoneEntry) private readonly zoneEntries: Repository<ZoneEntry>,
    @InjectRepository(TournamentScheduleSlot) private readonly slots: Repository<TournamentScheduleSlot>,
    @InjectRepository(PlayerPushSubscription) private readonly subscriptions: Repository<PlayerPushSubscription>,
    config: ConfigService,
  ) {
    this.publicKey = config.get<string>('WEB_PUSH_PUBLIC_KEY')?.trim() || null;
    this.privateKey = config.get<string>('WEB_PUSH_PRIVATE_KEY')?.trim() || null;
    if (this.publicKey && this.privateKey) {
      webPush.setVapidDetails(
        config.get<string>('WEB_PUSH_SUBJECT')?.trim() || 'mailto:info@copaleyendas.com.ar',
        this.publicKey,
        this.privateKey,
      );
    }
  }

  pushConfig() {
    return { enabled: Boolean(this.publicKey && this.privateKey), publicKey: this.publicKey };
  }

  async lookup(rawDocumentNumber: string, previewTournamentId?: number) {
    const documentNumber = normalizeDocument(rawDocumentNumber);
    const tournament = previewTournamentId
      ? await this.tournaments.findOneBy({ id: previewTournamentId })
      : await this.tournaments.findOne({
        where: { status: TournamentStatus.ACTIVE },
        order: { startsAt: 'ASC', id: 'ASC' },
      });
    if (!tournament) return { tournament: null, player: null, teams: [], matches: [], zones: [], nextMatch: null, estimateUpdatedAt: new Date().toISOString() };

    const tournamentCategories = await this.categories.find({ where: { tournamentId: tournament.id }, relations: { category: true } });
    const categoryIds = [...new Set(tournamentCategories.map((category) => category.categoryId))];
    const registrations = categoryIds.length ? await this.registrations.find({
      where: { categoryId: In(categoryIds), status: RegistrationStatus.CONFIRMED, accessGrant: { tournamentId: tournament.id } },
      relations: { locality: true, category: true, accessGrant: true },
      order: { id: 'ASC' },
    }) : [];
    const canonicalPlayer = await this.players.findOne({ where: { dni: normalizedDocumentWhere(documentNumber) } });
    const playerAssignments = canonicalPlayer ? await this.assignments.find({
      where: { tournamentId: tournament.id, playerId: canonicalPlayer.id },
    }) : [];
    const belongsByEditionRoster = (registration: PairRegistration) => playerAssignments.some((assignment) =>
      assignment.localityId === registration.localityId
      && (assignment.categoryId === null || assignment.categoryId === registration.categoryId));
    const ownRegistrations = registrations.filter((registration) =>
      registrationDocuments(registration).some((value) => value === documentNumber)
      || belongsByEditionRoster(registration));
    if (!ownRegistrations.length) throw new NotFoundException('No encontramos una inscripción confirmada para ese número de documento en el torneo activo.');

    const allSlots = await this.slots.find({
      where: { tournamentId: tournament.id },
      relations: programRelations,
      order: { sequence: 'ASC' },
    });
    const ownRegistrationIds = new Set(ownRegistrations.map((registration) => registration.id));
    const ownSlots = allSlots.filter((slot) => slot.match && (
      ownRegistrationIds.has(slot.match.homeRegistrationId ?? -1) || ownRegistrationIds.has(slot.match.awayRegistrationId ?? -1)
    ));
    const now = new Date();
    const matches = ownSlots.map((slot) => this.playerMatch(slot, allSlots, ownRegistrationIds, now));
    const zones = await this.playerZones(allSlots, ownSlots, ownRegistrationIds);
    const nextMatch = matches
      .filter((match) => !finalStatuses.has(match.status as MatchStatus))
      .sort((left, right) => timeValue(left.estimatedAt ?? left.scheduledAt) - timeValue(right.estimatedAt ?? right.scheduledAt) || left.sequence - right.sequence)[0] ?? null;
    const player = canonicalPlayer ? { name: canonicalPlayer.fullName } : playerForDocument(ownRegistrations, documentNumber);

    return {
      tournament: { id: tournament.id, name: tournament.name, startsAt: tournament.startsAt, endsAt: tournament.endsAt, city: tournament.city },
      player: { fullName: player?.name ?? 'Jugador/a', documentNumber: maskDocument(documentNumber) },
      teams: ownRegistrations.map((registration) => ({
        id: registration.id,
        name: registration.locality?.name || registration.representingText,
        category: registration.category?.name ?? '',
        players: registrationPlayers(registration),
      })),
      matches: matches.sort((left, right) => timeValue(left.scheduledAt) - timeValue(right.scheduledAt) || left.sequence - right.sequence),
      zones,
      nextMatch,
      estimateUpdatedAt: now.toISOString(),
    };
  }

  async subscribe(dto: PlayerPushSubscriptionDto, userAgent?: string, previewTournamentId?: number) {
    this.assertPushConfigured();
    const documentNumber = normalizeDocument(dto.documentNumber);
    await this.lookup(documentNumber, previewTournamentId);
    let subscription = await this.subscriptions.findOneBy({ endpoint: dto.endpoint });
    subscription ??= this.subscriptions.create({ endpoint: dto.endpoint });
    subscription.documentNumber = documentNumber;
    subscription.p256dh = dto.keys.p256dh;
    subscription.auth = dto.keys.auth;
    subscription.userAgent = userAgent?.slice(0, 250) || null;
    await this.subscriptions.save(subscription);
    return { subscribed: true };
  }

  async sendTestNotification(rawDocumentNumber: string, previewTournamentId: number) {
    this.assertPushConfigured();
    const dashboard = await this.lookup(rawDocumentNumber, previewTournamentId);
    const documentNumber = normalizeDocument(rawDocumentNumber);
    const next = dashboard.nextMatch;
    const body = next
      ? `Prueba correcta. Tu próximo partido figura ${next.estimatedAt ? `aproximadamente a las ${formatTime(new Date(next.estimatedAt))}` : 'con horario a confirmar'}.`
      : 'Prueba correcta. Mi Copa puede enviarte avisos en este dispositivo.';
    const subscriptionCount = await this.subscriptions.countBy({ documentNumber });
    if (!subscriptionCount) throw new NotFoundException('Este documento todavía no activó avisos en ningún dispositivo.');
    const sent = await this.sendToDocuments([documentNumber], {
      title: `Notificación de prueba · ${dashboard.tournament?.name ?? 'Mi Copa'}`,
      body,
      url: `/mi-copa?previewTournamentId=${previewTournamentId}`,
      key: `test:${previewTournamentId}:${Date.now()}`,
    });
    if (!sent) throw new ServiceUnavailableException('La suscripción existe, pero el proveedor no aceptó la notificación. Revisá los logs del backend.');
    return { sent };
  }

  async unsubscribe(endpoint: string) {
    await this.subscriptions.delete({ endpoint });
    return { subscribed: false };
  }

  async notifyScheduleChange(slotId: number) {
    if (!this.isPushConfigured()) return;
    const slot = await this.slots.findOne({ where: { id: slotId }, relations: programRelations });
    if (!slot?.match) return;
    const documents = matchDocuments(slot);
    const when = slot.scheduledAt ? formatTime(slot.scheduledAt) : 'un horario todavía a confirmar';
    await this.sendToDocuments(documents, {
      title: 'Cambió el horario de tu partido',
      body: `Revisá Mi Copa: tu partido figura para ${when}${slot.court ? ` en ${slot.court.venue?.name ?? slot.court.name}` : ''}.`,
      url: '/mi-copa',
      key: `schedule:${slot.id}:${slot.scheduledAt?.getTime() ?? 'pending'}:${slot.courtId ?? 'court'}`,
    });
  }

  async notifyCourtProgress(tournamentId: number, courtId: number | null) {
    if (!this.isPushConfigured() || !courtId) return;
    const subscriptions = await this.subscriptions.find();
    const documents = [...new Set(subscriptions.map((subscription) => subscription.documentNumber))];
    for (const documentNumber of documents) {
      try {
        const dashboard = await this.lookup(documentNumber);
        const next = dashboard.nextMatch;
        if (!next || next.court?.id !== courtId || dashboard.tournament?.id !== tournamentId) continue;
        const proximity = next.matchesAhead === 0 ? 'Tu partido es el próximo.' : `Quedan ${next.matchesAhead} ${next.matchesAhead === 1 ? 'partido' : 'partidos'} antes del tuyo.`;
        await this.sendToDocuments([documentNumber], {
          title: 'Tu partido se acerca',
          body: `${proximity} Hora estimada: ${next.estimatedAt ? formatTime(new Date(next.estimatedAt)) : 'a confirmar'}.`,
          url: '/mi-copa',
          key: `queue:${next.id}:${next.matchesAhead}:${next.estimatedAt ?? 'pending'}`,
        });
      } catch (error) {
        this.logger.warn(`No se pudo recalcular el aviso para ${maskDocument(documentNumber)}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  private playerMatch(slot: TournamentScheduleSlot, allSlots: TournamentScheduleSlot[], ownIds: Set<number>, now: Date) {
    const match = slot.match!;
    const ownIsHome = ownIds.has(match.homeRegistrationId ?? -1);
    const opponent = ownIsHome ? match.awayRegistration : match.homeRegistration;
    const sameCourtPending = slot.courtId ? allSlots.filter((candidate) => candidate.id !== slot.id
      && candidate.courtId === slot.courtId
      && candidate.match
      && !finalStatuses.has(candidate.match.status)
      && comesBefore(candidate, slot)) : [];
    const matchesAhead = match.status === MatchStatus.IN_PROGRESS ? 0 : sameCourtPending.length;
    const waitMinutes = sameCourtPending.reduce((sum, prior) => sum + matchMinutes(prior), 0);
    const scheduledAt = slot.scheduledAt?.toISOString() ?? null;
    const queuedEstimate = new Date(now.getTime() + waitMinutes * 60_000);
    const estimatedAt = match.status === MatchStatus.IN_PROGRESS
      ? (match.startedAt ?? now).toISOString()
      : slot.scheduledAt ? new Date(Math.max(slot.scheduledAt.getTime(), queuedEstimate.getTime())).toISOString() : null;
    return {
      id: match.id,
      sequence: slot.sequence,
      status: match.status,
      stage: slot.stage,
      zoneName: slot.zoneName,
      category: slot.tournamentCategory.category.name,
      scheduledAt,
      estimatedAt,
      matchesAhead,
      court: slot.court ? {
        id: slot.court.id,
        name: slot.court.name,
        venue: slot.court.venue ? {
          id: slot.court.venue.id,
          name: slot.court.venue.name,
          address: slot.court.venue.address,
          city: slot.court.venue.city,
          provinceName: slot.court.venue.provinceName,
        } : null,
      } : null,
      opponent: opponent ? { id: opponent.id, name: opponent.locality?.name || opponent.representingText, players: registrationPlayers(opponent) } : null,
      score: match.homeScore === null || match.awayScore === null ? null : {
        own: ownIsHome ? match.homeScore : match.awayScore,
        opponent: ownIsHome ? match.awayScore : match.homeScore,
      },
    };
  }

  private async playerZones(allSlots: TournamentScheduleSlot[], ownSlots: TournamentScheduleSlot[], ownIds: Set<number>) {
    const zoneIds = [...new Set(ownSlots.flatMap((slot) => slot.stage === 'ZONE' && slot.match?.zoneId ? [slot.match.zoneId] : []))];
    if (!zoneIds.length) return [];
    const entries = await this.zoneEntries.find({
      where: { zoneId: In(zoneIds) },
      relations: { registration: { locality: true } },
      order: { seed: 'ASC', id: 'ASC' },
    });
    const zoneNames = new Map<number, string>();
    for (const slot of allSlots) if (slot.match?.zoneId) zoneNames.set(slot.match.zoneId, slot.match.zone?.name ?? slot.zoneName);
    return zoneIds.map((zoneId) => {
      const zoneSlots = allSlots.filter((slot) => slot.stage === 'ZONE' && slot.match?.zoneId === zoneId);
      const zoneEntries = entries.filter((entry) => entry.zoneId === zoneId);
      const rows = standings(zoneEntries, zoneSlots.flatMap((slot) => slot.match ? [slot.match] : []));
      const qualifiersPerZone = zoneSlots[0]?.tournamentCategory.qualifiersPerZone ?? 2;
      const possibleNextMatches = allSlots.filter((slot) => slot.stage !== 'ZONE' && slot.match && (
        slot.match.homeQualifierZoneId === zoneId || slot.match.awayQualifierZoneId === zoneId
      )).map((slot) => {
        const ownIsHome = slot.match!.homeQualifierZoneId === zoneId;
        const rank = ownIsHome ? slot.match!.homeQualifierRank : slot.match!.awayQualifierRank;
        const opponent = ownIsHome ? slot.match!.awayRegistration : slot.match!.homeRegistration;
        const opponentZoneId = ownIsHome ? slot.match!.awayQualifierZoneId : slot.match!.homeQualifierZoneId;
        const opponentRank = ownIsHome ? slot.match!.awayQualifierRank : slot.match!.homeQualifierRank;
        return {
          id: slot.match!.id,
          sequence: slot.sequence,
          stage: slot.stage,
          condition: rank ? `Si terminás ${ordinal(rank)} en ${zoneNames.get(zoneId) ?? slot.zoneName}` : 'Si clasificás',
          opponent: opponent ? portalTeam(opponent) : opponentZoneId
            ? { name: `${ordinal(opponentRank ?? 1)} de ${zoneNames.get(opponentZoneId) ?? 'otra zona'}`, players: [] }
            : null,
          scheduledAt: slot.scheduledAt?.toISOString() ?? null,
          court: portalCourt(slot),
        };
      });
      return {
        id: zoneId,
        name: zoneNames.get(zoneId) ?? zoneSlots[0]?.zoneName ?? 'Zona',
        category: zoneSlots[0]?.tournamentCategory.category.name ?? '',
        qualifiersPerZone,
        standings: rows.map((row, index) => ({
          position: index + 1,
          registrationId: row.registrationId,
          team: portalTeam(row.registration),
          own: ownIds.has(row.registrationId),
          played: row.played,
          wins: row.wins,
          losses: row.losses,
          pointsFor: row.pointsFor,
          pointsAgainst: row.pointsAgainst,
          tablePoints: row.tablePoints,
        })),
        matches: zoneSlots.map((slot) => ({
          id: slot.match!.id,
          sequence: slot.sequence,
          status: slot.match!.status,
          home: slot.match!.homeRegistration ? portalTeam(slot.match!.homeRegistration) : null,
          away: slot.match!.awayRegistration ? portalTeam(slot.match!.awayRegistration) : null,
          homeScore: slot.match!.homeScore,
          awayScore: slot.match!.awayScore,
          scheduledAt: slot.scheduledAt?.toISOString() ?? null,
          court: portalCourt(slot),
        })),
        possibleNextMatches,
      };
    });
  }

  private async sendToDocuments(documents: string[], payload: { title: string; body: string; url: string; key: string }) {
    const normalized = [...new Set(documents.map(normalizeDocument).filter(Boolean))];
    if (!normalized.length) return;
    const subscriptions = await this.subscriptions.find({ where: { documentNumber: In(normalized) } });
    const results = await Promise.all(subscriptions.map(async (subscription) => {
      if (subscription.lastNotificationKey === payload.key) return 0;
      try {
        await webPush.sendNotification({
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        }, JSON.stringify(payload));
        await this.subscriptions.update(subscription.id, { lastNotificationKey: payload.key, lastSuccessAt: new Date(), lastFailureAt: null });
        return 1;
      } catch (error) {
        const statusCode = pushStatusCode(error);
        if (statusCode === 404 || statusCode === 410) await this.subscriptions.delete(subscription.id);
        else {
          await this.subscriptions.update(subscription.id, { lastFailureAt: new Date() });
          this.logger.warn(`Falló Web Push (${statusCode ?? 'sin código'}): ${error instanceof Error ? error.message : String(error)}`);
        }
        return 0;
      }
    }));
    return results.reduce<number>((total, result) => total + result, 0);
  }

  private assertPushConfigured() {
    if (!this.isPushConfigured()) throw new ServiceUnavailableException('Las notificaciones todavía no están configuradas en el servidor.');
  }

  private isPushConfigured() {
    return Boolean(this.publicKey && this.privateKey);
  }
}

export function normalizeDocument(value: string) {
  return value.normalize('NFKC').toUpperCase().replace(/[^0-9A-Z]/g, '');
}

function normalizedDocumentWhere(value: string) {
  return Raw((alias) => `UPPER(REGEXP_REPLACE(COALESCE(${alias}, ''), '[^A-Za-z0-9]', '', 'g')) = :normalizedDocument`, {
    normalizedDocument: normalizeDocument(value),
  });
}

function registrationDocuments(registration: PairRegistration) {
  return [registration.playerOneDni, registration.playerTwoDni, registration.playerThreeDni, registration.substituteDni]
    .map((value) => normalizeDocument(value ?? ''))
    .filter(Boolean);
}

function playerForDocument(registrations: PairRegistration[], documentNumber: string) {
  for (const registration of registrations) {
    const candidates = [
      { document: registration.playerOneDni, name: registration.playerOneName },
      { document: registration.playerTwoDni, name: registration.playerTwoName },
      { document: registration.playerThreeDni, name: registration.playerThreeName },
      { document: registration.substituteDni, name: registration.substituteName },
    ];
    const player = candidates.find((candidate) => normalizeDocument(candidate.document ?? '') === documentNumber);
    if (player) return player;
  }
  return null;
}

function registrationPlayers(registration: PairRegistration) {
  return [registration.playerOneName, registration.playerTwoName, registration.playerThreeName, registration.substituteName].filter((value): value is string => Boolean(value));
}

function portalTeam(registration: PairRegistration) {
  return {
    id: registration.id,
    name: registration.locality?.name || registration.representingText,
    players: registrationPlayers(registration),
  };
}

function portalCourt(slot: TournamentScheduleSlot) {
  return slot.court ? {
    id: slot.court.id,
    name: slot.court.name,
    venue: slot.court.venue ? {
      id: slot.court.venue.id,
      name: slot.court.venue.name,
      address: slot.court.venue.address,
      city: slot.court.venue.city,
      provinceName: slot.court.venue.provinceName,
    } : null,
  } : null;
}

function ordinal(rank: number) {
  return `${rank}.º`;
}

function matchDocuments(slot: TournamentScheduleSlot) {
  return [slot.match?.homeRegistration, slot.match?.awayRegistration]
    .flatMap((registration) => registration ? registrationDocuments(registration) : []);
}

function comesBefore(candidate: TournamentScheduleSlot, target: TournamentScheduleSlot) {
  if (candidate.scheduledAt && target.scheduledAt) return candidate.scheduledAt < target.scheduledAt || (candidate.scheduledAt.getTime() === target.scheduledAt.getTime() && candidate.sequence < target.sequence);
  return candidate.sequence < target.sequence;
}

function timeValue(value: string | null) {
  return value ? new Date(value).getTime() : Number.MAX_SAFE_INTEGER;
}

function maskDocument(value: string) {
  if (value.length <= 4) return value;
  return `${'•'.repeat(Math.min(6, value.length - 4))}${value.slice(-4)}`;
}

function formatTime(value: Date) {
  return new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit' }).format(value);
}

function pushStatusCode(error: unknown) {
  if (!error || typeof error !== 'object' || !('statusCode' in error)) return null;
  return typeof error.statusCode === 'number' ? error.statusCode : null;
}
