import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommunityCourtPlayerGroup, CommunityPlayerGender } from './community-court-player-group.entity';
import { CommunityCourt, CommunityCourtColor, CommunityCourtOrganizationType, CommunityCourtType, CommunityFrontisFinish, FrontonTambur, TrinquetShareMaterial } from './community-court.entity';
import { buildDuplicateClusters, CourtDirectoryService, findCommunityCourtDuplicatePairs, isFrontonsNetSource, normalizeContactWebsite, normalizeInstagramProfile } from './court-directory.service';

afterEach(() => vi.unstubAllGlobals());

const court = (overrides = {}) => ({
  id: 1, name: 'Cancha principal', organizationType: CommunityCourtOrganizationType.CLUB, institutionName: 'Club Paraná', country: 'Argentina', province: 'Entre Ríos', locality: 'Paraná', address: 'Centro',
  latitude: -31.73, longitude: -60.53, locationConfirmed: true, lengthMeters: 30, widthMeters: 10, active: true, createdAt: new Date(),
  courtType: CommunityCourtType.TRINQUET, trinquetShareMaterial: TrinquetShareMaterial.WOOD, trinquetShareMaterialOther: null,
  frontisFinish: CommunityFrontisFinish.TRADITIONAL, courtColor: CommunityCourtColor.WHITE, history: 'Fundada por la comunidad local.', inaugurationDate: '1950-05-10',
  contactName: 'Secretaría del club', contactPhone: '+54 9 11 1234-5678', contactEmail: 'club@example.com', contactUrl: 'https://example.com',
  sourceName: null, sourceUrl: null, sourceAliases: [],
  crestStoredName: null, crestOriginalName: null, crestMimeType: null,
  hasSchool: true, hasCourtKeeper: true, currentlyInUse: true, photos: [],
  frontonWallOrientation: null, frontonTambur: null, frontonHasCacerola: null, frontonBackType: null, frontonReboundMaterial: null,
  playerGroups: [{ id: 1, gender: CommunityPlayerGender.FEMALE, minAge: 18, maxAge: 59, playerCount: 24 }],
  ...overrides,
});

describe('community court directory', () => {
  it('filters by accent-insensitive text, gender and a target age', async () => {
    const repository = { find: vi.fn(async () => [court({ crestStoredName: 'escudo.webp', crestOriginalName: 'escudo.png', crestMimeType: 'image/webp' }), court({ id: 2, name: 'Frontón Sur', country: 'Uruguay', province: 'Montevideo', locality: 'Montevideo', inaugurationDate: null, contactName: null, contactPhone: null, contactEmail: null, contactUrl: null, playerGroups: [{ id: 2, gender: CommunityPlayerGender.MALE, minAge: 60, maxAge: 80, playerCount: 12 }] })]) };
    const service = new CourtDirectoryService(repository as never, {} as never);

    await expect(service.list({ search: 'parana', gender: CommunityPlayerGender.FEMALE, age: 40 })).resolves.toMatchObject([{ id: 1, totalPlayers: 24, crestUrl: '/api/public/court-directory/1/crest?v=escudo.webp' }]);
    await expect(service.list({ gender: CommunityPlayerGender.FEMALE, age: 70 })).resolves.toEqual([]);
    await expect(service.list({ country: 'Uruguay', age: 70 })).resolves.toMatchObject([{ id: 2, totalPlayers: 12 }]);
    await expect(service.list({ search: '1950' })).resolves.toMatchObject([{ id: 1 }]);
    await expect(service.list({ search: 'secretaria' })).resolves.toMatchObject([{ id: 1 }]);
  });

  it('builds the initial public catalog without loading photo records or full relations', async () => {
    const item = court({ history: 'Historia extensa', contactInstagram: 'https://instagram.com/club', sourceName: 'Frontons.net', sourceUrl: 'https://www.frontons.net/fronton/1' });
    const groupRepository = { find: vi.fn(async () => item.playerGroups.map((group) => ({ ...group, courtId: item.id }))) };
    const repository = {
      find: vi.fn(async () => [item]),
      manager: { getRepository: vi.fn(() => groupRepository) },
    };
    const photoQuery = {} as Record<string, ReturnType<typeof vi.fn>>;
    for (const method of ['select', 'addSelect', 'where', 'groupBy']) photoQuery[method] = vi.fn(() => photoQuery);
    photoQuery.getRawMany = vi.fn(async () => [{ courtId: '1', count: '2' }]);
    const photos = { createQueryBuilder: vi.fn(() => photoQuery) };
    const service = new CourtDirectoryService(repository as never, photos as never);

    const result = await service.catalog('Argentina');
    expect(result).toMatchObject({
      stats: { courts: 1, localities: 1, players: 24, byCountry: [{ country: 'Argentina', count: 1 }] },
      items: [{ id: 1, hasPhotos: true, hasContact: true, totalPlayers: 24, sourceName: 'Frontons.net' }],
    });
    expect(result.items[0]).not.toHaveProperty('photos');
    expect(result.items[0]).not.toHaveProperty('history');
    expect(result.items[0]).not.toHaveProperty('sourceUrl');
    expect(repository.find).toHaveBeenCalledWith(expect.objectContaining({ where: { active: true, country: 'Argentina' } }));
    expect(repository.find).toHaveBeenCalledWith(expect.not.objectContaining({ relations: expect.anything() }));
    expect(groupRepository.find).toHaveBeenCalledTimes(2);
  });

  it('rejects an inverted age range before saving', async () => {
    const repository = { create: vi.fn(), save: vi.fn() };
    const service = new CourtDirectoryService(repository as never, {} as never);
    await expect(service.create({
      name: 'Cancha', organizationType: CommunityCourtOrganizationType.CLUB, institutionName: 'Club Central', country: 'Argentina', province: 'Buenos Aires', locality: 'Azul', latitude: -36.77, longitude: -59.85,
      courtType: CommunityCourtType.TRINQUET, trinquetShareMaterial: TrinquetShareMaterial.WOOD,
      frontisFinish: CommunityFrontisFinish.TRADITIONAL, courtColor: CommunityCourtColor.WHITE,
      hasSchool: false, hasCourtKeeper: false, currentlyInUse: true,
      playerGroups: [{ gender: CommunityPlayerGender.MIXED, minAge: 60, maxAge: 18, playerCount: 10 }],
    })).rejects.toThrow('edad mínima');
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('accepts web and Instagram data without requiring a protocol', () => {
    expect(normalizeContactWebsite('club.com.ar')).toBe('https://club.com.ar/');
    expect(normalizeContactWebsite('https://club.com.ar/contacto')).toBe('https://club.com.ar/contacto');
    expect(normalizeInstagramProfile('@museopelotari')).toBe('https://www.instagram.com/museopelotari/');
    expect(normalizeInstagramProfile('instagram.com/museopelotari')).toBe('https://www.instagram.com/museopelotari/');
    expect(() => normalizeContactWebsite('esto no es una web')).toThrow('web no parece válida');
    expect(() => normalizeInstagramProfile('usuario con espacios')).toThrow('Instagram no parece válido');
  });

  it('identifies Frontons.net records and versions their watermarked photo URLs', async () => {
    expect(isFrontonsNetSource('Frontons.net', null)).toBe(true);
    expect(isFrontonsNetSource(null, 'https://www.frontons.net/fronton/12')).toBe(true);
    expect(isFrontonsNetSource(null, 'https://frontons.net.evil.example/fronton/12')).toBe(false);
    expect(isFrontonsNetSource('Otra fuente', 'https://example.com')).toBe(false);

    const repository = { find: vi.fn(async () => [court({
      sourceName: 'Frontons.net', sourceUrl: 'https://www.frontons.net/fronton/12',
      photos: [{ id: 7, sortOrder: 0, originalName: 'fronton.jpg' }],
    })]) };
    const service = new CourtDirectoryService(repository as never, {} as never);
    await expect(service.list({})).resolves.toMatchObject([{ photos: [{ url: '/api/public/court-directory/1/photos/7?v=frontons-watermark-1' }] }]);
  });

  it('paginates the lightweight admin list with search, country and location filters', async () => {
    const listQuery = {} as Record<string, ReturnType<typeof vi.fn>>;
    for (const method of ['select', 'orderBy', 'addOrderBy', 'andWhere', 'skip', 'take']) listQuery[method] = vi.fn(() => listQuery);
    listQuery.getManyAndCount = vi.fn(async () => [[court()], 245]);
    const countryQuery = {} as Record<string, ReturnType<typeof vi.fn>>;
    for (const method of ['select', 'where', 'orderBy']) countryQuery[method] = vi.fn(() => countryQuery);
    countryQuery.getRawMany = vi.fn(async () => [{ country: 'Argentina' }, { country: 'Uruguay' }]);
    const repository = { createQueryBuilder: vi.fn().mockReturnValueOnce(listQuery).mockReturnValueOnce(countryQuery) };
    const service = new CourtDirectoryService(repository as never, {} as never);

    await expect(service.adminList({ page: '2', pageSize: '100', search: 'parana', country: 'Argentina', location: 'CONFIRMED' })).resolves.toMatchObject({
      total: 245, page: 2, pageSize: 100, pages: 3, countries: ['Argentina', 'Uruguay'],
      items: [{ id: 1, institutionName: 'Club Paraná', active: true, locationConfirmed: true }],
    });
    expect(listQuery.select).toHaveBeenCalledWith(expect.not.arrayContaining(['court.photos', 'court.playerGroups']));
    expect(listQuery.andWhere).toHaveBeenCalledWith('court.country = :country', { country: 'Argentina' });
    expect(listQuery.andWhere).toHaveBeenCalledWith('court.locationConfirmed = :locationConfirmed', { locationConfirmed: true });
    expect(listQuery.skip).toHaveBeenCalledWith(100);
    expect(listQuery.take).toHaveBeenCalledWith(100);
  });

  it('finds nearby duplicates with the same Frontons.net subtype', () => {
    const candidates = [
      court({ id: 1375, name: "Trinquete de Villenave-d'Ornon", institutionName: "Trinquete de Villenave-d'Ornon", country: 'Francia', province: 'Sin informar', locality: "Villenave-d'Ornon", address: "33140 Villenave-d'Ornon", latitude: 44.788256, longitude: -0.567805, sourceName: 'Frontons.net', sourceUrl: 'https://frontons.net/trinquete/1375' }),
      court({ id: 1376, name: "Trinquete de Villenave-d'Ornon", institutionName: "Trinquete de Villenave-d'Ornon", country: 'Francia', province: 'Sin informar', locality: "Villenave-d'Ornon", address: "33140 Villenave-d'Ornon", latitude: 44.788383, longitude: -0.567797, sourceName: 'Frontons.net', sourceUrl: 'https://frontons.net/trinquete/1376' }),
    ];

    expect(findCommunityCourtDuplicatePairs(candidates)).toMatchObject([{
      left: { id: 1375 }, right: { id: 1376 }, confidence: 'HIGH', reasons: expect.arrayContaining([expect.stringContaining('trinquete')]),
    }]);
  });

  it('treats identical Frontons.net records slightly beyond 25 metres as high confidence', () => {
    const candidates = [
      court({ id: 3695, name: 'Frontón de Alicante', institutionName: 'Frontón de Alicante', country: 'España', province: 'Sin informar', locality: 'Alicante', address: '03700 Alicante', latitude: 38.84481, longitude: 0.09262, courtType: CommunityCourtType.FRONTON, sourceName: 'Frontons.net', sourceUrl: 'https://frontons.net/fronton-pared-izquierda/3695' }),
      court({ id: 3698, name: 'Frontón de Alicante', institutionName: 'Frontón de Alicante', country: 'España', province: 'Sin informar', locality: 'Alicante', address: '03700 Alicante', latitude: 38.84508, longitude: 0.09272, courtType: CommunityCourtType.FRONTON, sourceName: 'Frontons.net', sourceUrl: 'https://frontons.net/fronton-pared-izquierda/3698' }),
    ];

    const matches = findCommunityCourtDuplicatePairs(candidates);
    expect(matches[0].distanceMeters).toBeGreaterThan(25);
    expect(matches).toMatchObject([{
      left: { id: 3695 }, right: { id: 3698 }, confidence: 'HIGH', distanceMeters: expect.any(Number),
    }]);
  });

  it('does not mix nearby Frontons.net facilities with different subtypes', () => {
    const candidates = [
      court({ id: 251, name: 'Frontón de Villefranque', institutionName: 'Frontón de Villefranque', country: 'Francia', locality: 'Villefranque', latitude: 43.436374, longitude: -1.452907, courtType: CommunityCourtType.FRONTON, sourceName: 'Frontons.net', sourceUrl: 'https://frontons.net/fronton-plaza-libre/251' }),
      court({ id: 1424, name: 'Frontón de Villefranque', institutionName: 'Frontón de Villefranque', country: 'Francia', locality: 'Villefranque', latitude: 43.437235, longitude: -1.453063, courtType: CommunityCourtType.FRONTON, sourceName: 'Frontons.net', sourceUrl: 'https://frontons.net/fronton-pared-izquierda/1424' }),
    ];

    expect(findCommunityCourtDuplicatePairs(candidates)).toEqual([]);
  });

  it('keeps the Gómara trinquet and fronton as distinct facilities', () => {
    const candidates = [
      court({ id: 5101, name: 'Trinquete de Gómara (Soria)', institutionName: 'Trinquete de Gómara (Soria)', country: 'España', province: 'Soria', locality: 'Gómara', address: 'C. Taberna 42120 Gómara, Soria', latitude: 41.623316, longitude: -2.225074, courtType: CommunityCourtType.TRINQUET, sourceName: 'Frontons.net', sourceUrl: 'https://www.frontons.net/trinquete/c-taberna-42120-gomara-soria-espana-5101.html' }),
      court({ id: 5103, name: 'Frontón de Gómara (Soria)', institutionName: 'Frontón de Gómara (Soria)', country: 'España', province: 'Soria', locality: 'Gómara', address: '42120 Gómara, Soria', latitude: 41.623098, longitude: -2.228842, courtType: CommunityCourtType.FRONTON, sourceName: 'Frontons.net', sourceUrl: 'https://www.frontons.net/fronton-pared-izquierda/42120-gomara-soria-espana-5103.html' }),
    ];

    expect(findCommunityCourtDuplicatePairs(candidates)).toEqual([]);
  });

  it('requires matching identity data before assigning high confidence', () => {
    const candidates = [
      court({ id: 1, name: 'Frontón A', institutionName: 'Frontón A', country: 'España', locality: 'Complejo deportivo', address: 'Pista 1', latitude: 40, longitude: -3, courtType: CommunityCourtType.FRONTON, sourceUrl: 'https://frontons.net/fronton-pared-izquierda/1' }),
      court({ id: 2, name: 'Frontón B', institutionName: 'Frontón B', country: 'España', locality: 'Complejo deportivo', address: 'Pista 2', latitude: 40.00005, longitude: -3, courtType: CommunityCourtType.FRONTON, sourceUrl: 'https://frontons.net/fronton-pared-izquierda/2' }),
    ];

    expect(findCommunityCourtDuplicatePairs(candidates)).toMatchObject([{ confidence: 'MEDIUM' }]);
  });

  it('groups overlapping high-confidence pairs so every duplicate is removed only once', () => {
    const records = [1, 2, 3].map((id) => court({ id, sourceName: 'Frontons.net', sourceUrl: `https://frontons.net/trinquete/${id}` }));
    const pair = (left: number, right: number) => ({ left: records[left - 1], right: records[right - 1], distanceMeters: 8, confidence: 'HIGH' as const, reasons: [] });

    expect(buildDuplicateClusters([pair(1, 2), pair(2, 3), pair(1, 3)])).toEqual([[1, 2, 3]]);
  });

  it('geocodes through the identified backend request and caches repeated searches', async () => {
    const fetchMock = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => new Response(JSON.stringify([{ lat: '-36.77698', lon: '-59.85854', display_name: 'Azul, Buenos Aires, Argentina' }]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const service = new CourtDirectoryService({} as never, {} as never);

    await expect(service.geocode('Azul, Buenos Aires, Argentina', 'AR')).resolves.toEqual({ latitude: -36.77698, longitude: -59.85854, displayName: 'Azul, Buenos Aires, Argentina' });
    await service.geocode('Azul, Buenos Aires, Argentina', 'AR');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('countrycodes=ar');
    expect((options?.headers as Record<string, string>)['User-Agent']).toContain('CopaLeyendas');
  });

  it('lets directors replace the public court data and visibility without touching tournament courts', async () => {
    const item = court();
    const manager = { delete: vi.fn(), save: vi.fn(async () => item), transaction: vi.fn(async (work: (transaction: unknown) => unknown) => work(manager)) };
    const repository = { findOne: vi.fn(async () => item), manager };
    const service = new CourtDirectoryService(repository as never, {} as never);

    const result = await service.adminUpdate(1, {
      name: 'Central actualizado', organizationType: CommunityCourtOrganizationType.CLUB, institutionName: 'Club Central', country: 'Argentina', province: 'Buenos Aires', locality: 'Azul',
      courtType: CommunityCourtType.TRINQUET, trinquetShareMaterial: TrinquetShareMaterial.WOOD,
      frontisFinish: CommunityFrontisFinish.TRADITIONAL, courtColor: CommunityCourtColor.WHITE,
      hasSchool: false, hasCourtKeeper: true, currentlyInUse: false, latitude: -36.77, longitude: -59.85, active: false,
      playerGroups: [{ gender: CommunityPlayerGender.FEMALE, minAge: 20, maxAge: 60, playerCount: 30 }],
    });

    expect(manager.delete).toHaveBeenCalledWith(CommunityCourtPlayerGroup, { courtId: 1 });
    expect(result).toMatchObject({ name: 'Central actualizado', active: false, hasCourtKeeper: true, currentlyInUse: false, playerGroups: [{ playerCount: 30 }] });
  });

  it('lets directors delete a duplicate from the public directory', async () => {
    const repository = { findOne: vi.fn(async () => court()), delete: vi.fn(async () => ({ affected: 1 })) };
    const service = new CourtDirectoryService(repository as never, {} as never);

    await expect(service.adminDelete(1)).resolves.toEqual({ id: 1 });
    expect(repository.findOne).toHaveBeenCalledWith({ where: { id: 1 }, relations: { photos: true } });
    expect(repository.delete).toHaveBeenCalledWith(1);
  });

  it('merges a reviewed duplicate transactionally and preserves photos and source references', async () => {
    const kept = court({
      id: 1, address: null, sourceUrl: 'https://frontons.net/trinquete/1375', sourceAliases: [],
      latitude: 44.788256, longitude: -0.567805,
      photos: [{ id: 11, courtId: 1, storedName: 'keep.webp', originalName: 'keep.jpg', mimeType: 'image/jpeg', sortOrder: 0 }],
    });
    const removed = court({
      id: 2, address: "33140 Villenave-d'Ornon", sourceUrl: 'https://frontons.net/trinquete/1376', sourceAliases: ['https://example.test/old-source'],
      latitude: 44.788383, longitude: -0.567797,
      photos: [{ id: 22, courtId: 2, storedName: 'remove.webp', originalName: 'remove.jpg', mimeType: 'image/jpeg', sortOrder: 0 }],
      playerGroups: [],
    });
    const manager = { update: vi.fn(), delete: vi.fn(), transaction: vi.fn(async (work: (transaction: unknown) => unknown) => work(manager)) };
    const repository = {
      findOne: vi.fn(async ({ where }: { where: { id: number } }) => where.id === 1 ? kept : removed),
      manager,
    };
    const service = new CourtDirectoryService(repository as never, {} as never);

    await expect(service.adminMergeDuplicate(1, 2)).resolves.toMatchObject({ kept: { id: 1 }, removedId: 2 });
    expect(manager.transaction).toHaveBeenCalledTimes(1);
    expect(manager.update).toHaveBeenCalledWith(expect.anything(), { id: 22 }, { courtId: 1, sortOrder: 1 });
    expect(manager.update).toHaveBeenCalledWith(expect.anything(), { id: 1 }, expect.objectContaining({
      address: "33140 Villenave-d'Ornon",
      sourceAliases: expect.arrayContaining(['https://frontons.net/trinquete/1376', 'https://example.test/old-source']),
    }));
    expect(manager.delete).toHaveBeenCalledWith(expect.anything(), { id: 2 });
  });

  it('merges all high-confidence groups in one transaction and keeps the richest record', async () => {
    const candidates = [
      court({ id: 1, country: 'Francia', latitude: 44.78825, longitude: -0.5678, sourceUrl: 'https://frontons.net/trinquete/1', photos: [], playerGroups: [] }),
      court({ id: 2, country: 'Francia', latitude: 44.78830, longitude: -0.5678, sourceUrl: 'https://frontons.net/trinquete/2', photos: [{ id: 20, courtId: 2, storedName: 'best.webp', originalName: 'best.jpg', mimeType: 'image/jpeg', sortOrder: 0 }], playerGroups: [] }),
      court({ id: 3, country: 'Francia', latitude: 44.78835, longitude: -0.5678, sourceUrl: 'https://frontons.net/trinquete/3', photos: [], playerGroups: [] }),
    ];
    const manager = { update: vi.fn(), delete: vi.fn(), transaction: vi.fn(async (work: (transaction: unknown) => unknown) => work(manager)) };
    const repository = { find: vi.fn().mockResolvedValueOnce(candidates).mockResolvedValueOnce(candidates), manager };
    const service = new CourtDirectoryService(repository as never, {} as never);

    await expect(service.adminMergeHighConfidenceDuplicates('Francia')).resolves.toEqual({ mergedGroups: 1, removed: 2, keptIds: [2] });
    expect(manager.transaction).toHaveBeenCalledTimes(1);
    expect(manager.delete).toHaveBeenCalledWith(CommunityCourt, { id: 1 });
    expect(manager.delete).toHaveBeenCalledWith(CommunityCourt, { id: 3 });
  });

  it('confirms the current location and publishes a hidden imported court', async () => {
    const item = court({ active: false, locationConfirmed: false });
    const repository = { findOne: vi.fn(async () => item), save: vi.fn(async () => item) };
    const service = new CourtDirectoryService(repository as never, {} as never);

    await expect(service.adminConfirmAndPublish(1)).resolves.toMatchObject({ id: 1, active: true, locationConfirmed: true });
    expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({ active: true, locationConfirmed: true }));
  });
});
