import { randomBytes } from 'node:crypto';
import { createReadStream, existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import {
  BadRequestException,
  BadGatewayException,
  Injectable,
  Logger,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, EntityManager, In, Not, Raw, Repository } from 'typeorm';
import { CreatePublicRegistrationDto } from './dto/create-public-registration.dto';
import { CreateAccessGrantDto } from './dto/create-access-grant.dto';
import { ensurePaymentProofDir } from './payment-proof-storage';
import { QueryAccessGrantsDto } from './dto/query-access-grants.dto';
import { QueryRegistrationsDto } from './dto/query-registrations.dto';
import { UpdateAccessGrantStatusDto } from './dto/update-access-grant-status.dto';
import { UpdateRegistrationStatusDto } from './dto/update-registration-status.dto';
import {
  HeardAboutSource,
  RegistrationStatus,
  RegistrationAccessGrantStatus,
} from './registration.enums';
import { PairRegistration } from './pair-registration.entity';
import { RegistrationPayment } from './registration-payment.entity';
import { RegistrationAccessGrant } from './registration-access-grant.entity';
import { Locality } from '../localities/locality.entity';
import { PlayersService } from '../players/players.service';
import { GoogleDrivePhotoStorageService } from './google-drive-photo-storage.service';
import { Tournament } from '../tournaments/tournament.entity';
import { TournamentCategory } from '../tournaments/tournament-category.entity';
import { TournamentStatus } from '../tournaments/tournament.enums';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import { WhatsAppDelivery } from '../whatsapp/whatsapp-delivery.entity';
import { Player } from '../players/player.entity';
import { TournamentPlayerAssignment } from '../players/tournament-player-assignment.entity';
import { ZoneEntry } from '../tournaments/zone-entry.entity';
import { TournamentMatch } from '../tournaments/tournament-match.entity';
import { MatchStatus } from '../tournaments/tournament.enums';
import { removeMatchResultPhoto } from '../tournaments/match-result-photo-storage';
import { UpdateTeamCuilsDto } from './dto/update-team-cuils.dto';
import { normalizeAndValidateCuil } from '../players/cuil';

interface RegistrationFiles {
  paymentProof?: Express.Multer.File;
  playerOnePhoto?: Express.Multer.File;
  playerTwoPhoto?: Express.Multer.File;
  playerThreePhoto?: Express.Multer.File;
}

export interface CompleteTeamRemovalImpact {
  teamName: string;
  accessGrants: number;
  registrations: number;
  players: number;
  retainedPlayers: number;
  payments: number;
  cashIncomeAmount: number;
  zoneAssignments: number;
  affectedMatches: number;
  playedMatches: number;
}

interface CompleteTeamRemovalData {
  impact: CompleteTeamRemovalImpact;
  localityId: number;
  grantIds: number[];
  registrations: PairRegistration[];
  playersToDelete: Player[];
  zoneEntries: ZoneEntry[];
  matches: TournamentMatch[];
  affectedMatchIds: Set<number>;
  affectedZoneIds: Set<number>;
  whatsappMessageIds: string[];
}

@Injectable()
export class RegistrationsService {
  private readonly logger = new Logger(RegistrationsService.name);

  constructor(
    @InjectRepository(PairRegistration)
    private readonly registrationsRepository: Repository<PairRegistration>,
    @InjectRepository(RegistrationAccessGrant)
    private readonly accessGrantsRepository: Repository<RegistrationAccessGrant>,
    @InjectRepository(Locality)
    private readonly localitiesRepository: Repository<Locality>,
    @InjectRepository(Tournament)
    private readonly tournamentsRepository: Repository<Tournament>,
    private readonly playersService: PlayersService,
    private readonly googleDrivePhotos: GoogleDrivePhotoStorageService,
    private readonly whatsAppService: WhatsAppService,
  ) {}

  async createAccessGrant(dto: CreateAccessGrantDto) {
    const token = await this.generateUniqueToken();
    const locality = await this.localitiesRepository.findOne({ where: { id: dto.localityId }, relations: { category: true } });
    if (!locality) throw new NotFoundException('Localidad no encontrada');
    if (!locality.active) {
      throw new BadRequestException('La localidad debe tener una categoria activa para habilitarse');
    }
    const category = locality.category;
    if (!category) throw new BadRequestException('Debe seleccionar una categoria');
    if (!category.active) throw new BadRequestException('La categoria seleccionada no esta activa');
    const tournament = await this.tournamentsRepository.findOneBy({ id: dto.tournamentId });
    if (!tournament) throw new NotFoundException('Torneo no encontrado');
    const categoryEnabled = await this.tournamentsRepository.manager.createQueryBuilder()
      .from('tournament_categories', 'tournamentCategory')
      .where('"tournamentCategory"."tournamentId" = :tournamentId', { tournamentId: tournament.id })
      .andWhere('"tournamentCategory"."categoryId" = :categoryId', { categoryId: category.id })
      .getExists();
    if (!categoryEnabled) {
      throw new BadRequestException('La categoria seleccionada no pertenece al torneo');
    }
    const grant = this.accessGrantsRepository.create({
      token,
      tournamentId: tournament.id,
      tournament,
      localityId: locality.id,
      locality,
      categoryId: category.id,
      category,
      contactName: normalizeOptional(dto.contactName),
      contactEmail: normalizeOptional(dto.contactEmail),
      contactPhone: normalizeOptional(dto.contactPhone),
      notes: normalizeOptional(dto.notes),
      feeWaived: dto.feeWaived ?? false,
      paymentDeferredUntilConfirmed: dto.paymentDeferredUntilConfirmed ?? false,
      status: RegistrationAccessGrantStatus.ACTIVE,
      consumedAt: null,
      whatsappSentAt: null,
    });

    return this.accessGrantsRepository.save(grant);
  }

  async listAccessGrants(query: QueryAccessGrantsDto) {
    const qb = this.accessGrantsRepository.createQueryBuilder('grant').leftJoinAndSelect('grant.category', 'category')
      .leftJoinAndSelect('grant.locality', 'locality')
      .leftJoinAndSelect('grant.tournament', 'tournament')
      .leftJoin('grant.registrations', 'registration')
      .addSelect(['registration.id', 'registration.status', 'registration.feeWaived', 'registration.paymentDeferredUntilConfirmed', 'registration.paymentProofStoredName'])
      .leftJoinAndMapOne('grant.whatsappDelivery', WhatsAppDelivery, 'delivery', 'delivery.messageId = grant.whatsappMessageId');

    if (query.tournamentId) {
      qb.andWhere('grant.tournamentId = :tournamentId', { tournamentId: query.tournamentId });
    }

    if (query.categoryId) {
      qb.andWhere('grant.categoryId = :categoryId', { categoryId: query.categoryId });
    }

    if (query.status) {
      qb.andWhere('grant.status = :status', { status: query.status });
    }

    if (query.search?.trim()) {
      const term = `%${query.search.trim().toLowerCase()}%`;
      qb.andWhere(
        new Brackets((inner) => {
          inner
            .where('LOWER(locality.name) LIKE :term', { term })
            .orWhere('LOWER(locality.provinceName) LIKE :term', { term })
            .orWhere('LOWER(grant.token) LIKE :term', { term })
            .orWhere('LOWER(COALESCE(grant.contactName, \'\')) LIKE :term', { term })
            .orWhere('LOWER(COALESCE(registration.playerOneName, \'\')) LIKE :term', { term })
            .orWhere('LOWER(COALESCE(registration.playerTwoName, \'\')) LIKE :term', { term })
            .orWhere('LOWER(COALESCE(registration.playerThreeName, \'\')) LIKE :term', { term });
        }),
      );
    }

    qb.orderBy('grant.createdAt', 'DESC');

    const grants = await qb.getMany();
    if (!grants.length) return grants;
    const registrations = await this.registrationsRepository.find({
      where: { accessGrantId: In(grants.map((grant) => grant.id)) },
    });
    const registrationByGrant = new Map(registrations.map((registration) => [registration.accessGrantId, registration]));
    const dnis = [...new Set(registrations.flatMap(registrationDnis))];
    const players = dnis.length
      ? await this.registrationsRepository.manager.find(Player, { where: { dni: In(dnis) } })
      : [];
    const playerByDni = new Map(players.map((player) => [player.dni.trim(), player]));
    return grants.map((grant) => {
      const registration = registrationByGrant.get(grant.id);
      const rosterDnis = registration ? registrationDnis(registration) : [];
      return {
        ...grant,
        cuilStatus: {
          completed: rosterDnis.filter((dni) => Boolean(playerByDni.get(dni)?.cuil)).length,
          total: rosterDnis.length,
        },
      };
    });
  }

  async updateAccessGrantStatus(id: number, dto: UpdateAccessGrantStatusDto) {
    const grant = await this.accessGrantsRepository.findOne({ where: { id } });

    if (!grant) {
      throw new NotFoundException('Access grant not found');
    }

    if (dto.status === RegistrationAccessGrantStatus.USED) {
      throw new BadRequestException('El token se marca usado al recibir la inscripción');
    }

    if (grant.status === RegistrationAccessGrantStatus.USED && dto.status !== RegistrationAccessGrantStatus.ACTIVE) {
      throw new BadRequestException('Un token usado solo puede rehabilitarse para rectificar');
    }
    const updated = await this.accessGrantsRepository.update(
      { id, status: grant.status }, { status: dto.status },
    );
    if (!updated.affected) throw new BadRequestException('El token cambió de estado. Actualizá la página');
    return { ...grant, status: dto.status };
  }

  async sendAccessGrantTokenByWhatsApp(id: number, siteUrl: string) {
    const grant = await this.accessGrantsRepository.findOne({ where: { id }, relations: { category: true, locality: true } });

    if (!grant) {
      throw new NotFoundException('Equipo habilitado no encontrado');
    }

    if (!grant.contactPhone) {
      throw new BadRequestException('El token no tiene un telefono de contacto');
    }

    if (grant.status !== RegistrationAccessGrantStatus.ACTIVE) {
      throw new BadRequestException('Solo se pueden enviar tokens activos');
    }

    const contactName = grant.contactName?.trim() || grant.locality.name;
    const result = await this.whatsAppService.sendRegistrationToken(
      grant.contactPhone,
      contactName,
      grant.token,
      grant.locality.name,
      siteUrl,
      grant.category.name,
    );

    const messageId = result.messages?.[0]?.id;
    if (!messageId) throw new BadGatewayException('WhatsApp no confirmo la aceptacion del mensaje');
    const whatsappSentAt = new Date();
    // Update only the send timestamp: the token may have been consumed during the request to Meta.
    await this.accessGrantsRepository.update(id, { whatsappSentAt, whatsappMessageId: messageId });

    return {
      success: true,
      messageId,
      whatsappSentAt,
      contactName,
      contactPhone: grant.contactPhone,
    };
  }

  async getCuilWhatsAppPreview() {
    const audience = await this.loadCuilWhatsAppAudience();
    return {
      pending: audience.eligible.length,
      withoutPhone: audience.withoutPhone,
      complete: audience.complete,
    };
  }

  async sendAccessGrantCuilRequestByWhatsApp(id: number, siteUrl: string) {
    const grant = await this.accessGrantsRepository.findOne({
      where: { id }, relations: { locality: true, category: true },
    });
    if (!grant) throw new NotFoundException('Equipo habilitado no encontrado');
    if (grant.status === RegistrationAccessGrantStatus.REVOKED) {
      throw new BadRequestException('El token del equipo esta revocado');
    }
    if (!grant.contactPhone?.trim()) throw new BadRequestException('El equipo no tiene telefono de contacto');
    const registration = await this.registrationsRepository.findOne({ where: { accessGrantId: grant.id } });
    if (!registration) throw new BadRequestException('El equipo todavia no tiene una inscripcion cargada');
    const dnis = registrationDnis(registration);
    const players = await this.registrationsRepository.manager.find(Player, { where: { dni: In(dnis) } });
    if (dnis.every((dni) => players.find((player) => player.dni.trim() === dni)?.cuil)) {
      throw new BadRequestException('Todos/as los/as jugadores/as de este equipo ya tienen CUIL cargado');
    }
    const contactName = grant.contactName?.trim() || grant.locality.name;
    let result;
    try {
      result = await this.whatsAppService.sendCuilRequest(
        grant.contactPhone, contactName, grant.token, grant.locality.name, grant.category.name, siteUrl,
      );
    } catch (error) {
      // This endpoint is authenticated and is explicitly used to test Meta one
      // recipient at a time. Return Meta's safe API message instead of letting
      // the global 5xx filter replace it with "Internal server error".
      throw new BadRequestException(`WhatsApp no pudo enviar el pedido: ${publicErrorMessage(error)}`);
    }
    const messageId = result.messages?.[0]?.id;
    if (!messageId) throw new BadGatewayException('WhatsApp no confirmo la aceptacion del mensaje');
    return {
      success: true,
      messageId,
      contactName,
      contactPhone: grant.contactPhone,
      teamName: grant.locality.name,
    };
  }

  async sendPendingCuilRequests(siteUrl: string) {
    const audience = await this.loadCuilWhatsAppAudience();
    const failures: { grantId: number; teamName: string; message: string }[] = [];
    let sent = 0;
    const batchSize = 5;
    for (let index = 0; index < audience.eligible.length; index += batchSize) {
      const batch = audience.eligible.slice(index, index + batchSize);
      const results = await Promise.allSettled(batch.map(async ({ grant }) => {
        const contactName = grant.contactName?.trim() || grant.locality.name;
        const result = await this.whatsAppService.sendCuilRequest(
          grant.contactPhone!, contactName, grant.token, grant.locality.name, grant.category.name, siteUrl,
        );
        if (!result.messages?.[0]?.id) throw new BadGatewayException('WhatsApp no confirmo la aceptacion del mensaje');
      }));
      results.forEach((result, resultIndex) => {
        if (result.status === 'fulfilled') sent += 1;
        else failures.push({
          grantId: batch[resultIndex].grant.id,
          teamName: batch[resultIndex].grant.locality.name,
          message: publicErrorMessage(result.reason),
        });
      });
    }
    return {
      pending: audience.eligible.length,
      withoutPhone: audience.withoutPhone,
      complete: audience.complete,
      sent,
      failed: failures.length,
      failures,
    };
  }

  async removeAccessGrant(id: number) {
    const grant = await this.accessGrantsRepository.findOne({ where: { id } });

    if (!grant) {
      throw new NotFoundException('Equipo habilitado no encontrado');
    }

    const registrationsCount = await this.registrationsRepository.count({
      where: { accessGrantId: id },
    });

    if (registrationsCount > 0) {
      throw new BadRequestException('Este equipo tiene una inscripción asociada. Usá “Dar de baja” para revisar el impacto y eliminar todo.');
    }

    await this.accessGrantsRepository.remove(grant);
    return { success: true };
  }

  async getCompleteTeamRemovalImpact(id: number) {
    const data = await this.loadCompleteTeamRemovalData(
      this.registrationsRepository.manager,
      id,
    );
    return data.impact;
  }

  async removeCompleteTeam(id: number) {
    const registrationFiles = new Set<string>();
    const resultPhotos = new Set<string>();
    const impact = await this.registrationsRepository.manager.transaction(async (manager) => {
      const data = await this.loadCompleteTeamRemovalData(manager, id, true);
      const registrationIds = data.registrations.map((registration) => registration.id);

      for (const registration of data.registrations) {
        [
          registration.paymentProofStoredName,
          ...(registration.payments ?? []).map((payment) => payment.storedName),
          registration.playerOnePhotoStoredName,
          registration.playerTwoPhotoStoredName,
          registration.playerThreePhotoStoredName,
        ].forEach((storedName) => { if (storedName) registrationFiles.add(storedName); });
      }

      const removedRegistrationIds = new Set(registrationIds);
      for (const match of data.matches.filter((item) => data.affectedMatchIds.has(item.id))) {
        if (match.resultPhotoStoredName) resultPhotos.add(match.resultPhotoStoredName);
        if (match.resultSourcePhotoStoredName) resultPhotos.add(match.resultSourcePhotoStoredName);
        if (match.resultCleanPhotoStoredName) resultPhotos.add(match.resultCleanPhotoStoredName);
        if (
          (match.homeRegistrationId && removedRegistrationIds.has(match.homeRegistrationId))
          || (match.homeSourceMatchId && data.affectedMatchIds.has(match.homeSourceMatchId))
          || (match.homeQualifierZoneId && data.affectedZoneIds.has(match.homeQualifierZoneId))
        ) match.homeRegistrationId = null;
        if (
          (match.awayRegistrationId && removedRegistrationIds.has(match.awayRegistrationId))
          || (match.awaySourceMatchId && data.affectedMatchIds.has(match.awaySourceMatchId))
          || (match.awayQualifierZoneId && data.affectedZoneIds.has(match.awayQualifierZoneId))
        ) match.awayRegistrationId = null;
        match.homeScore = null;
        match.awayScore = null;
        match.winnerRegistrationId = null;
        match.resultSourcePhotoStoredName = null;
        match.resultPhotoStoredName = null;
        match.resultCleanPhotoStoredName = null;
        match.resultPhotoOriginalName = null;
        match.resultPhotoMimeType = null;
        match.resultPhotoSize = null;
        match.resultSubmittedById = null;
        match.resultSubmittedAt = null;
        match.status = match.homeRegistrationId && match.awayRegistrationId
          ? MatchStatus.READY
          : MatchStatus.PENDING;
      }

      const affectedMatches = data.matches.filter((item) => data.affectedMatchIds.has(item.id));
      if (affectedMatches.length) await manager.save(TournamentMatch, affectedMatches);
      if (data.zoneEntries.length) await manager.delete(ZoneEntry, { id: In(data.zoneEntries.map((entry) => entry.id)) });
      if (registrationIds.length) await manager.delete(PairRegistration, { id: In(registrationIds) });
      if (data.whatsappMessageIds.length) await manager.delete(WhatsAppDelivery, { messageId: In(data.whatsappMessageIds) });
      if (data.grantIds.length) await manager.delete(RegistrationAccessGrant, { id: In(data.grantIds) });
      if (data.playersToDelete.length) await manager.delete(Player, { id: In(data.playersToDelete.map((player) => player.id)) });
      await manager.delete(Locality, { id: data.localityId });
      return data.impact;
    });

    registrationFiles.forEach((storedName) => this.cleanupStoredPaymentProof(storedName));
    const photoResults = await Promise.allSettled([...resultPhotos].map((storedName) => removeMatchResultPhoto(storedName)));
    if (photoResults.some((result) => result.status === 'rejected')) {
      this.logger.warn(`El equipo ${impact.teamName} fue eliminado, pero no se pudieron borrar todas las fotos de resultados.`);
    }
    return { success: true, ...impact };
  }

  async removeDraftTournament(id: number) {
    const registrationFiles = new Set<string>();
    const resultPhotos = new Set<string>();
    const result = await this.registrationsRepository.manager.transaction(async (manager) => {
      const tournament = await manager.findOne(Tournament, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!tournament) throw new NotFoundException('Torneo no encontrado');
      if (tournament.status !== TournamentStatus.DRAFT) {
        throw new BadRequestException('Solo se puede eliminar un torneo en Borrador. Cambia primero su estado para evitar borrar una edicion activa o historica por error.');
      }
      const grants = await manager.find(RegistrationAccessGrant, {
        where: { tournamentId: id }, relations: { registrations: { payments: true } },
      });
      const registrations = grants.flatMap((grant) => grant.registrations ?? []);
      const registrationIds = registrations.map((registration) => registration.id);
      const candidateDnis = [...new Set(registrations.flatMap(registrationDnis))];
      const candidatePlayers = candidateDnis.length ? await manager.find(Player, { where: { dni: In(candidateDnis) } }) : [];
      const otherAssignments = candidatePlayers.length ? await manager.find(TournamentPlayerAssignment, {
        where: { tournamentId: Not(id), playerId: In(candidatePlayers.map((player) => player.id)) },
      }) : [];
      const assignedElsewhere = new Set(otherAssignments.map((assignment) => assignment.playerId));
      const otherRegistrations = (await manager.find(PairRegistration)).filter((registration) => !registrationIds.includes(registration.id));
      const playersToDelete = candidatePlayers.filter((player) => player.createdAt >= tournament.createdAt
        && !assignedElsewhere.has(player.id)
        && !otherRegistrations.some((registration) => registrationDnis(registration).includes(player.dni.trim())));
      for (const registration of registrations) {
        [
          registration.paymentProofStoredName,
          ...(registration.payments ?? []).map((payment) => payment.storedName),
          registration.playerOnePhotoStoredName,
          registration.playerTwoPhotoStoredName,
          registration.playerThreePhotoStoredName,
        ].forEach((storedName) => { if (storedName) registrationFiles.add(storedName); });
      }
      const matches = await manager.getRepository(TournamentMatch).createQueryBuilder('match')
        .leftJoin('match.scheduleSlot', 'scheduleSlot')
        .leftJoin('match.zone', 'zone')
        .leftJoin('zone.tournamentCategory', 'tournamentCategory')
        .where('scheduleSlot.tournamentId = :id OR tournamentCategory.tournamentId = :id', { id })
        .getMany();
      for (const match of matches) {
        [match.resultSourcePhotoStoredName, match.resultPhotoStoredName, match.resultCleanPhotoStoredName]
          .forEach((storedName) => { if (storedName) resultPhotos.add(storedName); });
      }
      const grantIds = grants.map((grant) => grant.id);
      if (matches.length) await manager.delete(TournamentMatch, { id: In(matches.map((match) => match.id)) });
      await manager.delete(TournamentCategory, { tournamentId: id });
      if (registrationIds.length) await manager.delete(PairRegistration, { id: In(registrationIds) });
      const whatsappMessageIds = grants.flatMap((grant) => grant.whatsappMessageId ? [grant.whatsappMessageId] : []);
      if (whatsappMessageIds.length) await manager.delete(WhatsAppDelivery, { messageId: In(whatsappMessageIds) });
      if (grantIds.length) await manager.delete(RegistrationAccessGrant, { id: In(grantIds) });
      await manager.delete(Tournament, { id });
      if (playersToDelete.length) await manager.delete(Player, { id: In(playersToDelete.map((player) => player.id)) });
      return { success: true as const, teams: grantIds.length, registrations: registrationIds.length, players: playersToDelete.length };
    });
    registrationFiles.forEach((storedName) => this.cleanupStoredPaymentProof(storedName));
    const photoResults = await Promise.allSettled([...resultPhotos].map((storedName) => removeMatchResultPhoto(storedName)));
    if (photoResults.some((item) => item.status === 'rejected')) {
      this.logger.warn(`El torneo ${id} fue eliminado, pero no se pudieron borrar todas las fotos de resultados.`);
    }
    return result;
  }

  async getPublicAccessGrant(token: string) {
    const grant = await this.findAccessGrantByToken(token);
    // Only an explicitly reopened token may expose the previously submitted form.
    const registration = grant.status === RegistrationAccessGrantStatus.ACTIVE
      ? await this.registrationsRepository.findOne({ where: { accessGrantId: grant.id }, relations: { payments: true } })
      : null;

    return {
      id: grant.id,
      token: grant.token,
      categoryId: grant.categoryId,
      category: grant.category,
      localityId: grant.localityId,
      locality: grant.locality,
      contactName: grant.contactName,
      contactEmail: grant.contactEmail,
      contactPhone: grant.contactPhone,
      feeWaived: registration?.feeWaived ?? grant.feeWaived,
      paymentDeferredUntilConfirmed: registration?.paymentDeferredUntilConfirmed ?? grant.paymentDeferredUntilConfirmed,
      status: grant.status,
      enabled: grant.status === RegistrationAccessGrantStatus.ACTIVE,
      registration: registration ? publicRegistrationDraft(registration) : null,
    };
  }

  async getPublicPlayerByDni(token: string, dni: string) {
    const grant = await this.findAccessGrantByToken(token);
    if (grant.status !== RegistrationAccessGrantStatus.ACTIVE) {
      throw new BadRequestException('Este token no esta habilitado para cargar una inscripcion');
    }
    const normalizedDni = normalizeDocumentNumber(dni);
    if (normalizedDni.length < 6) throw new BadRequestException('Ingresa un numero de documento valido');
    const player = await this.registrationsRepository.manager.findOne(Player, { where: { dni: normalizedDocumentWhere(normalizedDni) } });
    if (!player) return { found: false, dni: normalizedDni };
    return {
      found: true,
      player: {
        id: player.id,
        fullName: player.fullName,
        dni: player.dni,
        sex: player.sex,
        country: player.country || 'Argentina',
        cuil: player.cuil,
        birthDate: player.birthDate,
        phone: player.phone,
        instagram: player.instagram,
        shirtSize: player.shirtSize,
      },
    };
  }

  async getPublicCuilRoster(token: string) {
    const grant = await this.findAccessGrantByToken(token);
    if (grant.status === RegistrationAccessGrantStatus.REVOKED) {
      throw new BadRequestException('Este enlace ya no se encuentra habilitado');
    }
    const registration = await this.registrationsRepository.findOne({ where: { accessGrantId: grant.id } });
    if (!registration) throw new BadRequestException('El equipo todavia no tiene una inscripcion cargada');
    const dnis = registrationDnis(registration);
    const players = await this.registrationsRepository.manager.find(Player, { where: { dni: In(dnis) } });
    const playerByDni = new Map(players.map((player) => [player.dni.trim(), player]));
    const roster = dnis.map((dni) => playerByDni.get(dni));
    if (roster.some((player) => !player)) throw new BadRequestException('No se pudo encontrar la nomina completa del equipo');
    return {
      teamName: grant.locality.name,
      categoryName: grant.category.name,
      players: roster.map((player) => ({
        id: player!.id,
        fullName: player!.fullName,
        maskedDni: maskDni(player!.dni),
        completed: Boolean(player!.cuil),
        cuilLastDigits: player!.cuil?.slice(-3) ?? null,
      })),
    };
  }

  async updatePublicCuilRoster(token: string, dto: UpdateTeamCuilsDto) {
    await this.registrationsRepository.manager.transaction(async (manager) => {
      const grant = await manager.findOne(RegistrationAccessGrant, {
        where: { token: token.trim().toUpperCase() }, lock: { mode: 'pessimistic_write' },
      });
      if (!grant || grant.status === RegistrationAccessGrantStatus.REVOKED) {
        throw new BadRequestException('Este enlace ya no se encuentra habilitado');
      }
      const registration = await manager.findOne(PairRegistration, { where: { accessGrantId: grant.id } });
      if (!registration) throw new BadRequestException('El equipo todavia no tiene una inscripcion cargada');
      const rosterDnis = registrationDnis(registration);
      const players = await manager.find(Player, { where: { dni: In(rosterDnis) } });
      const allowedIds = new Set(players.map((player) => player.id));
      const submittedIds = new Set(dto.players.map((player) => player.playerId));
      if (players.length !== rosterDnis.length || submittedIds.size !== players.length
        || dto.players.some((player) => !allowedIds.has(player.playerId))) {
        throw new BadRequestException('La nomina enviada no coincide con el equipo');
      }
      for (const submitted of dto.players) {
        const player = players.find((candidate) => candidate.id === submitted.playerId)!;
        if (!submitted.cuil.trim()) {
          if (!player.cuil) throw new BadRequestException(`Falta completar el CUIL de ${player.fullName}`);
          continue;
        }
        const cuil = normalizeAndValidateCuil(submitted.cuil, player.dni);
        const assigned = await manager.findOne(Player, { where: { cuil } });
        if (assigned && assigned.id !== player.id) throw new BadRequestException('Ese CUIL ya esta asignado a otro/a jugador/a');
        player.cuil = cuil;
        await manager.save(Player, player);
      }
    });
    return { success: true };
  }

  async createPublic(dto: CreatePublicRegistrationDto, files: RegistrationFiles = {}) {
    const playerOneAgreementDetails = normalizeOptional(dto.playerOneCommercialAgreementDetails);
    const playerTwoAgreementDetails = normalizeOptional(dto.playerTwoCommercialAgreementDetails);
    const playerThreeAgreementDetails = normalizeOptional(dto.playerThreeCommercialAgreementDetails);
    ensurePaymentProofDir();
    const { paymentProof, playerOnePhoto, playerTwoPhoto, playerThreePhoto } = files;
    const replacedFiles: string[] = [];
    let drivePhotos: { playerOne?: string | null; playerTwo?: string | null; playerThree?: string | null } = {};
    let correcting = false;
    let saved: PairRegistration;
    try {
      saved = await this.registrationsRepository.manager.transaction(async (manager) => {
        const grant = await manager.findOne(RegistrationAccessGrant, {
          where: { token: dto.accessToken.trim().toUpperCase() },
          lock: { mode: 'pessimistic_write' },
        });
        if (!grant || grant.status !== RegistrationAccessGrantStatus.ACTIVE) {
          throw new BadRequestException('Token no disponible para enviar la inscripcion');
        }
        // Lock only the token row. PostgreSQL cannot apply FOR UPDATE to the
        // nullable side of the LEFT JOIN generated by TypeORM for relations.
        const locality = await manager.findOneBy(Locality, { id: grant.localityId });
        if (!locality) throw new BadRequestException('El equipo asociado al token ya no esta disponible');
        const existing = await manager.findOne(PairRegistration, {
          where: { accessGrantId: grant.id }, lock: { mode: 'pessimistic_write' },
        });
        correcting = Boolean(existing);
        const payments = existing ? await manager.find(RegistrationPayment, { where: { registrationId: existing.id } }) : [];
        const rosterSize = dto.playerThreeName?.trim() ? 3 : 2;
        const previousSize = existing?.playerThreeName?.trim() ? 3 : 2;
        const coveredRoster = Math.max(previousSize, ...payments.filter((payment) => payment.amount > 0).map((payment) => payment.rosterSize));
        const feeWaived = existing?.feeWaived ?? grant.feeWaived;
        const deferred = existing?.paymentDeferredUntilConfirmed ?? grant.paymentDeferredUntilConfirmed;
        const additionalPlayers = existing && !feeWaived ? Math.max(0, rosterSize - coveredRoster) : 0;
        if (additionalPlayers && !paymentProof) throw new BadRequestException('Debe adjuntar un nuevo comprobante por el/la suplente agregado/a');
        if (!dto.tournamentAvailabilityConfirmed) {
          throw new BadRequestException('Debe confirmar disponibilidad para las fechas del torneo');
        }

        if (dto.heardAboutSource === HeardAboutSource.OTHER && !dto.heardAboutOtherText?.trim()) {
          throw new BadRequestException('Debe indicar como se entero del evento');
        }

        if (!feeWaived && !deferred && !paymentProof && !existing?.paymentProofStoredName) {
          throw new BadRequestException('Debe adjuntar el comprobante de pago');
        }

        const submittedDnis = [dto.playerOneDni, dto.playerTwoDni, dto.playerThreeName?.trim() ? dto.playerThreeDni : null]
          .map((value) => value ? normalizeDocumentNumber(value) : null).filter(Boolean);
        if (new Set(submittedDnis).size !== submittedDnis.length) throw new BadRequestException('Los/as jugadores/as deben tener DNI diferentes');
        const identities = await this.validateSubmittedPlayerIdentities(manager, dto);
        if (playerThreePhoto && !dto.playerThreeName?.trim()) throw new BadRequestException('Debe completar los datos de la suplente antes de adjuntar su foto');
        drivePhotos = await this.uploadPlayerPhotos(files, dto);
        const grantTournament = grant.tournamentId ? await this.tournamentsRepository.findOneBy({ id: grant.tournamentId }) : null;
        const registration = this.registrationsRepository.create({
          ...existing,
          accessGrantId: grant.id,
          categoryId: grant.categoryId,
          localityId: grant.localityId,
          locality,
          heardAboutSource: dto.heardAboutSource,
          heardAboutOtherText: normalizeOptional(dto.heardAboutOtherText),
          tournamentAvailabilityConfirmed: dto.tournamentAvailabilityConfirmed,
          representingText: dto.representingText.trim(),
          contactEmail: normalizeOptional(dto.contactEmail),
          feeWaived: existing?.feeWaived ?? grant.feeWaived,
          feePerPlayer: existing?.feePerPlayer ?? grantTournament?.feePerPlayer ?? 15000,
          paymentDeferredUntilConfirmed: existing?.paymentDeferredUntilConfirmed ?? grant.paymentDeferredUntilConfirmed,
          playerOneName: dto.playerOneName.trim(),
          playerOneSex: dto.playerOneSex,
          playerOneDni: identities.playerOne.dni,
          playerOneCountry: identities.playerOne.country,
          playerOneCuil: identities.playerOne.cuil,
          playerOneBirthDate: dto.playerOneBirthDate,
          playerOnePhone: dto.playerOnePhone.trim(),
          playerOneInstagram: normalizeOptional(dto.playerOneInstagram),
          playerOneShirtSize: dto.playerOneShirtSize,
          playerOneHasCommercialAgreement: Boolean(dto.playerOneHasCommercialAgreement && playerOneAgreementDetails),
          playerOneCommercialAgreementDetails: dto.playerOneHasCommercialAgreement ? playerOneAgreementDetails : null,
          playerOnePhotoStoredName: drivePhotos.playerOne ?? playerOnePhoto?.filename ?? existing?.playerOnePhotoStoredName ?? null,
          playerOnePhotoOriginalName: playerOnePhoto?.originalname ?? existing?.playerOnePhotoOriginalName ?? null,
          playerOnePhotoMimeType: playerOnePhoto?.mimetype ?? existing?.playerOnePhotoMimeType ?? null,
          playerOnePhotoSizeBytes: playerOnePhoto?.size ?? existing?.playerOnePhotoSizeBytes ?? null,
          playerTwoName: dto.playerTwoName.trim(),
          playerTwoSex: dto.playerTwoSex,
          playerTwoDni: identities.playerTwo.dni,
          playerTwoCountry: identities.playerTwo.country,
          playerTwoCuil: identities.playerTwo.cuil,
          playerTwoBirthDate: dto.playerTwoBirthDate,
          playerTwoPhone: dto.playerTwoPhone.trim(),
          playerTwoInstagram: normalizeOptional(dto.playerTwoInstagram),
          playerTwoShirtSize: dto.playerTwoShirtSize,
          playerTwoHasCommercialAgreement: Boolean(dto.playerTwoHasCommercialAgreement && playerTwoAgreementDetails),
          playerTwoCommercialAgreementDetails: dto.playerTwoHasCommercialAgreement ? playerTwoAgreementDetails : null,
          playerTwoPhotoStoredName: drivePhotos.playerTwo ?? playerTwoPhoto?.filename ?? existing?.playerTwoPhotoStoredName ?? null,
          playerTwoPhotoOriginalName: playerTwoPhoto?.originalname ?? existing?.playerTwoPhotoOriginalName ?? null,
          playerTwoPhotoMimeType: playerTwoPhoto?.mimetype ?? existing?.playerTwoPhotoMimeType ?? null,
          playerTwoPhotoSizeBytes: playerTwoPhoto?.size ?? existing?.playerTwoPhotoSizeBytes ?? null,
          playerThreeName: normalizeOptional(dto.playerThreeName),
          playerThreeSex: dto.playerThreeName?.trim() ? dto.playerThreeSex ?? null : null,
          playerThreeDni: identities.playerThree?.dni ?? null,
          playerThreeCountry: identities.playerThree?.country ?? null,
          playerThreeCuil: identities.playerThree?.cuil ?? null,
          playerThreeBirthDate: normalizeOptional(dto.playerThreeBirthDate),
          playerThreePhone: normalizeOptional(dto.playerThreePhone),
          playerThreeInstagram: normalizeOptional(dto.playerThreeInstagram),
          playerThreeShirtSize: dto.playerThreeName?.trim() ? dto.playerThreeShirtSize ?? null : null,
          playerThreeHasCommercialAgreement: Boolean(dto.playerThreeHasCommercialAgreement && playerThreeAgreementDetails),
          playerThreeCommercialAgreementDetails: dto.playerThreeHasCommercialAgreement ? playerThreeAgreementDetails : null,
          playerThreePhotoStoredName: drivePhotos.playerThree ?? playerThreePhoto?.filename ?? existing?.playerThreePhotoStoredName ?? null,
          playerThreePhotoOriginalName: playerThreePhoto?.originalname ?? existing?.playerThreePhotoOriginalName ?? null,
          playerThreePhotoMimeType: playerThreePhoto?.mimetype ?? existing?.playerThreePhotoMimeType ?? null,
          playerThreePhotoSizeBytes: playerThreePhoto?.size ?? existing?.playerThreePhotoSizeBytes ?? null,
          paymentProofStoredName: existing?.paymentProofStoredName ?? paymentProof?.filename ?? null,
          paymentProofOriginalName: existing?.paymentProofOriginalName ?? paymentProof?.originalname ?? null,
          paymentProofMimeType: existing?.paymentProofMimeType ?? paymentProof?.mimetype ?? null,
          paymentProofSizeBytes: existing?.paymentProofSizeBytes ?? paymentProof?.size ?? null,
          status: existing?.status ?? (grant.paymentDeferredUntilConfirmed ? RegistrationStatus.WAITLIST : RegistrationStatus.RECEIVED),
          adminNotes: existing?.adminNotes ?? null,
        });

        if (!registration.playerThreeName) {
          registration.playerThreeDni = null;
          registration.playerThreeSex = null;
          registration.playerThreeCountry = null;
          registration.playerThreeCuil = null;
          registration.playerThreeBirthDate = null;
          registration.playerThreePhone = null;
          registration.playerThreeInstagram = null;
          registration.playerThreeHasCommercialAgreement = false;
          registration.playerThreeCommercialAgreementDetails = null;
          registration.playerThreePhotoStoredName = null;
          registration.playerThreePhotoOriginalName = null;
          registration.playerThreePhotoMimeType = null;
          registration.playerThreePhotoSizeBytes = null;
        }
        for (const field of ['paymentProofStoredName', 'playerOnePhotoStoredName', 'playerTwoPhotoStoredName', 'playerThreePhotoStoredName'] as const) {
          if (existing?.[field] && existing[field] !== registration[field]) replacedFiles.push(existing[field]!);
        }
        await manager.update(RegistrationAccessGrant, { id: grant.id },
          { status: RegistrationAccessGrantStatus.USED, consumedAt: new Date() });
        const result = await manager.save(PairRegistration, registration);
        if (paymentProof) {
          const players = feeWaived ? 0 : additionalPlayers || (!existing?.paymentProofStoredName ? rosterSize : 0);
          await manager.save(RegistrationPayment, manager.create(RegistrationPayment, {
            registrationId: result.id, kind: additionalPlayers ? 'ADDITIONAL' : existing?.paymentProofStoredName ? 'REPLACEMENT' : 'INITIAL',
            players, rosterSize, amount: players * result.feePerPlayer,
            storedName: paymentProof.filename, originalName: paymentProof.originalname,
            mimeType: paymentProof.mimetype, sizeBytes: paymentProof.size,
          }));
        }
        if (existing) await this.playersService.syncRegistrationPlayers(result, { manager, previous: existing });
        return result;
      });
    } catch (error) {
      this.cleanupUploadedFiles(files);
      for (const storedName of Object.values(drivePhotos)) if (storedName) this.cleanupStoredPaymentProof(storedName);
      throw error;
    }
    replacedFiles.forEach((storedName) => this.cleanupStoredPaymentProof(storedName));
    try {
      if (!correcting) await this.playersService.syncRegistrationPlayers(saved);
    } catch {
      // The players list retries this synchronization from the saved registrations.
      this.logger.warn(`Inscripcion ${saved.id} recibida; sincronizacion de jugadores/as pendiente`);
    }

    return {
      id: saved.id,
      status: saved.status,
      message: correcting ? 'Inscripci\u00f3n actualizada con \u00e9xito.' : 'Inscripci\u00f3n realizada con \u00e9xito.',
    };
  }

  private async validateSubmittedPlayerIdentities(manager: EntityManager, dto: CreatePublicRegistrationDto) {
    const submitted = [
      { prefix: 'playerOne' as const, id: dto.playerOneId, dni: dto.playerOneDni, country: dto.playerOneCountry, cuil: dto.playerOneCuil },
      { prefix: 'playerTwo' as const, id: dto.playerTwoId, dni: dto.playerTwoDni, country: dto.playerTwoCountry, cuil: dto.playerTwoCuil },
      dto.playerThreeName?.trim() && dto.playerThreeDni
        ? { prefix: 'playerThree' as const, id: dto.playerThreeId, dni: dto.playerThreeDni, country: dto.playerThreeCountry ?? '', cuil: dto.playerThreeCuil }
        : null,
    ];
    const result: Partial<Record<'playerOne' | 'playerTwo' | 'playerThree', { dni: string; country: string; cuil: string | null }>> = {};
    for (const item of submitted) {
      if (!item) continue;
      const dni = normalizeDocumentNumber(item.dni);
      const country = item.country.trim();
      if (!country) throw new BadRequestException(`Falta indicar el pais de ${item.prefix}`);
      let player = item.id ? await manager.findOneBy(Player, { id: item.id }) : null;
      if (item.id && (!player || normalizeDocumentNumber(player.dni) !== dni)) {
        throw new BadRequestException('El DNI de un jugador/a reconocido/a no se puede modificar');
      }
      player ??= await manager.findOne(Player, { where: { dni: normalizedDocumentWhere(dni) } });
      if (isArgentina(country) && !item.cuil?.trim()) {
        throw new BadRequestException(`El CUIL es obligatorio para ${player?.fullName ?? dni}`);
      }
      const submittedCuil = item.cuil?.trim() ? normalizeAndValidateCuil(item.cuil, dni) : null;
      if (player?.cuil && submittedCuil !== player.cuil) {
        throw new BadRequestException(`El CUIL de ${player.fullName} no se puede modificar`);
      }
      const cuil = player?.cuil ?? submittedCuil;
      if (cuil) {
        const assigned = await manager.findOne(Player, { where: { cuil } });
        if (assigned && assigned.id !== player?.id) throw new BadRequestException('Ese CUIL ya esta asignado a otro/a jugador/a');
      }
      result[item.prefix] = { dni, country, cuil };
    }
    return result as Record<'playerOne' | 'playerTwo', { dni: string; country: string; cuil: string | null }>
      & { playerThree?: { dni: string; country: string; cuil: string | null } };
  }

  async list(query: QueryRegistrationsDto) {
    const qb = this.registrationsRepository.createQueryBuilder('registration').leftJoinAndSelect('registration.category', 'category').leftJoinAndSelect('registration.locality', 'locality').leftJoinAndSelect('registration.accessGrant', 'accessGrant').leftJoinAndSelect('accessGrant.tournament', 'tournament').leftJoinAndSelect('registration.payments', 'payments');

    if (query.tournamentId) {
      qb.andWhere('accessGrant.tournamentId = :tournamentId', { tournamentId: query.tournamentId });
    }

    if (query.categoryId) {
      qb.andWhere('registration.categoryId = :categoryId', { categoryId: query.categoryId });
    }

    if (query.status) {
      qb.andWhere('registration.status = :status', { status: query.status });
    }

    if (query.search?.trim()) {
      const term = `%${query.search.trim().toLowerCase()}%`;
      qb.andWhere(
        new Brackets((inner) => {
          inner
            .where('LOWER(registration.playerOneName) LIKE :term', { term })
            .orWhere('LOWER(registration.playerTwoName) LIKE :term', { term })
            .orWhere('LOWER(locality.name) LIKE :term', { term })
            .orWhere('LOWER(COALESCE(registration.playerThreeName, \'\')) LIKE :term', { term })
            .orWhere('LOWER(accessGrant.token) LIKE :term', { term });
        }),
      );
    }

    qb.orderBy('registration.createdAt', 'DESC');

    return qb.getMany();
  }

  async getById(id: number) {
    const registration = await this.registrationsRepository.findOne({
      where: { id },
      relations: {
        accessGrant: true,
        category: true,
        locality: true,
        payments: true,
      },
    });

    if (!registration) {
      throw new NotFoundException('Registration not found');
    }

    return registration;
  }

  async updateStatus(id: number, dto: UpdateRegistrationStatusDto) {
    const current = await this.getById(id);
    await this.registrationsRepository.manager.transaction(async (manager) => {
      // Same lock order as public corrections: grant, then registration.
      const grant = await manager.findOne(RegistrationAccessGrant, {
        where: { id: current.accessGrantId }, lock: { mode: 'pessimistic_write' },
      });
      const registration = await manager.findOne(PairRegistration, {
        where: { id }, lock: { mode: 'pessimistic_write' },
      });
      if (!grant || !registration) throw new NotFoundException('Registration not found');
      await manager.update(PairRegistration, { id }, {
        status: dto.status,
        feeWaived: dto.feeWaived ?? registration.feeWaived,
        adminNotes: dto.adminNotes === undefined ? registration.adminNotes : dto.adminNotes.trim() || null,
      });
      if (dto.feeWaived !== undefined && dto.feeWaived !== grant.feeWaived) {
        await manager.update(RegistrationAccessGrant, { id: grant.id }, { feeWaived: dto.feeWaived });
      }
      if (dto.status === RegistrationStatus.CONFIRMED) {
        await manager.update(RegistrationAccessGrant, { id: grant.id }, {
          status: RegistrationAccessGrantStatus.USED,
          consumedAt: grant.consumedAt ?? registration.createdAt,
        });
      }
    });
    return this.getById(id);
  }

  async remove(id: number) {
    const registration = await this.getById(id);

    try {
      await this.registrationsRepository.manager.transaction(async (manager) => {
        await manager.remove(PairRegistration, registration);
        await manager.update(
          RegistrationAccessGrant,
          { id: registration.accessGrantId },
          {
            status: RegistrationAccessGrantStatus.ACTIVE,
            consumedAt: null,
          },
        );
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new BadRequestException(
          'Este registro tiene zonas o partidos asignados. Usá “Dar de baja equipo” para revisar el impacto y eliminar todo.',
        );
      }
      throw error;
    }

    new Set([registration.paymentProofStoredName, ...(registration.payments ?? []).map((payment) => payment.storedName), registration.playerOnePhotoStoredName, registration.playerTwoPhotoStoredName, registration.playerThreePhotoStoredName]).forEach((storedName) => {
      if (storedName) this.cleanupStoredPaymentProof(storedName);
    });

    return { success: true };
  }

  async getPaymentProof(id: number, paymentId?: number) {
    const registration = await this.getById(id);
    if (paymentId !== undefined) {
      const payment = registration.payments.find((item) => item.id === paymentId);
      if (!payment) throw new NotFoundException('Comprobante no encontrado en esta inscripción');
      const path = join(ensurePaymentProofDir(), payment.storedName);
      if (!existsSync(path)) throw new NotFoundException('Archivo de comprobante no encontrado');
      return { stream: new StreamableFile(createReadStream(path)), filename: payment.originalName, contentType: payment.mimeType };
    }
    if (
      !registration.paymentProofStoredName ||
      !registration.paymentProofOriginalName ||
      !registration.paymentProofMimeType
    ) {
      if (registration.paymentDeferredUntilConfirmed) {
        throw new NotFoundException('Esta inscripcion esta en lista de espera. El comprobante se solicitara al confirmarla.');
      }
      throw new NotFoundException('Esta inscripcion no tiene comprobante porque fue bonificada');
    }
    const storedName = registration.paymentProofStoredName;
    const originalName = registration.paymentProofOriginalName;
    const contentType = registration.paymentProofMimeType;
    const filePath = join(ensurePaymentProofDir(), storedName);

    if (!existsSync(filePath)) {
      throw new NotFoundException('Payment proof file not found');
    }

    return {
      stream: new StreamableFile(createReadStream(filePath)),
      filename: originalName,
      contentType,
    };
  }

  private async findAccessGrantByToken(token: string) {
    const normalizedToken = token.trim().toUpperCase();
    const grant = await this.accessGrantsRepository.findOne({
      where: { token: normalizedToken },
      relations: { category: true, locality: true },
    });

    if (!grant) {
      throw new NotFoundException('Token invalido');
    }

    return grant;
  }

  private async generateUniqueToken() {
    while (true) {
      const token = buildToken();
      const existing = await this.accessGrantsRepository.findOne({ where: { token } });

      if (!existing) {
        return token;
      }
    }
  }

  private cleanupUploadedFiles(files: RegistrationFiles) {
    Object.values(files).forEach((file) => {
      if (!file?.path) return;
      try { unlinkSync(file.path); } catch { return; }
    });
  }

  private cleanupStoredPaymentProof(storedName: string) {
    if (storedName.startsWith('drive:')) { void this.googleDrivePhotos.remove(storedName); return; }
    try {
      unlinkSync(join(ensurePaymentProofDir(), storedName));
    } catch {
      return;
    }
  }

  private async loadCompleteTeamRemovalData(
    manager: EntityManager,
    accessGrantId: number,
    lock = false,
  ): Promise<CompleteTeamRemovalData> {
    const grant = await manager.findOne(RegistrationAccessGrant, {
      where: { id: accessGrantId },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
    if (!grant) throw new NotFoundException('Equipo habilitado no encontrado');
    const locality = await manager.findOneBy(Locality, { id: grant.localityId });
    if (!locality) throw new NotFoundException('Equipo no encontrado');

    const grants = await manager.find(RegistrationAccessGrant, { where: { localityId: locality.id } });
    const registrations = await manager.find(PairRegistration, {
      where: { localityId: locality.id },
      relations: { payments: true },
    });
    const registrationIds = registrations.map((registration) => registration.id);
    const assignments = await manager.find(TournamentPlayerAssignment, {
      where: { localityId: locality.id }, relations: { player: true },
    });
    const players = [...new Map(assignments.map((assignment) => [assignment.playerId, assignment.player])).values()];
    const otherAssignments = players.length
      ? await manager.createQueryBuilder(TournamentPlayerAssignment, 'assignment')
        .where('assignment.playerId IN (:...playerIds)', { playerIds: players.map((player) => player.id) })
        .andWhere('assignment.localityId <> :localityId', { localityId: locality.id })
        .getMany()
      : [];
    const assignedElsewhere = new Set(otherAssignments.map((assignment) => assignment.playerId));
    const allRegistrations = await manager.find(PairRegistration);
    const otherRegistrations = allRegistrations.filter((registration) => !registrationIds.includes(registration.id));
    const usedElsewhere = (dni: string) => otherRegistrations.some((registration) => [
      registration.playerOneDni,
      registration.playerTwoDni,
      registration.playerThreeDni,
    ].some((value) => value?.trim() === dni.trim()));
    const playersToDelete = players.filter((player) => !usedElsewhere(player.dni) && !assignedElsewhere.has(player.id));
    const zoneEntries = registrationIds.length
      ? await manager.find(ZoneEntry, { where: { registrationId: In(registrationIds) } })
      : [];
    const affectedZoneIds = new Set(zoneEntries.map((entry) => entry.zoneId));
    const matches = await manager.find(TournamentMatch);
    const affectedMatchIds = collectAffectedMatchIds(
      matches,
      new Set(registrationIds),
      affectedZoneIds,
    );
    const affectedMatches = matches.filter((match) => affectedMatchIds.has(match.id));
    const payments = registrations.flatMap((registration) => registration.payments ?? []);
    return {
      impact: {
        teamName: locality.name,
        accessGrants: grants.length,
        registrations: registrations.length,
        players: playersToDelete.length,
        retainedPlayers: players.length - playersToDelete.length,
        payments: payments.length,
        cashIncomeAmount: registrations.reduce((total, registration) => total + (registration.feeWaived
          ? 0
          : (registration.payments ?? []).reduce((subtotal, payment) => subtotal + Math.max(0, payment.amount), 0)), 0),
        zoneAssignments: zoneEntries.length,
        affectedMatches: affectedMatches.length,
        playedMatches: affectedMatches.filter((match) => match.status === MatchStatus.PLAYED).length,
      },
      localityId: locality.id,
      grantIds: grants.map((item) => item.id),
      registrations,
      playersToDelete,
      zoneEntries,
      matches,
      affectedMatchIds,
      affectedZoneIds,
      whatsappMessageIds: grants.flatMap((item) => item.whatsappMessageId ? [item.whatsappMessageId] : []),
    };
  }

  private async loadCuilWhatsAppAudience() {
    const registrations = await this.registrationsRepository.find({
      relations: { accessGrant: { locality: true, category: true } },
    });
    const dnis = [...new Set(registrations.flatMap(registrationDnis))];
    const players = dnis.length
      ? await this.registrationsRepository.manager.find(Player, { where: { dni: In(dnis) } })
      : [];
    const playerByDni = new Map(players.map((player) => [player.dni.trim(), player]));
    const eligible = new Map<number, { grant: RegistrationAccessGrant; missingPlayers: number }>();
    let withoutPhone = 0;
    let complete = 0;

    for (const registration of registrations) {
      const grant = registration.accessGrant;
      if (!grant || grant.status === RegistrationAccessGrantStatus.REVOKED) continue;
      const missingPlayers = registrationDnis(registration)
        .filter((dni) => !playerByDni.get(dni)?.cuil).length;
      if (!missingPlayers) {
        complete += 1;
        continue;
      }
      if (!grant.contactPhone?.trim()) {
        withoutPhone += 1;
        continue;
      }
      eligible.set(grant.id, { grant, missingPlayers });
    }
    return { eligible: [...eligible.values()], withoutPhone, complete };
  }

  private async uploadPlayerPhotos(files: RegistrationFiles, dto: CreatePublicRegistrationDto) {
    if (!this.googleDrivePhotos.enabled()) return {};
    try {
      const tournament = await this.tournamentsRepository.findOne({ where: { status: TournamentStatus.ACTIVE }, order: { startsAt: 'ASC', id: 'ASC' } });
      if (!tournament) throw new BadRequestException('No hay un torneo activo para asignar las fotos en Google Drive');
      const folderName = `${tournament.name}${tournament.startsAt ? ` - ${tournament.startsAt}` : ''}`;
      const tournamentFolderId = await this.googleDrivePhotos.ensureTournamentFolder(folderName, tournament.driveFolderId);
      tournament.driveFolderId = tournamentFolderId;
      await this.tournamentsRepository.save(tournament);
      const [playerOne, playerTwo, playerThree] = await Promise.all([
        files.playerOnePhoto ? this.googleDrivePhotos.upload(files.playerOnePhoto, dto.playerOneName, tournamentFolderId) : null,
        files.playerTwoPhoto ? this.googleDrivePhotos.upload(files.playerTwoPhoto, dto.playerTwoName, tournamentFolderId) : null,
        files.playerThreePhoto && dto.playerThreeName ? this.googleDrivePhotos.upload(files.playerThreePhoto, dto.playerThreeName, tournamentFolderId) : null,
      ]);
      [files.playerOnePhoto, files.playerTwoPhoto, files.playerThreePhoto].forEach((file) => { if (file?.path) { try { unlinkSync(file.path); } catch { return; } } });
      return { playerOne, playerTwo, playerThree };
    } catch (error) {
      this.cleanupUploadedFiles(files);
      throw new BadRequestException(error instanceof Error ? `No se pudieron guardar las fotos: ${error.message}` : 'No se pudieron guardar las fotos en Google Drive');
    }
  }
}

function publicRegistrationDraft(registration: PairRegistration) {
  const fields: Record<string, string | boolean> = {};
  for (const key of ['heardAboutSource', 'heardAboutOtherText', 'tournamentAvailabilityConfirmed', 'representingText', 'contactEmail'] as const) {
    fields[key] = registration[key] ?? '';
  }
  const photos: Record<string, string | null> = {};
  for (const prefix of ['playerOne', 'playerTwo', 'playerThree'] as const) {
    for (const suffix of ['Name', 'Sex', 'Dni', 'Country', 'Cuil', 'BirthDate', 'Phone', 'Instagram', 'ShirtSize', 'HasCommercialAgreement', 'CommercialAgreementDetails'] as const) {
      fields[`${prefix}${suffix}`] = registration[`${prefix}${suffix}`] ?? (suffix === 'Country' ? 'Argentina' : suffix === 'Sex' ? 'FEMALE' : suffix === 'ShirtSize' ? 'M' : suffix === 'HasCommercialAgreement' ? false : '');
    }
    photos[prefix] = registration[`${prefix}PhotoStoredName`] ? registration[`${prefix}PhotoOriginalName`] || 'Foto cargada' : null;
  }
  return { fields, photos, feePerPlayer: registration.feePerPlayer,
    coveredRosterSize: Math.max(registration.playerThreeName?.trim() ? 3 : 2, ...(registration.payments ?? []).filter((payment) => payment.amount > 0).map((payment) => payment.rosterSize)),
    paymentProofName: registration.paymentProofStoredName ? registration.paymentProofOriginalName || 'Comprobante cargado' : null };
}

function normalizeOptional(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function normalizeDocumentNumber(value: string) {
  return value.trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function normalizedDocumentWhere(value: string) {
  return Raw((alias) => `UPPER(REGEXP_REPLACE(COALESCE(${alias}, ''), '[^A-Za-z0-9]', '', 'g')) = :normalizedDocument`, {
    normalizedDocument: normalizeDocumentNumber(value),
  });
}

function normalizeCountry(value?: string | null) {
  return (value ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function isArgentina(value?: string | null) {
  return normalizeCountry(value) === 'argentina';
}

function registrationDnis(registration: PairRegistration) {
  return [registration.playerOneDni, registration.playerTwoDni, registration.playerThreeDni]
    .map((dni) => dni?.trim())
    .filter((dni): dni is string => Boolean(dni));
}

function maskDni(value: string) {
  const digits = value.replace(/\D/g, '');
  return `${'*'.repeat(Math.max(0, digits.length - 3))}${digits.slice(-3)}`;
}

function publicErrorMessage(error: unknown) {
  if (error instanceof BadGatewayException) {
    const response = error.getResponse();
    if (typeof response === 'object' && response && 'message' in response && typeof response.message === 'string') {
      return response.message;
    }
  }
  return error instanceof Error ? error.message : 'No se pudo enviar el mensaje';
}

function buildToken() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  let compact = '';

  for (let index = 0; index < 8; index += 1) {
    compact += alphabet[bytes[index] % alphabet.length];
  }

  return `COPA-${compact}`;
}

function isForeignKeyViolation(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23503';
}

function collectAffectedMatchIds(
  matches: TournamentMatch[],
  registrationIds: Set<number>,
  zoneIds: Set<number>,
) {
  const affected = new Set(matches.filter((match) =>
    (match.homeRegistrationId !== null && registrationIds.has(match.homeRegistrationId))
    || (match.awayRegistrationId !== null && registrationIds.has(match.awayRegistrationId))
    || (match.winnerRegistrationId !== null && registrationIds.has(match.winnerRegistrationId))
    || (match.homeQualifierZoneId !== null && zoneIds.has(match.homeQualifierZoneId))
    || (match.awayQualifierZoneId !== null && zoneIds.has(match.awayQualifierZoneId)),
  ).map((match) => match.id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const match of matches) {
      if (affected.has(match.id)) continue;
      if (
        (match.homeSourceMatchId !== null && affected.has(match.homeSourceMatchId))
        || (match.awaySourceMatchId !== null && affected.has(match.awaySourceMatchId))
      ) {
        affected.add(match.id);
        changed = true;
      }
    }
  }
  return affected;
}
