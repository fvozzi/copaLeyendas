import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CommunityCourtPlayerGroup } from './community-court-player-group.entity';
import { CommunityCourtPhoto } from './community-court-photo.entity';
import { readCommunityCourtPhoto, removeCommunityCourtPhoto, storeCommunityCourtCrest, storeCommunityCourtPhoto } from './community-court-photo-storage';
import { CommunityCourt, CommunityCourtType, FrontonBackType, TrinquetShareMaterial } from './community-court.entity';
import { CreateCommunityCourtDto, QueryCommunityCourtsDto, UpdateCommunityCourtDto } from './court-directory.dto';

@Injectable()
export class CourtDirectoryService {
  private readonly geocodeCache = new Map<string, { latitude: number; longitude: number; displayName: string }>();
  private geocodeQueue = Promise.resolve();
  private nextGeocodeAt = 0;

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
      hasSchool: dto.hasSchool, hasCourtKeeper: dto.hasCourtKeeper, currentlyInUse: dto.currentlyInUse,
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

  async adminList(filters: { page?: string; pageSize?: string; search?: string; country?: string; location?: string } = {}) {
    const page = positiveInteger(filters.page, 1);
    const pageSize = Math.min(200, positiveInteger(filters.pageSize, 100));
    const query = this.courts.createQueryBuilder('court')
      .select([
        'court.id', 'court.name', 'court.organizationType', 'court.institutionName', 'court.country', 'court.province',
        'court.locality', 'court.courtType', 'court.locationConfirmed', 'court.active',
      ])
      .orderBy('court.country', 'ASC')
      .addOrderBy('court.province', 'ASC')
      .addOrderBy('court.locality', 'ASC')
      .addOrderBy('court.name', 'ASC');
    const country = filters.country?.trim();
    if (country) query.andWhere('court.country = :country', { country });
    if (filters.location === 'CONFIRMED') query.andWhere('court.locationConfirmed = :locationConfirmed', { locationConfirmed: true });
    if (filters.location === 'PENDING') query.andWhere('court.locationConfirmed = :locationConfirmed', { locationConfirmed: false });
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
    court.active = true;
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
      hasSchool: dto.hasSchool, hasCourtKeeper: dto.hasCourtKeeper, currentlyInUse: dto.currentlyInUse,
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
      return { buffer: await readCommunityCourtPhoto(photo.storedName), mimeType: photo.mimeType, originalName: photo.originalName };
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
    hasSchool: court.hasSchool, hasCourtKeeper: court.hasCourtKeeper, currentlyInUse: court.currentlyInUse,
    lengthMeters: court.lengthMeters === null ? null : Number(court.lengthMeters), widthMeters: court.widthMeters === null ? null : Number(court.widthMeters),
    playerGroups: playerGroups.map(({ id, gender, minAge, maxAge, playerCount }) => ({ id, gender, minAge, maxAge, playerCount })),
    photos: [...(court.photos ?? [])].sort((left, right) => left.sortOrder - right.sortOrder || left.id - right.id).map((photo) => ({
      id: photo.id, url: `/api/public/court-directory/${court.id}/photos/${photo.id}`, originalName: photo.originalName,
    })),
    totalPlayers: playerGroups.reduce((total, group) => total + group.playerCount, 0), createdAt: court.createdAt,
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
    active: court.active,
  };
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
