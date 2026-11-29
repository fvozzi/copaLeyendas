import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { PasswordResetToken } from './password-reset-token.entity';
import { User, UserRole } from './user.entity';

vi.mock('./user.entity', () => ({ User: class User {}, UserRole: { DIRECTOR: 'DIRECTOR', COURT_LEADER: 'COURT_LEADER' } }));
vi.mock('./password-reset-token.entity', () => ({ PasswordResetToken: class PasswordResetToken {} }));

const user = { id: 7, email: 'direccion@example.com', name: 'Dirección', role: UserRole.DIRECTOR, passwordHash: 'old-hash' } as User;

function setup(foundUser: User | null = user) {
  const users = { findOne: vi.fn().mockResolvedValue(foundUser) };
  const manager = { findOne: vi.fn(), update: vi.fn(), transaction: vi.fn(async (work) => work(manager)) };
  const tokens = {
    findOne: vi.fn().mockResolvedValue(null), create: vi.fn((value) => value),
    save: vi.fn(async (value) => ({ id: 4, ...value })), delete: vi.fn(), manager,
  };
  const mailer = {
    assertConfigured: vi.fn(), resetUrl: vi.fn((token: string) => `https://copaleyendas.com.ar/app/restablecer-password?token=${token}`),
    send: vi.fn().mockResolvedValue(undefined),
  };
  const service = new AuthService(users as never, tokens as never, { signAsync: vi.fn() } as never, mailer as never);
  return { service, users, tokens, manager, mailer };
}

describe('AuthService password reset', () => {
  it('returns the same generic response for an unknown email without creating a token', async () => {
    const { service, tokens, mailer } = setup(null);
    const result = await service.requestPasswordReset('missing@example.com');
    expect(result.message).toContain('Si el email corresponde');
    expect(mailer.assertConfigured).toHaveBeenCalledOnce();
    expect(tokens.save).not.toHaveBeenCalled();
  });

  it('stores only a token hash and sends a 30-minute reset link', async () => {
    const { service, tokens, mailer } = setup();
    const before = Date.now();
    await service.requestPasswordReset(' DIRECCION@example.com ');
    const rawToken = mailer.resetUrl.mock.calls[0][0];
    const stored = tokens.create.mock.calls[0][0];
    expect(rawToken).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.tokenHash).not.toBe(rawToken);
    expect(stored.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 30 * 60_000 - 1000);
    expect(mailer.send).toHaveBeenCalledWith(user.email, user.name, expect.stringContaining(rawToken));
  });

  it('consumes the token, updates the password hash and invalidates other links', async () => {
    const { service, manager } = setup();
    manager.findOne.mockResolvedValue({ id: 4, userId: user.id, tokenHash: 'stored', usedAt: null, expiresAt: new Date(Date.now() + 60_000) } as PasswordResetToken);
    manager.update.mockResolvedValue({ affected: 1 });
    await expect(service.resetPassword('a'.repeat(64), 'nueva-segura-123')).resolves.toEqual({ message: expect.stringContaining('actualizada') });
    expect(manager.update).toHaveBeenCalledWith(User, { id: user.id }, { passwordHash: expect.any(String) });
    const passwordUpdate = manager.update.mock.calls.find(([entity]) => entity === User)?.[2];
    expect(passwordUpdate.passwordHash).not.toBe('nueva-segura-123');
    expect(manager.update).toHaveBeenCalledWith(PasswordResetToken, expect.objectContaining({ userId: user.id }), expect.objectContaining({ usedAt: expect.any(Date) }));
  });

  it('rejects an expired link', async () => {
    const { service, manager } = setup();
    manager.findOne.mockResolvedValue({ id: 4, userId: user.id, usedAt: null, expiresAt: new Date(Date.now() - 1) });
    await expect(service.resetPassword('a'.repeat(64), 'nueva-segura-123')).rejects.toBeInstanceOf(BadRequestException);
  });
});
