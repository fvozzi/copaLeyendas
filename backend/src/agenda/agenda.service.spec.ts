import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AgendaEntryType } from './agenda-entry.entity';
import { AgendaService } from './agenda.service';

vi.mock('./agenda-media-storage', () => ({
  storeAgendaImage: vi.fn(async () => 'stored.jpg'), readAgendaImage: vi.fn(async () => Buffer.from('image')), removeAgendaImage: vi.fn(async () => undefined),
}));
vi.mock('./agenda-entry.entity', () => ({ AgendaEntry: class AgendaEntry {}, AgendaEntryType: { FRIENDLY: 'FRIENDLY', COPA_LEYENDAS: 'COPA_LEYENDAS' } }));
vi.mock('./event-calendar.entity', () => ({ EventCalendar: class EventCalendar {} }));
vi.mock('./friendly-tournament.entity', () => ({ FriendlyTournament: class FriendlyTournament {} }));
vi.mock('./friendly-tournament-photo.entity', () => ({ FriendlyTournamentPhoto: class FriendlyTournamentPhoto {} }));

describe('annual agenda', () => {
  const calendar = { id: 1, year: 2027, title: 'Calendario 2027', published: true, entries: [] as any[] };
  let calendars: any; let entries: any; let friendly: any; let photos: any; let service: AgendaService;
  beforeEach(() => {
    calendars = { find: vi.fn(async () => [calendar]), findOneBy: vi.fn(async () => null), create: vi.fn((value) => value), save: vi.fn(async (value) => ({ ...value, id: 1 })) };
    entries = { create: vi.fn((value) => value), save: vi.fn(async (value) => ({ ...value, id: 5 })), findOne: vi.fn(), remove: vi.fn() };
    friendly = { create: vi.fn((value) => value), save: vi.fn(async (value) => ({ ...value, id: 9, photos: [] })), findOneBy: vi.fn(async () => null), findOne: vi.fn(), remove: vi.fn() };
    photos = { create: vi.fn((value) => value), save: vi.fn(async (value) => value) };
    service = new AgendaService(calendars, entries, friendly, photos);
  });

  it('publishes only visible entries in the annual calendar', async () => {
    calendar.entries = [
      { id: 1, published: true, type: AgendaEntryType.FRIENDLY, title: 'Abierto', startsAt: '2027-03-01', endsAt: '2027-03-02', placeName: 'Club', locality: 'Azul', province: 'Buenos Aires', country: 'Argentina', latitude: null, longitude: null, flyerStoredName: 'flyer.jpg', friendlyTournament: { slug: 'abierto', summary: null }, tournamentId: null },
      { id: 2, published: false, type: AgendaEntryType.COPA_LEYENDAS, title: 'Borrador' },
    ];
    const result = await service.publicCalendar(2027);
    expect(result[0].entries).toHaveLength(1);
    expect(result[0].entries[0]).toMatchObject({ title: 'Abierto', flyerUrl: '/api/public/agenda/entries/1/flyer?v=flyer.jpg', friendlyTournament: { slug: 'abierto' } });
    calendar.entries[0].flyerStoredName = 'replacement.jpg';
    const updated = await service.publicCalendar(2027);
    expect(updated[0].entries[0].flyerUrl).toBe('/api/public/agenda/entries/1/flyer?v=replacement.jpg');
  });

  it('creates the friendly tournament and its photo log from an agenda entry', async () => {
    calendars.findOneBy.mockResolvedValue(calendar);
    entries.findOne.mockResolvedValue({ id: 5, calendarId: 1, published: true, type: AgendaEntryType.FRIENDLY, title: 'Abierto', startsAt: '2027-03-01', endsAt: '2027-03-02', placeName: 'Club', locality: 'Azul', province: 'Buenos Aires', country: 'Argentina', latitude: null, longitude: null, flyerStoredName: 'stored.jpg', flyerOriginalName: 'flyer.png', friendlyTournament: { id: 9, slug: 'abierto', summary: null, photos: [] } });
    const file = (name: string) => ({ buffer: Buffer.from(name), originalname: name }) as Express.Multer.File;
    await service.createEntry({ calendarId: 1, type: AgendaEntryType.FRIENDLY, title: 'Abierto', startsAt: '2027-03-01', endsAt: '2027-03-02', placeName: 'Club', locality: 'Azul', province: 'Buenos Aires', country: 'Argentina' }, { flyer: file('flyer.png'), photos: [file('uno.jpg')] });
    expect(friendly.save).toHaveBeenCalledWith(expect.objectContaining({ agendaEntryId: 5, slug: 'abierto' }));
    expect(photos.save).toHaveBeenCalledWith([expect.objectContaining({ friendlyTournamentId: 9, originalName: 'uno.jpg' })]);
  });
});
