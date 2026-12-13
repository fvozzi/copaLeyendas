import 'reflect-metadata';
import { BadGatewayException, BadRequestException, Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CreatePublicRegistrationDto } from './dto/create-public-registration.dto';
import { RegistrationAccessGrant } from './registration-access-grant.entity';
import { PairRegistration } from './pair-registration.entity';
import { RegistrationPayment } from './registration-payment.entity';
import { RegistrationAccessGrantStatus, RegistrationStatus } from './registration.enums';
import { RegistrationsService } from './registrations.service';
import { Locality } from '../localities/locality.entity';
import { Player } from '../players/player.entity';
import { TournamentPlayerAssignment } from '../players/tournament-player-assignment.entity';
import { ZoneEntry } from '../tournaments/zone-entry.entity';
import { TournamentMatch } from '../tournaments/tournament-match.entity';
import { WhatsAppDelivery } from '../whatsapp/whatsapp-delivery.entity';
import { removeMatchResultPhoto } from '../tournaments/match-result-photo-storage';
import { Tournament } from '../tournaments/tournament.entity';
import { TournamentCategory } from '../tournaments/tournament-category.entity';
import { PlayerSex } from '../players/player-sex';

vi.mock('./pair-registration.entity', () => ({ PairRegistration: class PairRegistration {} }));
vi.mock('./registration-payment.entity', () => ({ RegistrationPayment: class RegistrationPayment {} }));
vi.mock('./registration-access-grant.entity', () => ({ RegistrationAccessGrant: class RegistrationAccessGrant {} }));
vi.mock('../localities/locality.entity', () => ({ Locality: class Locality {} }));
vi.mock('../players/player.entity', () => ({ Player: class Player {} }));
vi.mock('../players/tournament-player-assignment.entity', () => ({ TournamentPlayerAssignment: class TournamentPlayerAssignment {} }));
vi.mock('../tournaments/zone-entry.entity', () => ({ ZoneEntry: class ZoneEntry {} }));
vi.mock('../tournaments/tournament-match.entity', () => ({ TournamentMatch: class TournamentMatch {} }));
vi.mock('../whatsapp/whatsapp-delivery.entity', () => ({ WhatsAppDelivery: class WhatsAppDelivery {} }));
vi.mock('../tournaments/match-result-photo-storage', () => ({ removeMatchResultPhoto: vi.fn() }));
vi.mock('../tournaments/tournament.entity', () => ({ Tournament: class Tournament {} }));
vi.mock('../tournaments/tournament-category.entity', () => ({ TournamentCategory: class TournamentCategory {} }));
vi.mock('../categories/category.entity', () => ({ Category: class Category {} }));
vi.mock('../players/players.service', () => ({ PlayersService: class PlayersService {} }));
vi.mock('./google-drive-photo-storage.service', () => ({ GoogleDrivePhotoStorageService: class GoogleDrivePhotoStorageService {} }));
vi.mock('./payment-proof-storage', () => ({ ensurePaymentProofDir: vi.fn(() => '.') }));

function setup() {
  const grant = {
    id: 7, token: 'COPA-EXAMPLE1', status: RegistrationAccessGrantStatus.ACTIVE,
    categoryId: 1, category: { name: 'Damas A' }, localityId: 4, locality: { id: 4, name: 'Junin', provinceName: 'Buenos Aires' },
    contactName: 'Contacto', contactPhone: '+5491112345678', feeWaived: true,
    whatsappSentAt: null,
  };
  const grants = { findOne: vi.fn().mockResolvedValue(grant), update: vi.fn().mockResolvedValue({ affected: 1 }) };
  const manager = {
    find: vi.fn().mockResolvedValue([]),
    create: vi.fn((_entity, value) => value),
    findOne: vi.fn(async (entity): Promise<any> => entity === RegistrationAccessGrant ? grant : null),
    findOneBy: vi.fn(async (entity): Promise<any> => entity === Locality ? grant.locality : null),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
    save: vi.fn(async (_entity, registration) => ({ ...registration, id: 10 })),
    delete: vi.fn().mockResolvedValue({ affected: 1 }),
    getRepository: vi.fn(() => ({ createQueryBuilder: vi.fn(() => ({ leftJoin: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(), getMany: vi.fn().mockResolvedValue([]) })) })),
    createQueryBuilder: vi.fn(() => ({ where: vi.fn().mockReturnThis(), andWhere: vi.fn().mockReturnThis(), getMany: vi.fn().mockResolvedValue([]) })),
  };
  const registrations = {
    findOne: vi.fn().mockResolvedValue(null),
    find: vi.fn().mockResolvedValue([]),
    count: vi.fn().mockResolvedValue(0), create: vi.fn((value) => value),
    manager: { find: manager.find, findOne: manager.findOne, transaction: vi.fn(async (callback) => callback(manager)) },
  };
  const players = { syncRegistrationPlayers: vi.fn().mockResolvedValue(undefined) };
  const whatsapp = {
    sendRegistrationToken: vi.fn().mockResolvedValue({ messages: [{ id: 'wamid.test' }] }),
    sendCuilRequest: vi.fn().mockResolvedValue({ messages: [{ id: 'wamid.cuil' }] }),
  };
  const service = new RegistrationsService(
    registrations as never, grants as never, {} as never,
    { findOne: vi.fn().mockResolvedValue(null) } as never,
    players as never, { enabled: () => false } as never, whatsapp as never,
  );
  return { service, grant, grants, manager, registrations, players, whatsapp };
}

const registrationDto = {
  accessToken: 'COPA-EXAMPLE1', tournamentAvailabilityConfirmed: true,
  representingText: 'Junin', playerOneName: 'Uno', playerOneDni: '10000001', playerOnePhone: '1112345678',
  playerOneCountry: 'Argentina', playerOneCuil: '27100000011',
  playerOneSex: PlayerSex.FEMALE,
  playerTwoName: 'Dos', playerTwoDni: '10000002', playerTwoPhone: '1112345679',
  playerTwoCountry: 'Argentina', playerTwoCuil: '27100000029',
  playerTwoSex: PlayerSex.FEMALE,
} as CreatePublicRegistrationDto;

describe('registration tracking', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it('deletes a test tournament only after it returns to draft', async () => {
    const { service, manager } = setup();
    manager.findOne.mockImplementation(async (entity): Promise<any> => entity === Tournament ? { id: 12, name: 'Prueba', status: 'DRAFT' } : null);
    manager.find.mockResolvedValue([]);

    await expect(service.removeDraftTournament(12)).resolves.toEqual({ success: true, teams: 0, registrations: 0, players: 0 });
    expect(manager.delete).toHaveBeenCalledWith(TournamentCategory, { tournamentId: 12 });
    expect(manager.delete).toHaveBeenCalledWith(Tournament, { id: 12 });

    manager.findOne.mockResolvedValue({ id: 13, name: 'Real', status: 'ACTIVE' });
    await expect(service.removeDraftTournament(13)).rejects.toThrow('Solo se puede eliminar un torneo en Borrador');
  });

  it('recognizes an existing player by DNI only while the registration token is active', async () => {
    const { service, grant, registrations } = setup();
    registrations.manager.find.mockResolvedValue([]);
    registrations.manager.findOne.mockResolvedValue({
      id: 21, fullName: 'Ana Existente', dni: '12345678', country: 'Argentina',
      sex: PlayerSex.FEMALE,
      cuil: '27123456780', birthDate: '1980-04-03', phone: '1112345678',
      instagram: '@ana', shirtSize: 'L',
    });

    await expect(service.getPublicPlayerByDni(grant.token, '12.345.678')).resolves.toEqual({
      found: true,
      player: expect.objectContaining({ id: 21, fullName: 'Ana Existente', sex: PlayerSex.FEMALE, cuil: '27123456780' }),
    });
    grant.status = RegistrationAccessGrantStatus.USED;
    await expect(service.getPublicPlayerByDni(grant.token, '12345678')).rejects.toThrow('no esta habilitado');
  });

  it('requires CUIL for Argentina and never accepts a changed DNI for a recognized player', async () => {
    const { service, manager, grant } = setup();
    await expect(service.createPublic({ ...registrationDto, playerOneCuil: undefined }))
      .rejects.toThrow('CUIL es obligatorio');

    manager.findOneBy.mockImplementation(async (entity) => {
      if (entity === Player) return { id: 21, fullName: 'Ana Existente', dni: '12345678', country: 'Argentina', cuil: '27123456780' };
      if (entity === Locality) return grant.locality;
      return null;
    });
    await expect(service.createPublic({ ...registrationDto, playerOneId: 21 }))
      .rejects.toThrow('DNI de un jugador/a reconocido/a no se puede modificar');
  });

  it('persists the accepted send time without overwriting a token consumed during the send', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-09T23:05:00Z'));
    const { service, grant, grants, whatsapp } = setup();
    whatsapp.sendRegistrationToken.mockImplementation(async () => {
      grant.status = RegistrationAccessGrantStatus.USED;
      return { messages: [{ id: 'wamid.test' }] };
    });
    const result = await service.sendAccessGrantTokenByWhatsApp(7, 'https://copa.example.com');
    expect(result.whatsappSentAt.toISOString()).toBe('2026-09-09T23:05:00.000Z');
    expect(grants.update).toHaveBeenCalledWith(7, { whatsappSentAt: result.whatsappSentAt, whatsappMessageId: 'wamid.test' });
    expect(grant.status).toBe(RegistrationAccessGrantStatus.USED);
  });

  it('previews and sends CUIL requests only to registered teams with missing CUIL and a phone', async () => {
    const { service, grant, registrations, manager, whatsapp } = setup();
    const registration = { accessGrant: grant, playerOneDni: '12345678', playerTwoDni: '87654321' };
    registrations.find.mockResolvedValue([registration] as never);
    manager.find.mockResolvedValue([
      { id: 1, dni: '12345678', cuil: null },
      { id: 2, dni: '87654321', cuil: '27876543219' },
    ] as never);
    expect(await service.getCuilWhatsAppPreview()).toEqual({ pending: 1, withoutPhone: 0, complete: 0 });
    const result = await service.sendPendingCuilRequests('https://copa.example.com');
    expect(result).toMatchObject({ pending: 1, sent: 1, failed: 0 });
    expect(whatsapp.sendCuilRequest).toHaveBeenCalledWith(
      grant.contactPhone, grant.contactName, grant.token, grant.locality.name, grant.category.name, 'https://copa.example.com',
    );
  });

  it('sends one CUIL request through Meta so an individual team can be tested', async () => {
    const { service, grant, registrations, manager, whatsapp } = setup();
    registrations.findOne.mockResolvedValue({
      accessGrantId: grant.id, playerOneDni: '12345678', playerTwoDni: '87654321',
    } as never);
    manager.find.mockResolvedValue([
      { id: 1, dni: '12345678', cuil: null },
      { id: 2, dni: '87654321', cuil: '27876543219' },
    ] as never);
    const result = await service.sendAccessGrantCuilRequestByWhatsApp(grant.id, 'https://copa.example.com');
    expect(result).toMatchObject({ success: true, messageId: 'wamid.cuil', teamName: grant.locality.name });
    expect(whatsapp.sendCuilRequest).toHaveBeenCalledWith(
      grant.contactPhone, grant.contactName, grant.token, grant.locality.name, grant.category.name, 'https://copa.example.com',
    );
  });

  it('shows Meta rejection details for an authenticated individual CUIL test', async () => {
    const { service, grant, registrations, manager, whatsapp } = setup();
    registrations.findOne.mockResolvedValue({
      accessGrantId: grant.id, playerOneDni: '12345678', playerTwoDni: '87654321',
    } as never);
    manager.find.mockResolvedValue([
      { id: 1, dni: '12345678', cuil: null }, { id: 2, dni: '87654321', cuil: null },
    ] as never);
    whatsapp.sendCuilRequest.mockRejectedValue(new BadGatewayException({
      message: 'Template name does not exist in the translation', code: 132001,
    }));
    await expect(service.sendAccessGrantCuilRequestByWhatsApp(grant.id, 'https://copa.example.com'))
      .rejects.toThrow('WhatsApp no pudo enviar el pedido: Template name does not exist in the translation');
  });

  it('preserves the previous send time when Meta rejects a retry', async () => {
    const { service, grants, whatsapp } = setup();
    whatsapp.sendRegistrationToken.mockRejectedValue(new Error('Meta rechazo el mensaje'));
    await expect(service.sendAccessGrantTokenByWhatsApp(7, 'https://copa.example.com')).rejects.toThrow();
    expect(grants.update).not.toHaveBeenCalled();
  });

  it('does not record an accepted send without a message ID', async () => {
    const { service, grants, whatsapp } = setup();
    whatsapp.sendRegistrationToken.mockResolvedValue({ messages: [] });
    await expect(service.sendAccessGrantTokenByWhatsApp(7, 'https://copa.example.com')).rejects.toThrow(BadGatewayException);
    expect(grants.update).not.toHaveBeenCalled();
  });

  it('consumes the token when the registration is received even if player synchronization fails', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { service, manager, registrations, players } = setup();
    players.syncRegistrationPlayers.mockRejectedValue(new Error('Sync failed'));
    await expect(service.createPublic(registrationDto)).resolves.toMatchObject({ id: 10, status: RegistrationStatus.RECEIVED });
    expect(registrations.manager.transaction).toHaveBeenCalledOnce();
    expect(manager.update).toHaveBeenCalledWith(RegistrationAccessGrant,
      { id: 7 },
      { status: RegistrationAccessGrantStatus.USED, consumedAt: expect.any(Date) });
    expect(manager.save).toHaveBeenCalledOnce();
  });

  it('normalizes an agreement without a selected brand instead of persisting an inconsistent substitute', async () => {
    const { service, manager } = setup();
    await service.createPublic({
      ...registrationDto,
      playerThreeName: 'Tres',
      playerThreeHasCommercialAgreement: true,
      playerThreeCommercialAgreementDetails: undefined,
    });
    expect(manager.save).toHaveBeenCalledWith(PairRegistration, expect.objectContaining({
      playerThreeHasCommercialAgreement: false,
      playerThreeCommercialAgreementDetails: null,
    }));
  });

  it('locks only the token row and loads its locality separately', async () => {
    const { service, grant, manager } = setup();
    await service.createPublic(registrationDto);
    expect(manager.findOne).toHaveBeenCalledWith(RegistrationAccessGrant, {
      where: { token: grant.token },
      lock: { mode: 'pessimistic_write' },
    });
    expect(manager.findOneBy).toHaveBeenCalledWith(Locality, { id: grant.localityId });
  });

  it('does not save a second registration when another request has consumed the token', async () => {
    const { service, manager, players } = setup();
    manager.findOne.mockResolvedValue({ status: RegistrationAccessGrantStatus.USED } as never);
    await expect(service.createPublic(registrationDto)).rejects.toThrow(BadRequestException);
    expect(manager.save).not.toHaveBeenCalled();
    expect(players.syncRegistrationPlayers).not.toHaveBeenCalled();
  });

  it('lets Direction reopen a used token without clearing its previous usage', async () => {
    const { service, grant, grants } = setup();
    grant.status = RegistrationAccessGrantStatus.USED;
    expect(await service.updateAccessGrantStatus(7, { status: RegistrationAccessGrantStatus.ACTIVE })).toMatchObject({ status: 'ACTIVE' });
    expect(grants.update).toHaveBeenCalledWith({ id: 7, status: 'USED' }, { status: 'ACTIVE' });
    await expect(service.updateAccessGrantStatus(7, { status: RegistrationAccessGrantStatus.USED })).rejects.toThrow(BadRequestException);
  });

  it('removes a withdrawn team and invalidates its assigned and downstream matches in one transaction', async () => {
    const { service, grant, manager } = setup();
    const registration = {
      id: 10, accessGrantId: grant.id, localityId: grant.localityId,
      playerOneDni: '10000001', playerTwoDni: '10000002', playerThreeDni: null,
      feeWaived: false, payments: [{ id: 1, amount: 30000, storedName: 'pago.pdf' }],
      paymentProofStoredName: 'pago.pdf', playerOnePhotoStoredName: null,
      playerTwoPhotoStoredName: null, playerThreePhotoStoredName: null,
    };
    const players = [
      { id: 1, dni: '10000001', localityId: grant.localityId },
      { id: 2, dni: '10000002', localityId: grant.localityId },
    ];
    const zoneEntry = { id: 20, zoneId: 30, registrationId: registration.id };
    const assigned = {
      id: 40, status: 'PLAYED', homeRegistrationId: registration.id, awayRegistrationId: 99,
      winnerRegistrationId: registration.id, homeQualifierZoneId: null, awayQualifierZoneId: null,
      homeSourceMatchId: null, awaySourceMatchId: null, homeScore: 25, awayScore: 10,
      resultSourcePhotoStoredName: 'original.jpg', resultPhotoStoredName: 'resultado.jpg', resultPhotoOriginalName: 'foto.jpg',
      resultPhotoMimeType: 'image/jpeg', resultPhotoSize: 100, resultSubmittedById: 1,
      resultSubmittedAt: new Date(),
    };
    const downstream = {
      ...assigned, id: 41, status: 'READY', homeRegistrationId: registration.id,
      awayRegistrationId: 98, winnerRegistrationId: null, homeSourceMatchId: assigned.id,
      homeScore: null, awayScore: null, resultPhotoStoredName: null,
    };
    manager.find.mockImplementation(async (entity, options) => {
      if (entity === RegistrationAccessGrant) return [grant];
      if (entity === PairRegistration) return [registration];
      if (entity === TournamentPlayerAssignment) return players.map((player) => ({ playerId: player.id, localityId: grant.localityId, player }));
      if (entity === ZoneEntry) return [zoneEntry];
      if (entity === TournamentMatch) return [assigned, downstream];
      return [];
    });
    const result = await service.removeCompleteTeam(grant.id);
    expect(result).toMatchObject({
      success: true, teamName: 'Junin', registrations: 1, players: 2,
      payments: 1, cashIncomeAmount: 30000, zoneAssignments: 1,
      affectedMatches: 2, playedMatches: 1,
    });
    expect(assigned).toMatchObject({ homeRegistrationId: null, awayRegistrationId: 99, homeScore: null, winnerRegistrationId: null, status: 'PENDING' });
    expect(downstream).toMatchObject({ homeRegistrationId: null, awayRegistrationId: 98, status: 'PENDING' });
    expect(manager.delete).toHaveBeenCalledWith(PairRegistration, expect.anything());
    expect(manager.delete).toHaveBeenCalledWith(RegistrationAccessGrant, expect.anything());
    expect(manager.delete).toHaveBeenCalledWith(Player, expect.anything());
    expect(manager.delete).toHaveBeenCalledWith(Locality, { id: grant.localityId });
    expect(removeMatchResultPhoto).toHaveBeenCalledWith('resultado.jpg');
    expect(removeMatchResultPhoto).toHaveBeenCalledWith('original.jpg');
  });

  it('marks an existing registration and its access grant as fee-waived', async () => {
    const { service, grant, manager, registrations } = setup();
    grant.feeWaived = false;
    const registration = { id: 42, accessGrantId: grant.id, status: RegistrationStatus.RECEIVED, feeWaived: false, adminNotes: null };
    registrations.findOne.mockResolvedValue(registration);
    manager.findOne.mockImplementation(async (entity) => (entity === RegistrationAccessGrant ? grant : registration) as never);
    await service.updateStatus(registration.id, { status: RegistrationStatus.CONFIRMED, feeWaived: true });
    expect(manager.update).toHaveBeenCalledWith(PairRegistration, { id: registration.id }, {
      status: RegistrationStatus.CONFIRMED, feeWaived: true, adminNotes: null,
    });
    expect(manager.update).toHaveBeenCalledWith(RegistrationAccessGrant, { id: grant.id }, { feeWaived: true });
  });

  it('only returns editable data while the token is enabled, without internal notes or storage identifiers', async () => {
    const { service, grant, registrations } = setup();
    registrations.findOne.mockResolvedValue({ ...registrationDto, adminNotes: 'Private', paymentProofStoredName: 'secret.pdf', paymentProofOriginalName: 'pago.pdf', playerOnePhotoStoredName: 'drive:secret', playerOnePhotoOriginalName: 'foto.jpg' });
    const access = await service.getPublicAccessGrant(grant.token);
    expect(access.registration?.fields.playerOneName).toBe('Uno');
    expect(access.registration?.photos.playerOne).toBe('foto.jpg');
    expect(access.registration?.paymentProofName).toBe('pago.pdf');
    expect(JSON.stringify(access)).not.toMatch(/Private|secret|adminNotes|StoredName/);
    for (const status of [RegistrationAccessGrantStatus.USED, RegistrationAccessGrantStatus.REVOKED]) {
      grant.status = status;
      expect((await service.getPublicAccessGrant(grant.token)).registration).toBeNull();
    }
  });

  it('updates the same registration, preserves confirmation and files, and adds the substitute', async () => {
    const { service, grant, manager, players } = setup();
    grant.feeWaived = false;
    const previous = { ...registrationDto, id: 42, status: RegistrationStatus.CONFIRMED, adminNotes: 'Reviewed', feePerPlayer: 12000, paymentProofStoredName: 'pago.pdf', playerOnePhotoStoredName: 'drive:old' };
    manager.findOne.mockImplementation(async (entity) => {
      if (entity === RegistrationAccessGrant) return grant;
      if (entity === PairRegistration) return previous;
      return null;
    });
    const dto = { ...registrationDto, playerOneName: 'Nombre corregido', playerThreeName: 'Suplente', playerThreeDni: '33333333', playerThreeCountry: 'Argentina', playerThreeCuil: '27333333339' };
    await expect(service.createPublic(dto)).rejects.toThrow('nuevo comprobante');
    expect(manager.save).not.toHaveBeenCalled();
    const result = await service.createPublic(dto, { paymentProof: { filename: 'extra.pdf', originalname: 'suplente.pdf', mimetype: 'application/pdf', size: 100 } as Express.Multer.File });
    expect(result.message).toContain('actualizada');
    expect(manager.save).toHaveBeenCalledWith(PairRegistration, expect.objectContaining({ id: 42, status: 'CONFIRMED', adminNotes: 'Reviewed', feePerPlayer: 12000, paymentProofStoredName: 'pago.pdf', playerOnePhotoStoredName: 'drive:old', playerOneName: 'Nombre corregido', playerThreeName: 'Suplente' }));
    expect(players.syncRegistrationPlayers).toHaveBeenCalledWith(expect.anything(), { manager, previous });
    expect(manager.save).toHaveBeenCalledWith(RegistrationPayment, expect.objectContaining({ kind: 'ADDITIONAL', players: 1, rosterSize: 3, amount: 12000, storedName: 'extra.pdf' }));
  });

  it('aborts a correction if synchronizing the players fails', async () => {
    const { service, grant, manager, players } = setup();
    manager.findOne.mockImplementation(async (entity) => {
      if (entity === RegistrationAccessGrant) return grant;
      if (entity === PairRegistration) return { ...registrationDto, id: 42 };
      return null;
    });
    players.syncRegistrationPlayers.mockRejectedValue(new Error('Sync failed'));
    await expect(service.createPublic(registrationDto)).rejects.toThrow('Sync failed');
  });

  it('requires the added-player proof even for a deferred non-waived registration', async () => {
    const { service, grant, manager } = setup();
    const previous = { ...registrationDto, id: 42, feeWaived: false, paymentDeferredUntilConfirmed: true };
    manager.findOne.mockImplementation(async (entity) => {
      if (entity === RegistrationAccessGrant) return grant;
      if (entity === PairRegistration) return previous;
      return null;
    });
    await expect(service.createPublic({ ...registrationDto, playerThreeName: 'Suplente', playerThreeDni: '33333333', playerThreeCountry: 'Argentina', playerThreeCuil: '27333333339' })).rejects.toThrow('nuevo comprobante');
    expect(manager.save).not.toHaveBeenCalled();
  });

  it('does not charge again for a substitute whose payment was already recorded', async () => {
    const { service, grant, manager } = setup();
    const previous = { ...registrationDto, id: 42, feeWaived: false, paymentProofStoredName: 'initial.pdf' };
    manager.findOne.mockImplementation(async (entity) => {
      if (entity === RegistrationAccessGrant) return grant;
      if (entity === PairRegistration) return previous;
      return null;
    });
    manager.find.mockResolvedValue([{ rosterSize: 3, amount: 15000 }]);
    await service.createPublic({ ...registrationDto, playerThreeName: 'Suplente', playerThreeDni: '33333333', playerThreeCountry: 'Argentina', playerThreeCuil: '27333333339' });
    expect(manager.save).toHaveBeenCalledOnce();
    expect(manager.save.mock.calls[0][0]).toBe(PairRegistration);
  });

  it('rejects duplicate players before consuming the token', async () => {
    const { service, manager } = setup();
    await expect(service.createPublic({ ...registrationDto, playerTwoDni: registrationDto.playerOneDni })).rejects.toThrow('DNI diferentes');
    expect(manager.update).not.toHaveBeenCalled();
  });
});
