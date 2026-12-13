import { BadRequestException, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { createReadStream, existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { GoogleDrivePhotoStorageService } from '../registrations/google-drive-photo-storage.service';
import { resolvePaymentProofDir } from '../registrations/payment-proof-storage';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, EntityManager, In, IsNull, Not, Raw, Repository } from 'typeorm';
import { Locality } from '../localities/locality.entity';
import { PairRegistration } from '../registrations/pair-registration.entity';
import { RegistrationAccessGrant } from '../registrations/registration-access-grant.entity';
import { RegistrationAccessGrantStatus, RegistrationStatus } from '../registrations/registration.enums';
import { CreatePlayerDto } from './dto/create-player.dto';
import { QueryPlayersDto } from './dto/query-players.dto';
import { UpdatePlayerDto } from './dto/update-player.dto';
import { Player } from './player.entity';
import { distributeShirts, type ShirtZoneEntry } from '../dashboard/shirt-distribution';
import { Tournament } from '../tournaments/tournament.entity';
import { TournamentCategory } from '../tournaments/tournament-category.entity';
import { TournamentStatus } from '../tournaments/tournament.enums';
import { Zone } from '../tournaments/zone.entity';
import { ZoneEntry } from '../tournaments/zone-entry.entity';
import { ShirtModel } from './shirt-model';
import { formatCuil, normalizeAndValidateCuil } from './cuil';
import { PlayerSex } from './player-sex';
import { TournamentPlayerAssignment } from './tournament-player-assignment.entity';
import { SaveTournamentRosterDto } from './dto/save-tournament-roster.dto';

@Injectable()
export class PlayersService {
  constructor(
    @InjectRepository(Player) private readonly playersRepository: Repository<Player>,
    @InjectRepository(Locality) private readonly localitiesRepository: Repository<Locality>,
    @InjectRepository(PairRegistration)
    private readonly registrationsRepository: Repository<PairRegistration>,
    @InjectRepository(Tournament) private readonly tournamentsRepository: Repository<Tournament>,
    @InjectRepository(Zone) private readonly zonesRepository: Repository<Zone>,
    @InjectRepository(ZoneEntry) private readonly zoneEntriesRepository: Repository<ZoneEntry>,
    private readonly drivePhotos: GoogleDrivePhotoStorageService,
    @InjectRepository(TournamentPlayerAssignment) private readonly assignmentsRepository: Repository<TournamentPlayerAssignment>,
    @InjectRepository(RegistrationAccessGrant) private readonly accessGrantsRepository: Repository<RegistrationAccessGrant>,
    @InjectRepository(TournamentCategory) private readonly tournamentCategoriesRepository: Repository<TournamentCategory>,
  ) {}

  async list(query: QueryPlayersDto) {
    // Registrations synchronize their players when they are created or rectified.
    // Repeating that roster synchronization while listing silently undid manual
    // unassignments and recreated players that a director had explicitly deleted.
    const registrations = await this.registrationsRepository.find({
      relations: { category: true, locality: true, accessGrant: true },
      order: { updatedAt: 'ASC', id: 'ASC' },
    });
    const qb = this.playersRepository.createQueryBuilder('player')
      .leftJoinAndSelect('player.assignments', 'assignment')
      .leftJoinAndSelect('assignment.tournament', 'assignmentTournament')
      .leftJoinAndSelect('assignment.locality', 'locality')
      .leftJoinAndSelect('locality.category', 'category');
    if (query.search?.trim()) {
      const term = `%${query.search.trim().toLowerCase()}%`;
      qb.andWhere(new Brackets((inner) => {
        inner.where('LOWER(player.fullName) LIKE :term', { term })
          .orWhere('LOWER(player.dni) LIKE :term', { term })
          .orWhere('LOWER(COALESCE(locality.name, \'\')) LIKE :term', { term });
      }));
    }
    const photos = registeredPhotos(registrations);
    const agreements = registeredAgreements(registrations);
    const categories = registeredCategories(registrations, query.tournamentId);
    const players = await qb.orderBy('player.fullName', 'ASC').getMany();
    await this.getShirtDistribution(registrations, await this.getShirtZoneEntries(), players);
    return players.map((player) => {
      const tournamentAssignment = selectAssignment(player.assignments, query.tournamentId);
      return {
        ...player,
        tournamentAssignment,
        hasPhoto: photos.has(player.dni.trim()),
        categoryName: categories.get(player.dni.trim()) ?? tournamentAssignment?.locality?.category?.name ?? null,
        ...(agreements.get(player.dni.trim()) ?? { hasCommercialAgreement: null, commercialAgreementDetails: null }),
      };
    });
  }

  async tournamentRosters(tournamentId: number) {
    const tournament = await this.tournamentsRepository.findOneBy({ id: tournamentId });
    if (!tournament) throw new NotFoundException('Torneo no encontrado');
    const [tournamentCategories, assignments, grants] = await Promise.all([
      this.tournamentCategoriesRepository.find({ where: { tournamentId }, relations: { category: true }, order: { id: 'ASC' } }),
      this.assignmentsRepository.find({
        where: { tournamentId },
        relations: { player: true, locality: true, category: true },
        order: { localityId: 'ASC', id: 'ASC' },
      }),
      this.accessGrantsRepository.find({
        where: { tournamentId },
        relations: { locality: true, category: true, registrations: true },
        order: { id: 'ASC' },
      }),
    ]);
    const groups = new Map<string, {
      categoryId: number | null;
      categoryName: string;
      localityId: number;
      localityName: string;
      provinceName: string;
      players: Player[];
      accessGrantStatus: RegistrationAccessGrantStatus | null;
      registrationStatus: RegistrationStatus | null;
      registrationId: number | null;
    }>();
    const groupFor = (categoryId: number | null, locality: Locality, categoryName = 'Sin categoria') => {
      const key = `${categoryId ?? 0}:${locality.id}`;
      let group = groups.get(key);
      if (!group) {
        group = {
          categoryId, categoryName, localityId: locality.id, localityName: locality.name,
          provinceName: locality.provinceName, players: [], accessGrantStatus: null,
          registrationStatus: null, registrationId: null,
        };
        groups.set(key, group);
      }
      return group;
    };
    for (const grant of grants) {
      const registration = [...(grant.registrations ?? [])].sort((left, right) => right.id - left.id)[0];
      const group = groupFor(grant.categoryId, grant.locality, grant.category.name);
      group.accessGrantStatus = grant.status;
      group.registrationStatus = registration?.status ?? null;
      group.registrationId = registration?.id ?? null;
    }
    for (const assignment of assignments) {
      const categoryName = assignment.category?.name
        ?? tournamentCategories.find((item) => item.categoryId === assignment.categoryId)?.category.name
        ?? 'Sin categoria';
      groupFor(assignment.categoryId, assignment.locality, categoryName).players.push(assignment.player);
    }
    const teams = [...groups.values()]
      .map((group) => ({ ...group, players: group.players.sort((left, right) => left.fullName.localeCompare(right.fullName, 'es')) }))
      .sort((left, right) => left.categoryName.localeCompare(right.categoryName, 'es') || left.localityName.localeCompare(right.localityName, 'es'));
    const summaries = tournamentCategories.map((item) => {
      const categoryTeams = teams.filter((team) => team.categoryId === item.categoryId);
      return {
        tournamentCategoryId: item.id,
        categoryId: item.categoryId,
        categoryName: item.category.name,
        plannedTeamCount: item.plannedTeamCount,
        teamCount: categoryTeams.length,
        registeredTeamCount: categoryTeams.filter((team) => team.registrationStatus !== null).length,
        confirmedTeamCount: categoryTeams.filter((team) => team.registrationStatus === RegistrationStatus.CONFIRMED).length,
        playerCount: categoryTeams.reduce((total, team) => total + team.players.length, 0),
      };
    });
    return { tournament: { id: tournament.id, name: tournament.name, status: tournament.status }, summaries, teams };
  }

  async saveTournamentRoster(dto: SaveTournamentRosterDto) {
    const affected = new Set<string>();
    await this.assignmentsRepository.manager.transaction(async (manager) => {
      const tournamentCategory = await manager.getRepository(TournamentCategory).findOne({
        where: { tournamentId: dto.tournamentId, categoryId: dto.categoryId }, relations: { category: true },
      });
      if (!tournamentCategory) throw new BadRequestException('La categoria no pertenece a esta edicion del torneo');
      const locality = await manager.getRepository(Locality).findOneBy({ id: dto.localityId });
      if (!locality?.active) throw new BadRequestException('Selecciona un equipo o localidad activo');
      const playersRepository = manager.getRepository(Player);
      const assignmentsRepository = manager.getRepository(TournamentPlayerAssignment);
      const players = dto.playerIds.length ? await playersRepository.find({ where: { id: In(dto.playerIds) } }) : [];
      if (players.length !== dto.playerIds.length) throw new BadRequestException('Uno o mas jugadores/as ya no existen');
      const previousCategoryId = dto.previousCategoryId ?? dto.categoryId;
      const previousLocalityId = dto.previousLocalityId ?? dto.localityId;
      const previousAssignments = await assignmentsRepository.find({
        where: { tournamentId: dto.tournamentId, categoryId: previousCategoryId, localityId: previousLocalityId },
        relations: { player: true },
      });
      if (previousCategoryId !== dto.categoryId || previousLocalityId !== dto.localityId) {
        const grantsRepository = manager.getRepository(RegistrationAccessGrant);
        const registrationsRepository = manager.getRepository(PairRegistration);
        const [previousGrants, targetGrant] = await Promise.all([
          grantsRepository.find({
            where: { tournamentId: dto.tournamentId, categoryId: previousCategoryId, localityId: previousLocalityId },
            relations: { registrations: true },
          }),
          grantsRepository.findOneBy({ tournamentId: dto.tournamentId, categoryId: dto.categoryId, localityId: dto.localityId }),
        ]);
        if (targetGrant && previousGrants.every((grant) => grant.id !== targetGrant.id)) {
          throw new BadRequestException('El equipo de destino ya tiene una invitacion o inscripcion en esta categoria');
        }
        for (const grant of previousGrants) {
          grant.categoryId = dto.categoryId;
          grant.localityId = dto.localityId;
          await grantsRepository.save(grant);
          for (const registration of grant.registrations ?? []) {
            registration.categoryId = dto.categoryId;
            registration.localityId = dto.localityId;
            await registrationsRepository.save(registration);
          }
        }
      }
      const selected = new Set(dto.playerIds);
      const movingPreviousGroup = previousCategoryId !== dto.categoryId || previousLocalityId !== dto.localityId;
      for (const player of players) {
        const current = await assignmentsRepository.findOne({ where: { tournamentId: dto.tournamentId, playerId: player.id } });
        if (current && (current.localityId !== dto.localityId || current.categoryId !== dto.categoryId)) {
          const movesWithEditedGroup = movingPreviousGroup
            && current.localityId === previousLocalityId
            && current.categoryId === previousCategoryId;
          if (!movesWithEditedGroup) {
            await this.assertCanLeaveRegisteredRoster(player, dto.tournamentId, current.localityId, current.categoryId);
          }
          affected.add(`${current.categoryId ?? 0}:${current.localityId}`);
        }
        await assignmentsRepository.save(assignmentsRepository.create({
          ...current, tournamentId: dto.tournamentId, playerId: player.id,
          localityId: dto.localityId, categoryId: dto.categoryId,
        }));
      }
      for (const assignment of previousAssignments.filter((item) => !selected.has(item.playerId))) {
        await assignmentsRepository.remove(assignment);
      }
      affected.add(`${previousCategoryId}:${previousLocalityId}`);
      affected.add(`${dto.categoryId}:${dto.localityId}`);
    });
    for (const value of affected) {
      const [categoryId, localityId] = value.split(':').map(Number);
      if (categoryId) await this.synchronizeLocalityRoster(dto.tournamentId, localityId, categoryId);
    }
    return this.tournamentRosters(dto.tournamentId);
  }

  async getPhoto(id: number) {
    const player = await this.getById(id);
    const registrations = await this.registrationsRepository.find({
      where: [{ playerOneDni: player.dni }, { playerTwoDni: player.dni }, { playerThreeDni: player.dni }],
      order: { updatedAt: 'ASC', id: 'ASC' },
    });
    const photo = registeredPhotos(registrations).get(player.dni.trim());
    if (!photo) throw new NotFoundException('El/la jugador/a no tiene foto');
    const contentType = ['image/jpeg', 'image/png', 'image/webp'].includes(photo.contentType ?? '') ? photo.contentType! : 'application/octet-stream';
    if (photo.storedName.startsWith('drive:')) {
      return { filename: photo.filename, contentType, stream: new StreamableFile(await this.drivePhotos.download(photo.storedName)) };
    }
    if (basename(photo.storedName) !== photo.storedName) throw new NotFoundException('Foto no encontrada');
    const path = join(resolvePaymentProofDir(), photo.storedName);
    if (!existsSync(path)) throw new NotFoundException('El archivo de la foto no esta disponible');
    return { filename: photo.filename, contentType, stream: new StreamableFile(createReadStream(path)) };
  }

  async getById(id: number) {
    const player = await this.playersRepository.findOne({ where: { id }, relations: { assignments: { locality: true, tournament: true } } });
    if (!player) throw new NotFoundException('Jugador/a no encontrado/a');
    return player;
  }

  async getCuilProgress() {
    const [total, withCuil] = await Promise.all([
      this.playersRepository.count(),
      this.playersRepository.count({ where: { cuil: Not(IsNull()) } }),
    ]);
    return { total, withCuil };
  }

  async create(dto: CreatePlayerDto) {
    const player = await this.playersRepository.save(this.playersRepository.create({
      fullName: dto.fullName.trim(), dni: dto.dni.trim(), birthDate: normalizeOptional(dto.birthDate),
      cuil: dto.cuil?.trim() ? normalizeAndValidateCuil(dto.cuil, dto.dni) : null,
      phone: normalizeOptional(dto.phone), instagram: normalizeOptional(dto.instagram), shirtSize: dto.shirtSize ?? null,
      shirtModel: dto.shirtModel ?? null,
      sex: dto.sex ?? PlayerSex.FEMALE,
      country: normalizeOptional(dto.country) ?? 'Argentina',
    }));
    return this.getById(player.id);
  }

  async update(id: number, dto: UpdatePlayerDto) {
    const player = await this.getById(id);
    const previousDni = player.dni.trim();
    if (dto.fullName !== undefined) player.fullName = dto.fullName.trim();
    if (dto.dni !== undefined) player.dni = dto.dni.trim();
    if (dto.sex !== undefined) player.sex = dto.sex;
    if (dto.country !== undefined) player.country = dto.country.trim();
    if (dto.cuil !== undefined) player.cuil = dto.cuil.trim() ? normalizeAndValidateCuil(dto.cuil, player.dni) : null;
    else if (dto.dni !== undefined && player.cuil) normalizeAndValidateCuil(player.cuil, player.dni);
    if (dto.birthDate !== undefined) player.birthDate = normalizeOptional(dto.birthDate);
    if (dto.phone !== undefined) player.phone = normalizeOptional(dto.phone);
    if (dto.instagram !== undefined) player.instagram = normalizeOptional(dto.instagram);
    if (dto.shirtSize !== undefined) player.shirtSize = dto.shirtSize;
    if (dto.shirtModel !== undefined) player.shirtModel = dto.shirtModel;
    const saved = await this.playersRepository.save(player);
    await this.synchronizePlayerSnapshots(saved, previousDni);
    return this.getById(saved.id);
  }

  async remove(id: number) {
    const player = await this.getById(id);
    for (const assignment of player.assignments ?? []) {
      await this.assertCanLeaveRegisteredRoster(player, assignment.tournamentId, assignment.localityId, assignment.categoryId);
    }
    await this.playersRepository.remove(player);
    return { success: true };
  }

  async export(kind: string) {
    const players = await this.list({});
    if (kind === 'insurance') {
      return {
        filename: 'jugadores-seguro.csv',
        content: toCsv(['Nombre completo', 'Fecha nacimiento', 'DNI', 'CUIL'], players.map((player) => [
          player.fullName,
          player.birthDate ?? '',
          player.dni,
          insuranceCuil(player.cuil, player.country),
        ])),
      };
    }
    if (kind === 'full') {
      return {
        filename: 'jugadores-completo.csv',
        content: toCsv(['ID', 'Nombre completo', 'Sexo', 'Pais', 'DNI', 'CUIL', 'Fecha nacimiento', 'Celular', 'Instagram', 'Marca / acuerdo', 'Talle camiseta', 'Modelo asignado', 'Edicion', 'Localidad / equipo', 'Provincia', 'Fecha de alta', 'Ultima actualizacion'], players.map((player) => [player.id, player.fullName, sexLabel(player.sex), player.country, player.dni, formatCuil(player.cuil), player.birthDate ?? '', player.phone ?? '', player.instagram ?? '', player.hasCommercialAgreement === null ? 'Sin datos' : player.hasCommercialAgreement ? player.commercialAgreementDetails ?? 'Marca no especificada' : 'Sin acuerdo', player.shirtSize ?? '', player.shirtModel ?? '', player.tournamentAssignment?.tournament?.name ?? '', player.tournamentAssignment?.locality?.name ?? '', player.tournamentAssignment?.locality?.provinceName ?? '', player.createdAt.toISOString(), player.updatedAt.toISOString()])),
      };
    }
    throw new BadRequestException('Tipo de exportacion invalido');
  }

  async getShirtDistribution(registrations: PairRegistration[], zoneEntries: ShirtZoneEntry[], players?: Player[]) {
    const currentPlayers = players ?? await this.playersRepository.find();
    const savedAssignments = new Map(currentPlayers
      .filter((player): player is Player & { shirtModel: ShirtModel } => Boolean(player.shirtModel))
      .map((player) => [player.dni.trim(), player.shirtModel]));
    const distribution = distributeShirts(registrations, zoneEntries, savedAssignments);
    const computedAssignments = shirtModelsByDni(distribution);
    for (const player of currentPlayers) {
      if (player.shirtModel) continue;
      const shirtModel = computedAssignments.get(player.dni.trim());
      if (!shirtModel) continue;
      const updated = await this.playersRepository.update({ id: player.id, shirtModel: IsNull() }, { shirtModel });
      if (updated.affected !== 0) player.shirtModel = shirtModel;
    }
    return distribution;
  }

  private async getShirtZoneEntries(): Promise<ShirtZoneEntry[]> {
    const tournament = await this.tournamentsRepository.findOne({
      where: { status: TournamentStatus.ACTIVE }, order: { startsAt: 'ASC', id: 'ASC' },
    });
    if (!tournament) return [];
    const zones = await this.zonesRepository.find({
      where: { tournamentCategory: { tournamentId: tournament.id } },
      relations: { tournamentCategory: true },
    });
    if (!zones.length) return [];
    const entries = await this.zoneEntriesRepository.find({ where: zones.map((zone) => ({ zoneId: zone.id })) });
    const zonesById = new Map(zones.map((zone) => [zone.id, zone]));
    return entries.flatMap((entry) => {
      const zone = zonesById.get(entry.zoneId);
      return zone ? [{
        registrationId: entry.registrationId, zoneId: zone.id, zoneName: zone.name,
        categoryId: zone.tournamentCategory.categoryId, seed: entry.seed,
      }] : [];
    });
  }

  async syncRegistrationPlayers(registration: PairRegistration, correction?: { manager: EntityManager; previous: PairRegistration }, authoritativeDnis?: ReadonlySet<string>) {
    if (correction) return this.correctRegistrationPlayers(registration, correction.previous, correction.manager);
    const accessGrant = registration.accessGrant?.tournamentId != null
      ? registration.accessGrant
      : await this.accessGrantsRepository.findOneBy({ id: registration.accessGrantId });
    const tournamentId = accessGrant?.tournamentId ?? null;
    const candidates = [
      {
        prefix: 'playerOne' as const,
        fullName: registration.playerOneName,
        sex: registration.playerOneSex,
        dni: registration.playerOneDni,
        country: registration.playerOneCountry,
        cuil: registration.playerOneCuil,
        birthDate: registration.playerOneBirthDate,
        phone: registration.playerOnePhone,
        instagram: registration.playerOneInstagram,
        shirtSize: registration.playerOneShirtSize,
      },
      {
        prefix: 'playerTwo' as const,
        fullName: registration.playerTwoName,
        sex: registration.playerTwoSex,
        dni: registration.playerTwoDni,
        country: registration.playerTwoCountry,
        cuil: registration.playerTwoCuil,
        birthDate: registration.playerTwoBirthDate,
        phone: registration.playerTwoPhone,
        instagram: registration.playerTwoInstagram,
        shirtSize: registration.playerTwoShirtSize,
      },
      registration.playerThreeName && registration.playerThreeDni
        ? {
            prefix: 'playerThree' as const,
            fullName: registration.playerThreeName,
            sex: registration.playerThreeSex,
            dni: registration.playerThreeDni,
            country: registration.playerThreeCountry,
            cuil: registration.playerThreeCuil,
            birthDate: registration.playerThreeBirthDate,
            phone: registration.playerThreePhone,
            instagram: registration.playerThreeInstagram,
            shirtSize: registration.playerThreeShirtSize,
          }
        : null,
    ];

    for (const candidate of candidates) {
      if (!candidate) continue;
      const dni = normalizeDocumentNumber(candidate.dni);
      const exists = await this.playersRepository.findOne({ where: { dni: normalizedDocumentWhere(dni) } });
      if (exists) {
        if (exists.cuil && candidate.cuil && exists.cuil !== candidate.cuil) {
          throw new BadRequestException(`El CUIL de ${exists.fullName} no se puede modificar`);
        }
        exists.fullName = candidate.fullName.trim();
        exists.sex = candidate.sex ?? exists.sex;
        exists.country = candidate.country?.trim() || exists.country || 'Argentina';
        exists.cuil ??= candidate.cuil ?? null;
        exists.birthDate = candidate.birthDate;
        exists.phone = normalizeOptional(candidate.phone);
        exists.instagram = normalizeOptional(candidate.instagram);
        exists.shirtSize = candidate.shirtSize;
        await this.playersRepository.save(exists);
        if (tournamentId && (!authoritativeDnis || authoritativeDnis.has(dni))) {
          await this.assignmentsRepository.upsert({ tournamentId, playerId: exists.id, localityId: registration.localityId, categoryId: registration.categoryId }, ['tournamentId', 'playerId']);
        }
        continue;
      }

      const created = await this.playersRepository.save(
        this.playersRepository.create({
          fullName: candidate.fullName.trim(),
          dni,
          sex: candidate.sex ?? PlayerSex.FEMALE,
          country: candidate.country?.trim() || 'Argentina',
          cuil: candidate.cuil ?? null,
          birthDate: candidate.birthDate,
          phone: normalizeOptional(candidate.phone),
          instagram: normalizeOptional(candidate.instagram),
          shirtSize: candidate.shirtSize,
        }),
      );
      if (tournamentId) await this.assignmentsRepository.save(this.assignmentsRepository.create({ tournamentId, playerId: created.id, localityId: registration.localityId, categoryId: registration.categoryId }));
    }
    if (tournamentId) await this.synchronizeLocalityRoster(tournamentId, registration.localityId, registration.categoryId);
  }

  private async correctRegistrationPlayers(registration: PairRegistration, previous: PairRegistration, manager: EntityManager) {
    const players = manager.getRepository(Player);
    const assignments = manager.getRepository(TournamentPlayerAssignment);
    const accessGrant = await manager.getRepository(RegistrationAccessGrant).findOneBy({ id: registration.accessGrantId });
    const prefixes = ['playerOne', 'playerTwo', 'playerThree'] as const;
    const currentDnis = prefixes.map((prefix) => registration[`${prefix}Dni`]?.trim()).filter(Boolean);
    for (const prefix of prefixes) {
      const dni = registration[`${prefix}Dni`] ? normalizeDocumentNumber(registration[`${prefix}Dni`]!) : '';
      const name = registration[`${prefix}Name`]?.trim();
      if (!dni || !name) continue;
      const registrationSex = registration[`${prefix}Sex`] ?? PlayerSex.FEMALE;
      let player = await players.findOne({ where: { dni: normalizedDocumentWhere(dni) } });
      const saved = await players.save(players.create({
        ...player, dni: player?.dni ?? dni, fullName: name, sex: registrationSex,
        country: registration[`${prefix}Country`] || player?.country || 'Argentina',
        cuil: player?.cuil ?? registration[`${prefix}Cuil`] ?? null,
        birthDate: registration[`${prefix}BirthDate`], phone: registration[`${prefix}Phone`],
        instagram: registration[`${prefix}Instagram`], shirtSize: registration[`${prefix}ShirtSize`],
      }));
      if (accessGrant?.tournamentId) {
        await assignments.upsert({ tournamentId: accessGrant.tournamentId, playerId: saved.id, localityId: registration.localityId, categoryId: registration.categoryId }, ['tournamentId', 'playerId']);
      }
    }
    if (accessGrant?.tournamentId) {
      const previousDnis = prefixes.map((prefix) => previous[`${prefix}Dni`]?.trim()).filter((dni): dni is string => Boolean(dni));
      for (const removedDni of previousDnis.filter((dni) => !currentDnis.includes(dni))) {
        const removedPlayer = await players.findOne({ where: { dni: removedDni } });
        if (!removedPlayer) continue;
        const assignment = await assignments.findOne({
          where: { tournamentId: accessGrant.tournamentId, playerId: removedPlayer.id, localityId: previous.localityId, categoryId: previous.categoryId },
        });
        if (assignment) await assignments.remove(assignment);
      }
    }
  }

  /**
   * Player is the canonical identity record. Registration columns are retained as
   * an immutable-friendly intake snapshot, but every application edit refreshes
   * the matching snapshot so tournament views cannot drift from Players.
   */
  private async synchronizePlayerSnapshots(player: Player, previousDni = player.dni.trim()) {
    const registrations = await this.registrationsRepository.find({
      where: [
        { playerOneDni: previousDni }, { playerTwoDni: previousDni }, { playerThreeDni: previousDni },
        ...(previousDni === player.dni.trim() ? [] : [
          { playerOneDni: player.dni.trim() }, { playerTwoDni: player.dni.trim() }, { playerThreeDni: player.dni.trim() },
        ]),
      ],
    });
    for (const registration of registrations) {
      let changed = false;
      for (const prefix of ['playerOne', 'playerTwo', 'playerThree'] as const) {
        if (registration[`${prefix}Dni`]?.trim() !== previousDni) continue;
        assignPlayerSnapshot(registration, prefix, player);
        changed = true;
      }
      if (changed) await this.registrationsRepository.save(registration);
    }
  }

  /**
   * Today a locality represents one team. When that team has one registration,
   * its current 2/3-player roster is also the pair roster. Existing positions are
   * preserved and a replacement fills the vacated position.
   */
  private async synchronizeLocalityRoster(tournamentId: number, localityId: number | null, categoryId: number) {
    if (!localityId) return;
    const [assignments, registrations] = await Promise.all([
      this.assignmentsRepository.find({ where: { tournamentId, localityId, categoryId }, relations: { player: true }, order: { id: 'ASC' } }),
      this.registrationsRepository.find({ where: { localityId, categoryId, accessGrant: { tournamentId } }, relations: { accessGrant: true }, order: { id: 'ASC' } }),
    ]);
    const players = assignments.map((assignment) => assignment.player);
    if (registrations.length !== 1 || players.length < 2 || players.length > 3) return;

    const registration = registrations[0];
    const metadata = registrationMetadataByDni(registration);
    const ordered: Array<Player | undefined> = Array(players.length);
    const available = new Map(players.map((player) => [player.dni.trim(), player]));
    for (const [index, prefix] of (['playerOne', 'playerTwo', 'playerThree'] as const).entries()) {
      if (index >= ordered.length) break;
      const player = available.get(registration[`${prefix}Dni`]?.trim() ?? '');
      if (!player) continue;
      ordered[index] = player;
      available.delete(player.dni.trim());
    }
    for (const player of available.values()) {
      const empty = ordered.findIndex((item) => !item);
      if (empty >= 0) ordered[empty] = player;
    }
    assignPlayerSnapshot(registration, 'playerOne', ordered[0]!);
    assignRegistrationMetadata(registration, 'playerOne', metadata.get(ordered[0]!.dni.trim()));
    assignPlayerSnapshot(registration, 'playerTwo', ordered[1]!);
    assignRegistrationMetadata(registration, 'playerTwo', metadata.get(ordered[1]!.dni.trim()));
    if (ordered[2]) {
      assignPlayerSnapshot(registration, 'playerThree', ordered[2]);
      assignRegistrationMetadata(registration, 'playerThree', metadata.get(ordered[2].dni.trim()));
    }
    else clearThirdPlayerSnapshot(registration);
    await this.registrationsRepository.save(registration);
  }

  private async assertCanLeaveRegisteredRoster(player: Player, tournamentId: number, localityId: number | null, categoryId: number | null) {
    if (!localityId) return;
    const referenced = await this.registrationsRepository.createQueryBuilder('registration')
      .innerJoin('registration.accessGrant', 'accessGrant')
      .where('accessGrant.tournamentId = :tournamentId', { tournamentId })
      .andWhere('(registration.playerOneDni = :dni OR registration.playerTwoDni = :dni OR registration.playerThreeDni = :dni)', { dni: player.dni })
      .getCount();
    if (!referenced) return;
    const [remainingPlayers, registrations] = await Promise.all([
      this.assignmentsRepository.count({ where: { tournamentId, localityId, ...(categoryId ? { categoryId } : {}), playerId: Not(player.id) } }),
      this.registrationsRepository.count({ where: { localityId, ...(categoryId ? { categoryId } : {}), accessGrant: { tournamentId } }, relations: { accessGrant: true } }),
    ]);
    if (registrations === 1 && (remainingPlayers === 2 || remainingPlayers === 3)) return;
    throw new BadRequestException('El/la jugador/a integra una pareja inscripta. Agrega primero su reemplazo al mismo equipo; luego podras quitarlo/a sin dejar el programa inconsistente.');
  }

}

type PlayerPrefix = 'playerOne' | 'playerTwo' | 'playerThree';
type RegistrationMetadata = {
  hasCommercialAgreement: boolean;
  commercialAgreementDetails: string | null;
  photoStoredName: string | null;
  photoOriginalName: string | null;
  photoMimeType: string | null;
  photoSizeBytes: number | null;
};

function assignPlayerSnapshot(registration: PairRegistration, prefix: PlayerPrefix, player: Player) {
  registration[`${prefix}Name`] = player.fullName.trim();
  registration[`${prefix}Dni`] = player.dni.trim();
  registration[`${prefix}Country`] = player.country;
  registration[`${prefix}Cuil`] = player.cuil;
  // These fields predate Players and are non-null for the first two positions.
  // Preserve the submitted value when a manually-created player has no value yet.
  if (player.birthDate) registration[`${prefix}BirthDate`] = player.birthDate;
  if (player.phone) registration[`${prefix}Phone`] = player.phone;
  registration[`${prefix}Instagram`] = player.instagram;
  if (player.shirtSize) registration[`${prefix}ShirtSize`] = player.shirtSize;
}

function registrationMetadataByDni(registration: PairRegistration) {
  const result = new Map<string, RegistrationMetadata>();
  for (const prefix of ['playerOne', 'playerTwo', 'playerThree'] as const) {
    const dni = registration[`${prefix}Dni`]?.trim();
    if (!dni) continue;
    result.set(dni, {
      hasCommercialAgreement: registration[`${prefix}HasCommercialAgreement`],
      commercialAgreementDetails: registration[`${prefix}CommercialAgreementDetails`],
      photoStoredName: registration[`${prefix}PhotoStoredName`],
      photoOriginalName: registration[`${prefix}PhotoOriginalName`],
      photoMimeType: registration[`${prefix}PhotoMimeType`],
      photoSizeBytes: registration[`${prefix}PhotoSizeBytes`],
    });
  }
  return result;
}

function assignRegistrationMetadata(registration: PairRegistration, prefix: PlayerPrefix, metadata?: RegistrationMetadata) {
  registration[`${prefix}HasCommercialAgreement`] = metadata?.hasCommercialAgreement ?? false;
  registration[`${prefix}CommercialAgreementDetails`] = metadata?.commercialAgreementDetails ?? null;
  registration[`${prefix}PhotoStoredName`] = metadata?.photoStoredName ?? null;
  registration[`${prefix}PhotoOriginalName`] = metadata?.photoOriginalName ?? null;
  registration[`${prefix}PhotoMimeType`] = metadata?.photoMimeType ?? null;
  registration[`${prefix}PhotoSizeBytes`] = metadata?.photoSizeBytes ?? null;
}

function clearThirdPlayerSnapshot(registration: PairRegistration) {
  registration.playerThreeName = null;
  registration.playerThreeDni = null;
  registration.playerThreeCountry = null;
  registration.playerThreeCuil = null;
  registration.playerThreeBirthDate = null;
  registration.playerThreePhone = null;
  registration.playerThreeInstagram = null;
  registration.playerThreeShirtSize = null;
  registration.playerThreeHasCommercialAgreement = false;
  registration.playerThreeCommercialAgreementDetails = null;
  registration.playerThreePhotoStoredName = null;
  registration.playerThreePhotoOriginalName = null;
  registration.playerThreePhotoMimeType = null;
  registration.playerThreePhotoSizeBytes = null;
}

function normalizeOptional(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function registeredCategories(registrations: PairRegistration[], tournamentId?: number) {
  const categories = new Map<string, string>();
  for (const registration of registrations) {
    if (tournamentId && registration.accessGrant?.tournamentId !== tournamentId) continue;
    if (!registration.category?.name) continue;
    for (const prefix of ['playerOne', 'playerTwo', 'playerThree'] as const) {
      const dni = registration[`${prefix}Dni`]?.trim();
      if (dni && registration[`${prefix}Name`]?.trim()) categories.set(dni, registration.category.name);
    }
  }
  return categories;
}

function selectAssignment(assignments: TournamentPlayerAssignment[] | undefined, tournamentId?: number) {
  if (!assignments?.length) return null;
  if (tournamentId) return assignments.find((assignment) => assignment.tournamentId === tournamentId) ?? null;
  return [...assignments].sort((left, right) => {
    const leftActive = left.tournament?.status === TournamentStatus.ACTIVE ? 1 : 0;
    const rightActive = right.tournament?.status === TournamentStatus.ACTIVE ? 1 : 0;
    return rightActive - leftActive
      || (right.tournament?.startsAt ?? '').localeCompare(left.tournament?.startsAt ?? '')
      || right.id - left.id;
  })[0];
}

function sexLabel(sex: PlayerSex) {
  if (sex === PlayerSex.MALE) return 'Masculino';
  if (sex === PlayerSex.OTHER) return 'Otro / no binario';
  return 'Femenino';
}

function shirtModelsByDni(distribution: ReturnType<typeof distributeShirts>) {
  const assignments = new Map<string, { registrationId: number; model: ShirtModel }>();
  for (const model of distribution.models) {
    for (const player of model.players) {
      if (!player.dni) continue;
      const current = assignments.get(player.dni);
      if (!current || player.registrationId >= current.registrationId) {
        assignments.set(player.dni, { registrationId: player.registrationId, model: model.name });
      }
    }
  }
  return new Map([...assignments].map(([dni, assignment]) => [dni, assignment.model]));
}

function registeredAgreements(registrations: PairRegistration[]) {
  const agreements = new Map<string, { hasCommercialAgreement: boolean | null; commercialAgreementDetails: string | null }>();
  // Order by last update, so a rectification is the latest declaration for that DNI.
  for (const registration of registrations) {
    for (const prefix of ['playerOne', 'playerTwo', 'playerThree'] as const) {
      const dni = registration[`${prefix}Dni`]?.trim();
      if (!dni || !registration[`${prefix}Name`]?.trim()) continue;
      const hasAgreement = registration[`${prefix}HasCommercialAgreement`] ?? null;
      agreements.set(dni, {
        hasCommercialAgreement: hasAgreement,
        commercialAgreementDetails: hasAgreement ? normalizeOptional(registration[`${prefix}CommercialAgreementDetails`]) : null,
      });
    }
  }
  return agreements;
}

function registeredPhotos(registrations: PairRegistration[]) {
  const photos = new Map<string, { storedName: string; filename: string; contentType: string | null }>();
  for (const registration of registrations) {
    for (const prefix of ['playerOne', 'playerTwo', 'playerThree'] as const) {
      const dni = registration[`${prefix}Dni`]?.trim();
      const storedName = registration[`${prefix}PhotoStoredName`];
      if (dni && registration[`${prefix}Name`]?.trim() && storedName) photos.set(dni, {
        storedName, filename: registration[`${prefix}PhotoOriginalName`] || 'foto-jugador',
        contentType: registration[`${prefix}PhotoMimeType`],
      });
    }
  }
  return photos;
}

function toCsv(headers: string[], rows: (string | number)[][]) {
  return [headers, ...rows].map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(';')).join('\r\n');
}

function insuranceCuil(cuil: string | null, country?: string | null) {
  return normalizeCountry(country) !== 'argentina' ? 'Extranjera' : formatCuil(cuil);
}

function normalizeCountry(value?: string | null) {
  return (value ?? 'Argentina').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function normalizeDocumentNumber(value: string) {
  return value.trim().replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function normalizedDocumentWhere(value: string) {
  return Raw((alias) => `UPPER(REGEXP_REPLACE(COALESCE(${alias}, ''), '[^A-Za-z0-9]', '', 'g')) = :normalizedDocument`, {
    normalizedDocument: normalizeDocumentNumber(value),
  });
}
