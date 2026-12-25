import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AgendaEntry, AgendaEntryType } from './agenda-entry.entity';
import { CreateAgendaEntryDto, CreateCalendarDto, UpdateAgendaEntryDto } from './agenda.dto';
import { EventCalendar } from './event-calendar.entity';
import { FriendlyTournament } from './friendly-tournament.entity';
import { FriendlyTournamentPhoto } from './friendly-tournament-photo.entity';
import { readAgendaImage, removeAgendaImage, storeAgendaImage } from './agenda-media-storage';

type AgendaFiles = { flyer?: Express.Multer.File; photos?: Express.Multer.File[] };

@Injectable()
export class AgendaService {
  constructor(
    @InjectRepository(EventCalendar) private readonly calendars: Repository<EventCalendar>,
    @InjectRepository(AgendaEntry) private readonly entries: Repository<AgendaEntry>,
    @InjectRepository(FriendlyTournament) private readonly friendly: Repository<FriendlyTournament>,
    @InjectRepository(FriendlyTournamentPhoto) private readonly photos: Repository<FriendlyTournamentPhoto>,
  ) {}

  async publicCalendar(year?: number) {
    const calendars = await this.calendars.find({
      where: year ? { year, published: true } : { published: true },
      relations: { entries: { friendlyTournament: true, tournament: true } },
      order: { year: 'DESC', entries: { startsAt: 'ASC' } },
    });
    return calendars.map((calendar) => publicCalendar(calendar));
  }

  async adminCalendars() {
    return this.calendars.find({
      relations: { entries: { friendlyTournament: { photos: true }, tournament: true } },
      order: { year: 'DESC', entries: { startsAt: 'ASC' } },
    }).then((calendars) => calendars.map((calendar) => adminCalendar(calendar)));
  }

  async createCalendar(dto: CreateCalendarDto) {
    if (await this.calendars.findOneBy({ year: dto.year })) throw new BadRequestException('Ya existe un calendario para ese año.');
    return this.calendars.save(this.calendars.create({ year: dto.year, title: dto.title.trim(), published: dto.published ?? true }));
  }

  async createEntry(dto: CreateAgendaEntryDto, files: AgendaFiles) {
    this.validateDates(dto.startsAt, dto.endsAt);
    if (!files.flyer) throw new BadRequestException('El flyer es obligatorio para publicar una fecha.');
    if (!await this.calendars.findOneBy({ id: dto.calendarId })) throw new NotFoundException('Calendario no encontrado.');
    let flyerStoredName: string | null = null;
    const photoNames: string[] = [];
    try {
      if (files.flyer) flyerStoredName = await storeAgendaImage(files.flyer.buffer);
      for (const photo of files.photos ?? []) photoNames.push(await storeAgendaImage(photo.buffer));
      const entry = await this.entries.save(this.entries.create({
        calendarId: dto.calendarId, type: dto.type, title: dto.title.trim(), description: optional(dto.description), startsAt: dto.startsAt, endsAt: dto.endsAt,
        placeName: dto.placeName.trim(), address: optional(dto.address), locality: dto.locality.trim(), province: dto.province.trim(), country: dto.country.trim(),
        latitude: dto.latitude ?? null, longitude: dto.longitude ?? null, tournamentId: dto.type === AgendaEntryType.COPA_LEYENDAS ? dto.tournamentId ?? null : null,
        flyerStoredName, flyerOriginalName: files.flyer?.originalname ?? null, published: dto.published ?? true,
      }));
      if (dto.type === AgendaEntryType.FRIENDLY) {
        const friendly = await this.friendly.save(this.friendly.create({ agendaEntryId: entry.id, slug: await this.uniqueSlug(dto.friendlySlug || dto.title), summary: optional(dto.friendlySummary) }));
        if (photoNames.length) await this.photos.save(photoNames.map((storedName, index) => this.photos.create({ friendlyTournamentId: friendly.id, storedName, originalName: files.photos![index].originalname, caption: null, takenAt: null, sortOrder: index })));
      }
      return this.getAdminEntry(entry.id);
    } catch (error) {
      await Promise.all([flyerStoredName, ...photoNames].filter((name): name is string => Boolean(name)).map(removeAgendaImage));
      throw error;
    }
  }

  async updateEntry(id: number, dto: UpdateAgendaEntryDto, files: AgendaFiles) {
    const entry = await this.entries.findOne({ where: { id }, relations: { friendlyTournament: { photos: true } } });
    if (!entry) throw new NotFoundException('Entrada de calendario no encontrada.');
    const startsAt = dto.startsAt ?? entry.startsAt; const endsAt = dto.endsAt ?? entry.endsAt;
    this.validateDates(startsAt, endsAt);
    const previousFlyer = entry.flyerStoredName;
    let replacementFlyer: string | null = null; const newPhotoNames: string[] = [];
    try {
      if (files.flyer) replacementFlyer = await storeAgendaImage(files.flyer.buffer);
      for (const photo of files.photos ?? []) newPhotoNames.push(await storeAgendaImage(photo.buffer));
      Object.assign(entry, {
        calendarId: dto.calendarId ?? entry.calendarId, type: dto.type ?? entry.type, title: dto.title?.trim() ?? entry.title,
        description: dto.description === undefined ? entry.description : optional(dto.description), startsAt, endsAt,
        placeName: dto.placeName?.trim() ?? entry.placeName, address: dto.address === undefined ? entry.address : optional(dto.address),
        locality: dto.locality?.trim() ?? entry.locality, province: dto.province?.trim() ?? entry.province, country: dto.country?.trim() ?? entry.country,
        latitude: dto.latitude === undefined ? entry.latitude : dto.latitude, longitude: dto.longitude === undefined ? entry.longitude : dto.longitude,
        tournamentId: (dto.type ?? entry.type) === AgendaEntryType.COPA_LEYENDAS ? dto.tournamentId ?? entry.tournamentId : null,
        published: dto.published ?? entry.published,
        flyerStoredName: replacementFlyer ?? entry.flyerStoredName, flyerOriginalName: files.flyer?.originalname ?? entry.flyerOriginalName,
      });
      await this.entries.save(entry);
      let friendly = entry.friendlyTournament;
      if (entry.type === AgendaEntryType.FRIENDLY) {
        friendly ??= await this.friendly.save(this.friendly.create({ agendaEntryId: entry.id, slug: await this.uniqueSlug(dto.friendlySlug || entry.title), summary: null }));
        if (dto.friendlySummary !== undefined) friendly.summary = optional(dto.friendlySummary);
        if (dto.friendlySlug && slugify(dto.friendlySlug) !== friendly.slug) friendly.slug = await this.uniqueSlug(dto.friendlySlug, friendly.id);
        await this.friendly.save(friendly);
        if (newPhotoNames.length) {
          const offset = friendly.photos?.length ?? 0;
          await this.photos.save(newPhotoNames.map((storedName, index) => this.photos.create({ friendlyTournamentId: friendly!.id, storedName, originalName: files.photos![index].originalname, caption: null, takenAt: null, sortOrder: offset + index })));
        }
      } else if (friendly) {
        await Promise.all((friendly.photos ?? []).map((photo) => removeAgendaImage(photo.storedName)));
        await this.friendly.remove(friendly);
      }
      if (replacementFlyer && previousFlyer) await removeAgendaImage(previousFlyer);
      return this.getAdminEntry(id);
    } catch (error) {
      await Promise.all([replacementFlyer, ...newPhotoNames].filter((name): name is string => Boolean(name)).map(removeAgendaImage));
      throw error;
    }
  }

  async removeEntry(id: number) {
    const entry = await this.entries.findOne({ where: { id }, relations: { friendlyTournament: { photos: true } } });
    if (!entry) throw new NotFoundException('Entrada de calendario no encontrada.');
    await this.entries.remove(entry);
    await Promise.all([entry.flyerStoredName, ...(entry.friendlyTournament?.photos ?? []).map((photo) => photo.storedName)].filter((name): name is string => Boolean(name)).map(removeAgendaImage));
    return { id };
  }

  async publicFriendly(slug: string) {
    const friendly = await this.friendly.findOne({ where: { slug }, relations: { agendaEntry: { calendar: true }, photos: true } });
    if (!friendly?.agendaEntry.published || !friendly.agendaEntry.calendar.published) throw new NotFoundException('Torneo amigo no encontrado.');
    return publicFriendly(friendly);
  }

  async flyer(id: number) {
    const entry = await this.entries.findOne({ where: { id, published: true }, relations: { calendar: true } });
    if (!entry?.calendar.published || !entry.flyerStoredName) throw new NotFoundException('Flyer no encontrado.');
    return { buffer: await readAgendaImage(entry.flyerStoredName), filename: entry.flyerOriginalName ?? 'flyer.jpg' };
  }

  async friendlyPhoto(slug: string, photoId: number) {
    const friendly = await this.friendly.findOne({ where: { slug }, relations: { agendaEntry: { calendar: true }, photos: true } });
    const photo = friendly?.photos.find((item) => item.id === photoId);
    if (!friendly?.agendaEntry.published || !friendly.agendaEntry.calendar.published || !photo) throw new NotFoundException('Foto no encontrada.');
    return { buffer: await readAgendaImage(photo.storedName), filename: photo.originalName };
  }

  private async getAdminEntry(id: number) {
    const entry = await this.entries.findOne({ where: { id }, relations: { friendlyTournament: { photos: true }, tournament: true } });
    if (!entry) throw new NotFoundException('Entrada de calendario no encontrada.');
    return adminEntry(entry);
  }
  private validateDates(start: string, end: string) { if (Date.parse(end) < Date.parse(start)) throw new BadRequestException('La fecha de fin no puede ser anterior al inicio.'); }
  private async uniqueSlug(value: string, ownId?: number) { const base = slugify(value) || 'torneo-amigo'; let slug = base; let suffix = 2; while (true) { const found = await this.friendly.findOneBy({ slug }); if (!found || found.id === ownId) return slug; slug = `${base}-${suffix++}`; } }
}

function optional(value?: string | null) { const result = value?.trim(); return result || null; }
function slugify(value: string) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
function publicCalendar(calendar: EventCalendar) { return { id: calendar.id, year: calendar.year, title: calendar.title, entries: (calendar.entries ?? []).filter((entry) => entry.published).map(publicEntry) }; }
function publicEntry(entry: AgendaEntry) { return { id: entry.id, type: entry.type, title: entry.title, description: entry.description, startsAt: entry.startsAt, endsAt: entry.endsAt, placeName: entry.placeName, address: entry.address, locality: entry.locality, province: entry.province, country: entry.country, latitude: entry.latitude === null ? null : Number(entry.latitude), longitude: entry.longitude === null ? null : Number(entry.longitude), flyerUrl: entry.flyerStoredName ? `/api/public/agenda/entries/${entry.id}/flyer?v=${encodeURIComponent(entry.flyerStoredName)}` : null, friendlyTournament: entry.friendlyTournament ? { slug: entry.friendlyTournament.slug, summary: entry.friendlyTournament.summary } : null, tournamentId: entry.tournamentId }; }
function adminEntry(entry: AgendaEntry) { return { ...publicEntry(entry), calendarId: entry.calendarId, published: entry.published, flyerOriginalName: entry.flyerOriginalName, friendlyTournament: entry.friendlyTournament ? { id: entry.friendlyTournament.id, slug: entry.friendlyTournament.slug, summary: entry.friendlyTournament.summary, photos: (entry.friendlyTournament.photos ?? []).map((photo) => ({ id: photo.id, originalName: photo.originalName, caption: photo.caption, takenAt: photo.takenAt, url: `/api/public/agenda/friendly/${entry.friendlyTournament!.slug}/photos/${photo.id}` })) } : null }; }
function adminCalendar(calendar: EventCalendar) { return { id: calendar.id, year: calendar.year, title: calendar.title, published: calendar.published, entries: (calendar.entries ?? []).map(adminEntry) }; }
function publicFriendly(friendly: FriendlyTournament) { return { id: friendly.id, slug: friendly.slug, summary: friendly.summary, entry: publicEntry(friendly.agendaEntry), photos: (friendly.photos ?? []).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id).map((photo) => ({ id: photo.id, caption: photo.caption, takenAt: photo.takenAt, url: `/api/public/agenda/friendly/${friendly.slug}/photos/${photo.id}` })) }; }
