import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PasswordResetMailerService } from './password-reset-mailer.service';

describe('PasswordResetMailerService', () => {
  afterEach(() => vi.restoreAllMocks());

  it('requires an email provider configuration', () => {
    const mailer = new PasswordResetMailerService(new ConfigService({}));
    expect(() => mailer.assertConfigured()).toThrow(ServiceUnavailableException);
  });

  it('sends the reset link through Resend without exposing the API key in the body', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ id: 'email-id' }), { status: 200 }));
    const mailer = new PasswordResetMailerService(new ConfigService({
      RESEND_API_KEY: 'secret-api-key', PASSWORD_RESET_FROM_EMAIL: 'Copa <acceso@example.com>', PUBLIC_SITE_URL: 'https://example.com',
    }));
    const url = mailer.resetUrl('token-value');
    await mailer.send('user@example.com', 'Usuario', url);
    expect(url).toBe('https://example.com/app/restablecer-password?token=token-value');
    expect(fetchMock).toHaveBeenCalledWith('https://api.resend.com/emails', expect.objectContaining({ method: 'POST' }));
    const options = fetchMock.mock.calls[0][1]!;
    expect(options.headers).toEqual(expect.objectContaining({ Authorization: 'Bearer secret-api-key' }));
    expect(String(options.body)).toContain(url);
    expect(String(options.body)).not.toContain('secret-api-key');
  });
});
