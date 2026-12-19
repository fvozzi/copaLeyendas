import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { CommunityCourtPlayerGroup } from './community-court-player-group.entity';
import { CommunityCourtPhoto } from './community-court-photo.entity';
import { readCommunityCourtPhoto, readFrontonsNetCommunityCourtPhoto, removeCommunityCourtPhoto, storeCommunityCourtCrest, storeCommunityCourtPhoto } from './community-court-photo-storage';
import { CommunityCourt, CommunityCourtType, FrontonBackType, TrinquetShareMaterial } from './community-court.entity';
import { CreateCommunityCourtDto, QueryCommunityCourtsDto, UpdateCommunityCourtDto } from './court-directory.dto';

@Injectable()
export class CourtDirectoryService {
  private readonly geocodeCache = new Map<string, { latitude: number; longitude: number; displayName: string }>();
  private geocodeQueue = Promise.resolve();
  private nextGeocodeAt = 0;
  private globalStatsCache: { expiresAt: number; value: ReturnType<typeof directoryStatsFromSummaries> } | null = null;

  constructor(
    @InjectRepository(CommunityCourt) private readonly courts: Repository<CommunityCourt>,
    @InjectRepository(CommunityCourtPhoto) private readonly photos: Repository<CommunityCourtPhoto>,
  ) {}

  async list(query: QueryCommunityCourtsDto) {
    const courts = await this.courts.find({ where: { active: true }, relations: { playerGroups: true, photos: true }, order: { country: 'ASC', province: 'ASC', locality: 'ASC', name: 'ASC' } });
    const search = normalize(query.search ?? '');
    return courts.filter((court) => {
      if (search && !normalize([court.name, court.institutionName, court.organizationType, court.locality, court.province, court.country, court.address, court.history, court.inaugurationDate, court.contactName, court.contactUrl, court.contactInstagram].filter(Boolean).join(' ')).includes(search)) return false;
      if (query.country && court.country !== query.country) return false;
      if (query.courtType && court.courtType !== query.courtType) return false;
      if ((query.gender || query.age !== undefined) && !court.playerGroups.some((group) => (
        (!query.gender || group.gender === query.gender)
        && (query.age === undefined || ((group.minAge === null || group.minAge <= query.age) && (group.maxAge === null || group.maxAge >= query.age)))
      ))) return false;
      return true;
    }).map(publicCourt);
  }

  async catalog(country?: string) {
    const selectedCountry = country?.trim() || undefined;
    const courts = await this.courts.find({
      where: selectedCountry ? { active: true, country: selectedCountry } : { active: true },
      select: {
        id: true, name: true, organizationType: true, institutionName: true,
        country: true, province: true, locality: true, address: true, courtType: true,
        inaugurationDate: true, hasSchool: true, hasCourtKeeper: true, currentlyInUse: true, needsReview: true,
        latitude: true, longitude: true, locationConfirmed: true, createdAt: true,
        contactName: true, contactPhone: true, contactEmail: true, contactUrl: true, contactInstagram: true,
        sourceName: true, sourceUrl: true,
      },
      order: { country: 'ASC', province: 'ASC', locality: 'ASC', name: 'ASC' },
    });
    const courtIds = courts.map((court) => court.id);
    const groupsByCourt = new Map<number, CommunityCourtPlayerGroup[]>();
    const photoCounts = new Map<number, number>();
    if (courtIds.length) {
      const groups = await this.courts.manager.getRepository(CommunityCourtPlayerGroup).find({
        where: { courtId: In(courtIds) },
        select: { id: true, courtId: true, gender: true, minAge: true, maxAge: true, playerCount: true },
      });
      for (const group of groups) groupsByCourt.set(group.courtId, [...(groupsByCourt.get(group.courtId) ?? []), group]);
      const photoRows = await this.photos.createQueryBuilder('photo')
        .select('photo.courtId', 'courtId')
        .addSelect('COUNT(*)', 'count')
        .where('photo.courtId IN (:...courtIds)', { courtIds })
        .groupBy('photo.courtId')
        .getRawMany<{ courtId: string; count: string }>();
      for (const row of photoRows) photoCounts.set(Number(row.courtId), Number(row.count));
    }
    const items = courts.map((court) => publicCatalogCourt(court, groupsByCourt.get(court.id) ?? [], photoCounts.get(court.id) ?? 0));
    return { items, stats: selectedCountry ? await this.globalDirectoryStats() : directoryStats(items) };
  }

  private async globalDirectoryStats() {
    if (this.globalStatsCache && this.globalStatsCache.expiresAt > Date.now()) return this.globalStatsCache.value;
    const courtSummaries = await this.courts.find({
      where: { active: true },
      select: { id: true, country: true, province: true, locality: true },
    });
    const courtIds = courtSummaries.map((court) => court.id);
    const groups = courtIds.length ? await this.courts.manager.getRepository(CommunityCourtPlayerGroup).find({
      where: { courtId: In(courtIds) },
      select: { courtId: true, playerCount: true },
    }) : [];
    const value = directoryStatsFromSummaries(courtSummaries, groups.reduce((total, group) => total + group.playerCount, 0));
    this.globalStatsCache = { expiresAt: Date.now() + 5 * 60_000, value };
    return value;
  }

  async details(ids: string) {
    const parsedIds = [...new Set(ids.split(',').map((value) => Number(value.trim())).filter((id) => Number.isInteger(id) && id > 0))];
    if (!parsedIds.length) return [];
    if (parsedIds.length > 30) throw new BadRequestException('Se pueden consultar hasta 30 canchas por vez.');
    const courts = await this.courts.find({ where: { id: In(parsedIds), active: true }, relations: { playerGroups: true, photos: true } });
    const byId = new Map(courts.map((court) => [court.id, publicCourt(court)]));
    return parsedIds.map((id) => byId.get(id)).filter(Boolean);
  }

  async create(dto: CreateCommunityCourtDto, photoFiles: Express.Multer.File[] = [], crestFile?: Express.Multer.File) {
    this.validateGroups(dto);
    const storedPhotos: Array<{ file: Express.Multer.File; storedName: string }> = [];
    let crestStoredName: string | null = null;
    for (const file of photoFiles) {
      try { storedPhotos.push({ file, storedName: await storeCommunityCourtPhoto(file.buffer) }); }
      catch { /* Una imagen inválida no debe impedir guardar la cancha. */ }
    }
    if (crestFile) {
      try { crestStoredName = await storeCommunityCourtCrest(crestFile.buffer); }
      catch { crestStoredName = null; }
    }
    const court = this.courts.create({
      name: dto.name.trim(), organizationType: dto.organizationType, institutionName: dto.institutionName.trim(), country: dto.country.trim(), province: dto.province.trim(), locality: dto.locality.trim(),
      crestStoredName, crestOriginalName: crestStoredName ? crestFile?.originalname.slice(0, 220) ?? null : null, crestMimeType: crestStoredName ? 'image/webp' : null,
      address: dto.address?.trim() || null, latitude: dto.latitude, longitude: dto.longitude, locationConfirmed: dto.locationConfirmed ?? true,
      courtType: dto.courtType,
      trinquetShareMaterial: dto.courtType === CommunityCourtType.TRINQUET ? dto.trinquetShareMaterial ?? null : null,
      trinquetShareMaterialOther: dto.courtType === CommunityCourtType.TRINQUET && dto.trinquetShareMaterial === TrinquetShareMaterial.OTHER ? dto.trinquetShareMaterialOther?.trim() || null : null,
      frontonWallOrientation: dto.courtType === CommunityCourtType.FRONTON ? dto.frontonWallOrientation ?? null : null,
      frontonTambur: dto.courtType === CommunityCourtType.FRONTON ? dto.frontonTambur ?? null : null,
      frontonHasCacerola: dto.courtType === CommunityCourtType.FRONTON ? dto.frontonHasCacerola ?? false : null,
      frontonBackType: dto.courtType === CommunityCourtType.FRONTON ? dto.frontonBackType ?? null : null,
      frontonReboundMaterial: dto.courtType === CommunityCourtType.FRONTON && dto.frontonBackType === FrontonBackType.REBOUND ? dto.frontonReboundMaterial?.trim() || null : null,
      frontisFinish: dto.frontisFinish, courtColor: dto.courtColor, history: dto.history?.trim() || null, inaugurationDate: dto.inaugurationDate ?? null,
      contactName: dto.contactName?.trim() || null, contactPhone: dto.contactPhone?.trim() || null,
      contactEmail: dto.contactEmail?.trim().toLocaleLowerCase('en') || null,
      contactUrl: safeNormalizeContactWebsite(dto.contactUrl), contactInstagram: safeNormalizeInstagramProfile(dto.contactInstagram),
      hasSchool: dto.hasSchool, hasCourtKeeper: dto.hasCourtKeeper, currentlyInUse: dto.currentlyInUse, needsReview: dto.needsReview ?? false,
      lengthMeters: dto.lengthMeters ?? null, widthMeters: dto.widthMeters ?? null, active: true,
      playerGroups: dto.playerGroups.map((group) => Object.assign(new CommunityCourtPlayerGroup(), {
        gender: group.gender, minAge: group.minAge ?? null, maxAge: group.maxAge ?? null, playerCount: group.playerCount,
      })),
      photos: storedPhotos.map(({ file, storedName }, index) => Object.assign(new CommunityCourtPhoto(), {
        storedName, originalName: file.originalname.slice(0, 220), mimeType: 'image/jpeg', sortOrder: index,
      })),
    });
    try {
      return publicCourt(await this.courts.save(court));
    } catch (error) {
      await Promise.all([...storedPhotos.map((photo) => photo.storedName), crestStoredName].filter((name): name is string => Boolean(name)).map(removeCommunityCourtPhoto));
      throw error;
    }
  }

  async adminList(filters: { page?: string; pageSize?: string; search?: string; country?: string; location?: string; review?: string } = {}) {
    const page = positiveInteger(filters.page, 1);
    const pageSize = Math.min(200, positiveInteger(filters.pageSize, 100));
    const query = this.courts.createQueryBuilder('court')
      .select([
        'court.id', 'court.name', 'court.organizationType', 'court.institutionName', 'court.country', 'court.province',
        'court.locality', 'court.courtType', 'court.locationConfirmed', 'court.currentlyInUse', 'court.needsReview', 'court.active',
      ])
      .orderBy('court.country', 'ASC')
      .addOrderBy('court.province', 'ASC')
      .addOrderBy('court.locality', 'ASC')
      .addOrderBy('court.name', 'ASC');
    const country = filters.country?.trim();
    if (country) query.andWhere('court.country = :country', { country });
    if (filters.location === 'CONFIRMED') query.andWhere('court.locationConfirmed = :locationConfirmed', { locationConfirmed: true });
    if (filters.location === 'PENDING') query.andWhere('court.locationConfirmed = :locationConfirmed', { locationConfirmed: false });
    if (filters.review === 'PENDING') query.andWhere('court.needsReview = :needsReview', { needsReview: true });
    if (filters.review === 'REVIEWED') query.andWhere('court.needsReview = :needsReview', { needsReview: false });
    const search = normalize(filters.search ?? '');
    if (search) {
      query.andWhere(`translate(lower(concat_ws(' ', court.name, court.institutionName, court.country, court.province, court.locality, court."organizationType", court."courtType")), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc') LIKE :search`, { search: `%${search}%` });
    }
    const [courts, total] = await query.skip((page - 1) * pageSize).take(pageSize).getManyAndCount();
    const countryRows = await this.courts.createQueryBuilder('court')
      .select('DISTINCT court.country', 'country')
      .where("court.country <> ''")
      .orderBy('court.country', 'ASC')
      .getRawMany<{ country: string }>();
    return {
      items: courts.map(adminCourtSummary),
      total,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(total / pageSize)),
      countries: countryRows.map((row) => row.country),
    };
  }

  async adminDuplicateCandidates(filters: { page?: string; pageSize?: string; country?: string } = {}) {
    const page = positiveInteger(filters.page, 1);
    const pageSize = Math.min(100, positiveInteger(filters.pageSize, 25));
    const courts = await this.courts.find({
      select: {
        id: true, name: true, institutionName: true, country: true, province: true, locality: true, address: true,
        latitude: true, longitude: true, courtType: true, sourceName: true, sourceUrl: true, active: true,
      },
    });
    const countries = [...new Set(courts.map((court) => court.country).filter(Boolean))].sort((left, right) => left.localeCompare(right, 'es'));
    const country = filters.country?.trim();
    const candidates = findCommunityCourtDuplicatePairs(country ? courts.filter((court) => court.country === country) : courts);
    const highConfidencePairs = candidates.filter((pair) => pair.confidence === 'HIGH');
    const highConfidenceClusters = buildDuplicateClusters(highConfidencePairs);
    const pageItems = candidates.slice((page - 1) * pageSize, page * pageSize);
    const candidateIds = [...new Set(pageItems.flatMap((pair) => [pair.left.id, pair.right.id]))];
    const photoCounts = new Map<number, number>();
    if (candidateIds.length) {
      const rows = await this.photos.createQueryBuilder('photo')
        .select('photo.courtId', 'courtId')
        .addSelect('COUNT(*)', 'count')
        .where('photo.courtId IN (:...candidateIds)', { candidateIds })
        .groupBy('photo.courtId')
        .getRawMany<{ courtId: string; count: string }>();
      for (const row of rows) photoCounts.set(Number(row.courtId), Number(row.count));
    }
    return {
      items: pageItems.map((pair) => ({
        ...pair,
        left: duplicateCourtSummary(pair.left, photoCounts.get(pair.left.id) ?? 0),
        right: duplicateCourtSummary(pair.right, photoCounts.get(pair.right.id) ?? 0),
      })),
      total: candidates.length,
      page,
      pageSize,
      pages: Math.max(1, Math.ceil(candidates.length / pageSize)),
      countries,
      highConfidencePairs: highConfidencePairs.length,
      highConfidenceRemovals: highConfidenceClusters.reduce((total, cluster) => total + cluster.length - 1, 0),
    };
  }

  async adminMergeDuplicate(keepId: number, removeId: number) {
    if (keepId === removeId) throw new BadRequestException('Elegí dos fichas distintas para fusionar.');
    const [keep, remove] = await Promise.all([
      this.courts.findOne({ where: { id: keepId }, relations: { photos: true, playerGroups: true } }),
      this.courts.findOne({ where: { id: removeId }, relations: { photos: true, playerGroups: true } }),
    ]);
    if (!keep || !remove) throw new NotFoundException('Una de las canchas ya no existe.');
    if (!findCommunityCourtDuplicatePairs([keep, remove]).length) {
      throw new BadRequestException('Las fichas ya no cumplen los criterios seguros de posible duplicado.');
    }

    let discardedCrest: string | null = null;
    await this.courts.manager.transaction(async (manager) => {
      discardedCrest = await mergeDuplicateEntities(manager, keep, remove);
    });
    if (discardedCrest) await removeCommunityCourtPhoto(discardedCrest);
    return { kept: await this.adminGet(keepId), removedId: removeId };
  }

  async adminMergeHighConfidenceDuplicates(country?: string) {
    const selectedCountry = country?.trim();
    const records = await this.courts.find({
      select: {
        id: true, name: true, institutionName: true, country: true, province: true, locality: true, address: true,
        latitude: true, longitude: true, courtType: true, sourceName: true, sourceUrl: true, active: true,
      },
    });
    const filtered = selectedCountry ? records.filter((court) => court.country === selectedCountry) : records;
    const highConfidencePairs = findCommunityCourtDuplicatePairs(filtered).filter((pair) => pair.confidence === 'HIGH');
    const clusters = buildDuplicateClusters(highConfidencePairs);
    if (!clusters.length) return { mergedGroups: 0, removed: 0, keptIds: [] as number[] };

    const candidateIds = [...new Set(clusters.flat())];
    const courts = await this.courts.find({ where: { id: In(candidateIds) }, relations: { photos: true, playerGroups: true } });
    const courtsById = new Map(courts.map((court) => [court.id, court]));
    const plans = clusters.flatMap((cluster) => {
      const members = cluster.map((id) => courtsById.get(id)).filter((court): court is CommunityCourt => Boolean(court));
      if (members.length < 2) return [];
      const keep = chooseBulkDuplicateKeeper(members);
      return [{ keep, remove: members.filter((court) => court.id !== keep.id) }];
    });
    const discardedCrests: string[] = [];
    await this.courts.manager.transaction(async (manager) => {
      for (const plan of plans) {
        for (const remove of plan.remove) {
          const discardedCrest = await mergeDuplicateEntities(manager, plan.keep, remove);
          if (discardedCrest) discardedCrests.push(discardedCrest);
        }
      }
    });
    await Promise.all(discardedCrests.map(removeCommunityCourtPhoto));
    return {
      mergedGroups: plans.length,
      removed: plans.reduce((total, plan) => total + plan.remove.length, 0),
      keptIds: plans.map((plan) => plan.keep.id),
    };
  }

  async adminGet(id: number) {
    const court = await this.courts.findOne({ where: { id }, relations: { playerGroups: true, photos: true } });
    if (!court) throw new NotFoundException('Cancha no encontrada.');
    return adminCourt(court);
  }

  async adminConfirmAndPublish(id: number) {
    const court = await this.courts.findOne({ where: { id }, relations: { playerGroups: true, photos: true } });
    if (!court) throw new NotFoundException('Cancha no encontrada.');
    if (!Number.isFinite(Number(court.latitude)) || !Number.isFinite(Number(court.longitude))) throw new BadRequestException('La cancha necesita coordenadas válidas antes de publicarse.');
    court.locationConfirmed = true;
    court.needsReview = false;
    court.active = true;
    return adminCourt(await this.courts.save(court));
  }

  async adminMarkReviewed(id: number) {
    const court = await this.courts.findOne({ where: { id }, relations: { playerGroups: true, photos: true } });
    if (!court) throw new NotFoundException('Cancha no encontrada.');
    court.needsReview = false;
    return adminCourt(await this.courts.save(court));
  }

  async adminUpdate(id: number, dto: UpdateCommunityCourtDto, photoFiles: Express.Multer.File[] = [], crestFile?: Express.Multer.File) {
    this.validateGroups(dto);
    const court = await this.courts.findOne({ where: { id }, relations: { playerGroups: true, photos: true } });
    if (!court) throw new NotFoundException('Cancha no encontrada.');
    const storedPhotos: Array<{ file: Express.Multer.File; storedName: string }> = [];
    let crestStoredName: string | null = null;
    const previousCrestStoredName = court.crestStoredName;
    for (const file of photoFiles) {
      try { storedPhotos.push({ file, storedName: await storeCommunityCourtPhoto(file.buffer) }); }
      catch { /* Una imagen inválida no debe impedir actualizar la cancha. */ }
    }
    if (crestFile) {
      try { crestStoredName = await storeCommunityCourtCrest(crestFile.buffer); }
      catch { crestStoredName = null; }
    }
    Object.assign(court, {
      name: dto.name.trim(), organizationType: dto.organizationType, institutionName: dto.institutionName.trim(), country: dto.country.trim(), province: dto.province.trim(), locality: dto.locality.trim(),
      address: dto.address?.trim() || null, latitude: dto.latitude, longitude: dto.longitude, locationConfirmed: dto.locationConfirmed ?? court.locationConfirmed, courtType: dto.courtType,
      trinquetShareMaterial: dto.courtType === CommunityCourtType.TRINQUET ? dto.trinquetShareMaterial ?? null : null,
      trinquetShareMaterialOther: dto.courtType === CommunityCourtType.TRINQUET && dto.trinquetShareMaterial === TrinquetShareMaterial.OTHER ? dto.trinquetShareMaterialOther?.trim() || null : null,
      frontonWallOrientation: dto.courtType === CommunityCourtType.FRONTON ? dto.frontonWallOrientation ?? null : null,
      frontonTambur: dto.courtType === CommunityCourtType.FRONTON ? dto.frontonTambur ?? null : null,
      frontonHasCacerola: dto.courtType === CommunityCourtType.FRONTON ? dto.frontonHasCacerola ?? false : null,
      frontonBackType: dto.courtType === CommunityCourtType.FRONTON ? dto.frontonBackType ?? null : null,
      frontonReboundMaterial: dto.courtType === CommunityCourtType.FRONTON && dto.frontonBackType === FrontonBackType.REBOUND ? dto.frontonReboundMaterial?.trim() || null : null,
      frontisFinish: dto.frontisFinish, courtColor: dto.courtColor, history: dto.history?.trim() || null, inaugurationDate: dto.inaugurationDate ?? null,
      contactName: dto.contactName?.trim() || null, contactPhone: dto.contactPhone?.trim() || null,
      contactEmail: dto.contactEmail?.trim().toLocaleLowerCase('en') || null,
      contactUrl: safeNormalizeContactWebsite(dto.contactUrl), contactInstagram: safeNormalizeInstagramProfile(dto.contactInstagram),
      hasSchool: dto.hasSchool, hasCourtKeeper: dto.hasCourtKeeper, currentlyInUse: dto.currentlyInUse, needsReview: dto.needsReview ?? court.needsReview,
      lengthMeters: dto.lengthMeters ?? null, widthMeters: dto.widthMeters ?? null, active: dto.active,
      ...(crestStoredName && crestFile ? { crestStoredName, crestOriginalName: crestFile.originalname.slice(0, 220), crestMimeType: 'image/webp' } : {}),
    });
    court.playerGroups = dto.playerGroups.map((group) => Object.assign(new CommunityCourtPlayerGroup(), {
      courtId: id, gender: group.gender, minAge: group.minAge ?? null, maxAge: group.maxAge ?? null, playerCount: group.playerCount,
    }));
    court.photos = [...(court.photos ?? []), ...storedPhotos.map(({ file, storedName }, index) => Object.assign(new CommunityCourtPhoto(), {
      courtId: id, storedName, originalName: file.originalname.slice(0, 220), mimeType: 'image/jpeg', sortOrder: (court.photos?.length ?? 0) + index,
    }))];
    try {
      await this.courts.manager.transaction(async (manager) => {
        await manager.delete(CommunityCourtPlayerGroup, { courtId: id });
        await manager.save(CommunityCourt, court);
      });
      const updated = await this.adminGet(id);
      if (crestStoredName && previousCrestStoredName && previousCrestStoredName !== crestStoredName) await removeCommunityCourtPhoto(previousCrestStoredName);
      return updated;
    } catch (error) {
      await Promise.all([...storedPhotos.map((photo) => photo.storedName), crestStoredName].filter((name): name is string => Boolean(name)).map(removeCommunityCourtPhoto));
      throw error;
    }
  }

  async adminDelete(id: number) {
    const court = await this.courts.findOne({ where: { id }, relations: { photos: true } });
    if (!court) throw new NotFoundException('Cancha no encontrada.');
    const storedNames = [court.crestStoredName, ...(court.photos ?? []).map((photo) => photo.storedName)].filter((name): name is string => Boolean(name));
    await this.courts.delete(id);
    await Promise.all(storedNames.map(removeCommunityCourtPhoto));
    return { id };
  }

  async crest(courtId: number) {
    const court = await this.courts.findOne({ where: { id: courtId, active: true } });
    if (!court?.crestStoredName) throw new NotFoundException('Escudo no encontrado.');
    try {
      return {
        buffer: await readCommunityCourtPhoto(court.crestStoredName),
        mimeType: court.crestMimeType ?? 'image/webp',
        originalName: court.crestOriginalName ?? 'escudo.webp',
      };
    } catch {
      throw new NotFoundException('Escudo no encontrado.');
    }
  }

  async photo(courtId: number, photoId: number) {
    const photo = await this.photos.findOne({ where: { id: photoId, courtId }, relations: { court: true } });
    if (!photo?.court.active) throw new NotFoundException('Foto no encontrada.');
    try {
      const buffer = isFrontonsNetSource(photo.court.sourceName, photo.court.sourceUrl)
        ? await readFrontonsNetCommunityCourtPhoto(photo.storedName)
        : await readCommunityCourtPhoto(photo.storedName);
      return { buffer, mimeType: photo.mimeType, originalName: photo.originalName };
    } catch {
      throw new NotFoundException('Foto no encontrada.');
    }
  }

  async geocode(query: string, countryCode?: string) {
    const normalizedQuery = query.trim();
    const normalizedCountryCode = countryCode?.trim().toLocaleLowerCase('en');
    const cacheKey = `${normalize(normalizedQuery)}|${normalizedCountryCode ?? ''}`;
    const cached = this.geocodeCache.get(cacheKey);
    if (cached) return cached;

    const request = this.geocodeQueue.then(async () => {
      const waitMs = Math.max(0, this.nextGeocodeAt - Date.now());
      if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
      this.nextGeocodeAt = Date.now() + 1_000;
      const parameters = new URLSearchParams({ q: normalizedQuery, format: 'jsonv2', limit: '1', addressdetails: '1', 'accept-language': 'es' });
      if (normalizedCountryCode) parameters.set('countrycodes', normalizedCountryCode);
      const baseUrl = process.env.NOMINATIM_BASE_URL?.trim() || 'https://nominatim.openstreetmap.org';
      let response: Response;
      try {
        response = await fetch(`${baseUrl.replace(/\/$/, '')}/search?${parameters.toString()}`, {
          headers: {
            Accept: 'application/json',
            'Accept-Language': 'es',
            'User-Agent': process.env.NOMINATIM_USER_AGENT?.trim() || 'CopaLeyendas/1.0 (https://copaleyendas.com.ar)',
            Referer: 'https://copaleyendas.com.ar/',
          },
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        throw new ServiceUnavailableException('El buscador de localidades no está disponible en este momento. Podés marcar la cancha manualmente en el mapa.');
      }
      if (!response.ok) throw new ServiceUnavailableException('El buscador de localidades no está disponible en este momento. Podés marcar la cancha manualmente en el mapa.');
      const [result] = await response.json() as Array<{ lat: string; lon: string; display_name: string }>;
      if (!result || !Number.isFinite(Number(result.lat)) || !Number.isFinite(Number(result.lon))) throw new NotFoundException('No encontramos esa localidad. Probá agregando una dirección o marcala manualmente en el mapa.');
      const location = { latitude: Number(result.lat), longitude: Number(result.lon), displayName: result.display_name };
      if (this.geocodeCache.size >= 200) this.geocodeCache.delete(this.geocodeCache.keys().next().value as string);
      this.geocodeCache.set(cacheKey, location);
      return location;
    });
    this.geocodeQueue = request.then(() => undefined, () => undefined);
    return request;
  }

  private validateGroups(dto: CreateCommunityCourtDto) {
    for (const group of dto.playerGroups) {
      if (group.minAge !== undefined && group.maxAge !== undefined && group.minAge !== null && group.maxAge !== null && group.minAge > group.maxAge) {
        throw new BadRequestException('La edad mínima no puede ser mayor que la edad máxima.');
      }
    }
  }
}

function publicCourt(court: CommunityCourt) {
  const playerGroups = [...(court.playerGroups ?? [])].sort((left, right) => left.gender.localeCompare(right.gender) || (left.minAge ?? -1) - (right.minAge ?? -1));
  const frontonsNetSource = isFrontonsNetSource(court.sourceName, court.sourceUrl);
  return {
    id: court.id, name: court.name, organizationType: court.organizationType, institutionName: court.institutionName, country: court.country, province: court.province, locality: court.locality,
    crestUrl: court.crestStoredName ? `/api/public/court-directory/${court.id}/crest?v=${encodeURIComponent(court.crestStoredName)}` : null,
    address: court.address, latitude: Number(court.latitude), longitude: Number(court.longitude), locationConfirmed: court.locationConfirmed, sourceName: court.sourceName, sourceUrl: court.sourceUrl,
    courtType: court.courtType,
    trinquetShareMaterial: court.trinquetShareMaterial, trinquetShareMaterialOther: court.trinquetShareMaterialOther,
    frontonWallOrientation: court.frontonWallOrientation, frontonTambur: court.frontonTambur, frontonHasCacerola: court.frontonHasCacerola,
    frontonBackType: court.frontonBackType, frontonReboundMaterial: court.frontonReboundMaterial,
    frontisFinish: court.frontisFinish, courtColor: court.courtColor, history: court.history, inaugurationDate: court.inaugurationDate,
    contactName: court.contactName, contactPhone: court.contactPhone, contactEmail: court.contactEmail, contactUrl: court.contactUrl, contactInstagram: court.contactInstagram,
    hasSchool: court.hasSchool, hasCourtKeeper: court.hasCourtKeeper, currentlyInUse: court.currentlyInUse, needsReview: court.needsReview,
    lengthMeters: court.lengthMeters === null ? null : Number(court.lengthMeters), widthMeters: court.widthMeters === null ? null : Number(court.widthMeters),
    playerGroups: playerGroups.map(({ id, gender, minAge, maxAge, playerCount }) => ({ id, gender, minAge, maxAge, playerCount })),
    photos: [...(court.photos ?? [])].sort((left, right) => left.sortOrder - right.sortOrder || left.id - right.id).map((photo) => ({
      id: photo.id, url: `/api/public/court-directory/${court.id}/photos/${photo.id}${frontonsNetSource ? '?v=frontons-watermark-1' : ''}`, originalName: photo.originalName,
    })),
    totalPlayers: playerGroups.reduce((total, group) => total + group.playerCount, 0), createdAt: court.createdAt,
  };
}

function publicCatalogCourt(court: CommunityCourt, groups: CommunityCourtPlayerGroup[], photoCount: number) {
  const playerGroups = [...groups].sort((left, right) => left.gender.localeCompare(right.gender) || (left.minAge ?? -1) - (right.minAge ?? -1));
  return {
    id: court.id,
    name: court.name,
    organizationType: court.organizationType,
    institutionName: court.institutionName,
    country: court.country,
    province: court.province,
    locality: court.locality,
    address: court.address,
    courtType: court.courtType,
    inaugurationDate: court.inaugurationDate,
    hasContact: Boolean(court.contactName || court.contactPhone || court.contactEmail || court.contactUrl || court.contactInstagram),
    hasPhotos: photoCount > 0,
    hasSchool: court.hasSchool,
    currentlyInUse: court.currentlyInUse,
    needsReview: court.needsReview,
    latitude: Number(court.latitude),
    longitude: Number(court.longitude),
    locationConfirmed: court.locationConfirmed,
    sourceName: isFrontonsNetSource(court.sourceName, court.sourceUrl) ? 'Frontons.net' : court.sourceName,
    playerGroups: playerGroups.map(({ id, gender, minAge, maxAge, playerCount }) => ({ id, gender, minAge, maxAge, playerCount })),
    totalPlayers: playerGroups.reduce((total, group) => total + group.playerCount, 0),
    createdAt: court.createdAt,
    searchText: normalize([court.name, court.institutionName, court.organizationType, court.courtType, court.locality, court.province, court.country, court.address].filter(Boolean).join(' ')),
  };
}

function directoryStatsFromSummaries(courts: Array<Pick<CommunityCourt, 'country' | 'province' | 'locality'>>, players: number) {
  const countries = new Map<string, { country: string; count: number }>();
  for (const court of courts) {
    const key = normalize(court.country);
    const current = countries.get(key);
    countries.set(key, { country: current?.country ?? court.country.trim(), count: (current?.count ?? 0) + 1 });
  }
  return {
    courts: courts.length,
    localities: new Set(courts.map((court) => `${normalize(court.country)}|${normalize(court.province)}|${normalize(court.locality)}`)).size,
    players,
    byCountry: [...countries.values()].sort((left, right) => right.count - left.count || left.country.localeCompare(right.country, 'es', { sensitivity: 'base' })),
  };
}

function directoryStats(courts: ReturnType<typeof publicCatalogCourt>[]) {
  const countries = new Map<string, { country: string; count: number }>();
  for (const court of courts) {
    const key = normalize(court.country);
    const current = countries.get(key);
    countries.set(key, { country: current?.country ?? court.country.trim(), count: (current?.count ?? 0) + 1 });
  }
  return {
    courts: courts.length,
    localities: new Set(courts.map((court) => `${normalize(court.country)}|${normalize(court.province)}|${normalize(court.locality)}`)).size,
    players: courts.reduce((total, court) => total + court.totalPlayers, 0),
    byCountry: [...countries.values()].sort((left, right) => right.count - left.count || left.country.localeCompare(right.country, 'es', { sensitivity: 'base' })),
  };
}

function adminCourt(court: CommunityCourt) {
  return { ...publicCourt(court), active: court.active };
}

function adminCourtSummary(court: CommunityCourt) {
  return {
    id: court.id,
    name: court.name,
    organizationType: court.organizationType,
    institutionName: court.institutionName,
    country: court.country,
    province: court.province,
    locality: court.locality,
    courtType: court.courtType,
    locationConfirmed: court.locationConfirmed,
    currentlyInUse: court.currentlyInUse,
    needsReview: court.needsReview,
    active: court.active,
  };
}

export type DuplicateCourtRecord = Pick<CommunityCourt,
  'id' | 'name' | 'institutionName' | 'country' | 'province' | 'locality' | 'address' | 'latitude' | 'longitude' | 'courtType' | 'sourceName' | 'sourceUrl' | 'active'
>;

export interface CommunityCourtDuplicatePair {
  left: DuplicateCourtRecord;
  right: DuplicateCourtRecord;
  distanceMeters: number;
  confidence: 'HIGH' | 'MEDIUM';
  reasons: string[];
}

export function findCommunityCourtDuplicatePairs(courts: DuplicateCourtRecord[]): CommunityCourtDuplicatePair[] {
  const cellSize = 0.002;
  const grid = new Map<string, DuplicateCourtRecord[]>();
  const pairs: CommunityCourtDuplicatePair[] = [];
  for (const court of courts) {
    if (!Number.isFinite(Number(court.latitude)) || !Number.isFinite(Number(court.longitude))) continue;
    const latitudeCell = Math.floor(Number(court.latitude) / cellSize);
    const longitudeCell = Math.floor(Number(court.longitude) / cellSize);
    for (let latitudeOffset = -2; latitudeOffset <= 2; latitudeOffset += 1) {
      for (let longitudeOffset = -2; longitudeOffset <= 2; longitudeOffset += 1) {
        const nearby = grid.get(`${latitudeCell + latitudeOffset}|${longitudeCell + longitudeOffset}`) ?? [];
        for (const other of nearby) {
          const match = duplicateMatch(other, court);
          if (match) pairs.push({ left: other, right: court, ...match });
        }
      }
    }
    const key = `${latitudeCell}|${longitudeCell}`;
    grid.set(key, [...(grid.get(key) ?? []), court]);
  }
  return pairs.sort((left, right) => (
    (left.confidence === right.confidence ? 0 : left.confidence === 'HIGH' ? -1 : 1)
    || left.distanceMeters - right.distanceMeters
    || `${left.left.country}|${left.left.locality}|${left.left.name}`.localeCompare(`${right.left.country}|${right.left.locality}|${right.left.name}`, 'es')
  ));
}

export function buildDuplicateClusters(pairs: CommunityCourtDuplicatePair[]) {
  const parents = new Map<number, number>();
  const recordsById = new Map<number, DuplicateCourtRecord>();
  const find = (id: number): number => {
    const parent = parents.get(id) ?? id;
    if (parent === id) { parents.set(id, id); return id; }
    const root = find(parent);
    parents.set(id, root);
    return root;
  };
  const union = (left: number, right: number) => {
    const leftRoot = find(left);
    const rightRoot = find(right);
    if (leftRoot !== rightRoot) parents.set(Math.max(leftRoot, rightRoot), Math.min(leftRoot, rightRoot));
  };
  for (const pair of pairs) {
    recordsById.set(pair.left.id, pair.left);
    recordsById.set(pair.right.id, pair.right);
    union(pair.left.id, pair.right.id);
  }
  const clusters = new Map<number, number[]>();
  for (const id of parents.keys()) {
    const root = find(id);
    clusters.set(root, [...(clusters.get(root) ?? []), id]);
  }
  return [...clusters.values()]
    .map((cluster) => cluster.sort((left, right) => left - right))
    .filter((cluster) => new Set(cluster.map((id) => sourceCourtSubtype(recordsById.get(id)?.sourceUrl ?? null)).filter(Boolean)).size <= 1)
    .sort((left, right) => left[0] - right[0]);
}

function duplicateMatch(left: DuplicateCourtRecord, right: DuplicateCourtRecord) {
  if (normalize(left.country) !== normalize(right.country) || left.courtType !== right.courtType) return null;
  const leftSubtype = sourceCourtSubtype(left.sourceUrl);
  const rightSubtype = sourceCourtSubtype(right.sourceUrl);
  if (leftSubtype && rightSubtype && leftSubtype !== rightSubtype) return null;
  const distanceMeters = Math.round(haversineMeters(left, right));
  if (distanceMeters > 250) return null;
  const sameLocality = normalize(left.locality) === normalize(right.locality);
  const sameName = normalize(left.name) === normalize(right.name) || normalize(left.institutionName) === normalize(right.institutionName);
  const sameAddress = Boolean(left.address && right.address && normalize(left.address) === normalize(right.address));
  const sameSubtype = Boolean(leftSubtype && rightSubtype && leftSubtype === rightSubtype);
  const sameSource = Boolean(left.sourceUrl && right.sourceUrl && normalizeSourceUrl(left.sourceUrl) === normalizeSourceUrl(right.sourceUrl));
  if (!(
    (distanceMeters <= 25 && (sameSubtype || sameName || sameAddress))
    || (distanceMeters <= 80 && sameLocality && (sameSubtype || sameName || sameAddress))
    || (sameLocality && sameAddress)
  )) return null;
  const reasons: string[] = [];
  if (distanceMeters <= 25) reasons.push(`Están a ${distanceMeters} m.`);
  else reasons.push(`Están a ${distanceMeters} m en la misma localidad.`);
  if (sameSubtype) reasons.push(`Coincide el subtipo ${sourceCourtSubtypeLabel(leftSubtype)}.`);
  if (sameName) reasons.push('Coinciden el nombre o la institución.');
  if (sameAddress) reasons.push('Coincide la dirección.');
  const sameIdentity = distanceMeters <= 80 && sameLocality && sameName && sameAddress;
  const highConfidence = sameSource || sameIdentity;
  return { distanceMeters, confidence: highConfidence ? 'HIGH' as const : 'MEDIUM' as const, reasons };
}

function duplicateCourtSummary(court: DuplicateCourtRecord, photoCount: number) {
  return { ...court, latitude: Number(court.latitude), longitude: Number(court.longitude), photoCount, sourceSubtype: sourceCourtSubtypeLabel(sourceCourtSubtype(court.sourceUrl)) };
}

function sourceCourtSubtype(sourceUrl: string | null) {
  const source = normalize(sourceUrl ?? '').replace(/_/g, '-');
  if (source.includes('trinquete')) return 'TRINQUETE';
  if (source.includes('fronton-plaza-libre') || source.includes('fronton-de-plaza-libre')) return 'PLAZA_LIBRE';
  if (source.includes('fronton-pared-izquierda') || source.includes('fronton-de-pared-izquierda')) return 'PARED_IZQUIERDA';
  return null;
}

function sourceCourtSubtypeLabel(subtype: string | null) {
  return ({ TRINQUETE: 'trinquete', PLAZA_LIBRE: 'frontón de plaza libre', PARED_IZQUIERDA: 'frontón de pared izquierda' } as Record<string, string>)[subtype ?? ''] ?? null;
}

function haversineMeters(left: Pick<CommunityCourt, 'latitude' | 'longitude'>, right: Pick<CommunityCourt, 'latitude' | 'longitude'>) {
  const toRadians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = toRadians(Number(right.latitude) - Number(left.latitude));
  const longitudeDelta = toRadians(Number(right.longitude) - Number(left.longitude));
  const a = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(toRadians(Number(left.latitude))) * Math.cos(toRadians(Number(right.latitude))) * Math.sin(longitudeDelta / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function chooseBulkDuplicateKeeper(courts: CommunityCourt[]) {
  return [...courts].sort((left, right) => duplicateKeeperScore(right) - duplicateKeeperScore(left) || left.id - right.id)[0];
}

function duplicateKeeperScore(court: CommunityCourt) {
  const usefulFields: Array<keyof CommunityCourt> = [
    'address', 'history', 'inaugurationDate', 'contactName', 'contactPhone', 'contactEmail', 'contactUrl', 'contactInstagram',
    'trinquetShareMaterial', 'frontonWallOrientation', 'frontonTambur', 'frontonBackType', 'frontisFinish', 'courtColor', 'lengthMeters', 'widthMeters',
  ];
  const record = court as unknown as Record<string, unknown>;
  const completeness = usefulFields.filter((field) => record[field] !== null && record[field] !== '' && record[field] !== undefined).length;
  return (court.photos?.length ?? 0) * 100_000
    + (court.crestStoredName ? 10_000 : 0)
    + completeness * 100
    + (court.locationConfirmed ? 10 : 0)
    + (court.active ? 1 : 0);
}

async function mergeDuplicateEntities(manager: EntityManager, keep: CommunityCourt, remove: CommunityCourt) {
  const discardedCrest = keep.crestStoredName && remove.crestStoredName ? remove.crestStoredName : null;
  const changes = mergeMissingCourtData(keep, remove);
  changes.active = keep.active || remove.active;
  changes.locationConfirmed = keep.locationConfirmed || remove.locationConfirmed;
  changes.needsReview = keep.needsReview || remove.needsReview;
  const aliases = new Set([...(keep.sourceAliases ?? []), ...(remove.sourceAliases ?? [])]);
  if (keep.sourceUrl && remove.sourceUrl && normalizeSourceUrl(keep.sourceUrl) !== normalizeSourceUrl(remove.sourceUrl)) aliases.add(remove.sourceUrl);
  if (!keep.sourceUrl && remove.sourceUrl) changes.sourceUrl = remove.sourceUrl;
  const primarySourceUrl = changes.sourceUrl ?? keep.sourceUrl;
  changes.sourceAliases = [...aliases].filter((alias) => !primarySourceUrl || normalizeSourceUrl(alias) !== normalizeSourceUrl(primarySourceUrl));
  if (!keep.crestStoredName && remove.crestStoredName) {
    changes.crestStoredName = remove.crestStoredName;
    changes.crestOriginalName = remove.crestOriginalName;
    changes.crestMimeType = remove.crestMimeType;
  }

  await transferDuplicatePhotos(manager, keep, remove);
  await mergeDuplicatePlayerGroups(manager, keep, remove);
  await manager.update(CommunityCourt, { id: keep.id }, changes);
  await manager.delete(CommunityCourt, { id: remove.id });
  Object.assign(keep, changes);
  return discardedCrest;
}

function mergeMissingCourtData(keep: CommunityCourt, remove: CommunityCourt): Partial<CommunityCourt> {
  const changes: Partial<CommunityCourt> = {};
  const fields: Array<keyof CommunityCourt> = [
    'organizationType', 'address', 'trinquetShareMaterial', 'trinquetShareMaterialOther', 'frontonWallOrientation', 'frontonTambur',
    'frontonHasCacerola', 'frontonBackType', 'frontonReboundMaterial', 'frontisFinish', 'courtColor', 'history', 'inaugurationDate',
    'contactName', 'contactPhone', 'contactEmail', 'contactUrl', 'contactInstagram', 'lengthMeters', 'widthMeters', 'sourceName',
  ];
  const target = changes as Record<string, unknown>;
  const current = keep as unknown as Record<string, unknown>;
  const discarded = remove as unknown as Record<string, unknown>;
  for (const field of fields) if ((current[field] === null || current[field] === '') && discarded[field] !== null && discarded[field] !== '') target[field] = discarded[field];
  return changes;
}

async function transferDuplicatePhotos(manager: EntityManager, keep: CommunityCourt, remove: CommunityCourt) {
  const start = (keep.photos ?? []).reduce((maximum, photo) => Math.max(maximum, photo.sortOrder + 1), 0);
  for (const [index, photo] of (remove.photos ?? []).entries()) {
    await manager.update(CommunityCourtPhoto, { id: photo.id }, { courtId: keep.id, sortOrder: start + index });
    photo.courtId = keep.id;
    photo.sortOrder = start + index;
    keep.photos = [...(keep.photos ?? []), photo];
  }
}

async function mergeDuplicatePlayerGroups(manager: EntityManager, keep: CommunityCourt, remove: CommunityCourt) {
  for (const group of remove.playerGroups ?? []) {
    const existing = (keep.playerGroups ?? []).find((candidate) => candidate.gender === group.gender && candidate.minAge === group.minAge && candidate.maxAge === group.maxAge);
    if (existing) {
      if (group.playerCount > existing.playerCount) {
        await manager.update(CommunityCourtPlayerGroup, { id: existing.id }, { playerCount: group.playerCount });
        existing.playerCount = group.playerCount;
      }
      await manager.delete(CommunityCourtPlayerGroup, { id: group.id });
    } else {
      await manager.update(CommunityCourtPlayerGroup, { id: group.id }, { courtId: keep.id });
      group.courtId = keep.id;
      keep.playerGroups = [...(keep.playerGroups ?? []), group];
    }
  }
}

function normalizeSourceUrl(value: string) {
  return value.trim().replace(/\/$/, '');
}

export function isFrontonsNetSource(sourceName?: string | null, sourceUrl?: string | null) {
  if (normalize(sourceName ?? '').replace(/\s/g, '').includes('frontons.net')) return true;
  if (!sourceUrl) return false;
  try {
    const hostname = new URL(sourceUrl).hostname.toLocaleLowerCase('en').replace(/^www\./, '');
    return hostname === 'frontons.net' || hostname.endsWith('.frontons.net');
  } catch {
    return normalize(sourceUrl).includes('frontons.net');
  }
}

function normalize(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
}

function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function normalizeContactWebsite(value?: string | null) {
  const entered = value?.trim();
  if (!entered) return null;
  const candidate = /^https?:\/\//i.test(entered) ? entered : `https://${entered}`;
  try {
    const url = new URL(candidate);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.')) throw new Error('invalid');
    return url.toString();
  } catch {
    throw new BadRequestException('La web no parece válida. Ingresá algo como club.com.ar, sin necesidad de agregar https://.');
  }
}

export function normalizeInstagramProfile(value?: string | null) {
  const entered = value?.trim();
  if (!entered) return null;
  let username = entered.replace(/^@/, '');
  if (/^(?:https?:\/\/)?(?:www\.)?instagram\.com\//i.test(username)) {
    try {
      const url = new URL(/^https?:\/\//i.test(username) ? username : `https://${username}`);
      username = url.pathname.split('/').filter(Boolean)[0] ?? '';
    } catch {
      username = '';
    }
  }
  if (!/^[a-zA-Z0-9._]{1,30}$/.test(username)) {
    throw new BadRequestException('El Instagram no parece válido. Ingresá solamente el usuario, por ejemplo museopelotari.');
  }
  return `https://www.instagram.com/${username}/`;
}

function safeNormalizeContactWebsite(value?: string | null) {
  try { return normalizeContactWebsite(value); } catch { return null; }
}

function safeNormalizeInstagramProfile(value?: string | null) {
  try { return normalizeInstagramProfile(value); } catch { return null; }
}
