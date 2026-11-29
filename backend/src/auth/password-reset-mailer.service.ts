import { BadGatewayException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class PasswordResetMailerService {
  private readonly logger = new Logger(PasswordResetMailerService.name);

  constructor(private readonly config: ConfigService) {}

  assertConfigured() {
    if (!this.apiKey() || !this.fromEmail()) {
      throw new ServiceUnavailableException('El recupero de contraseña todavía no está configurado. Contactá a la dirección del torneo.');
    }
  }

  resetUrl(token: string) {
    const url = new URL('/app/restablecer-password', this.config.get<string>('PUBLIC_SITE_URL', 'https://copaleyendas.com.ar'));
    url.searchParams.set('token', token);
    return url.toString();
  }

  async send(to: string, name: string, resetUrl: string) {
    this.assertConfigured();
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: this.fromEmail(),
        to: [to],
        subject: 'Restablecé tu contraseña de Copa Leyendas',
        text: `Hola ${name}. Recibimos una solicitud para restablecer tu contraseña. Abrí este enlace dentro de los próximos 30 minutos: ${resetUrl}\n\nSi no fuiste vos, ignorá este correo.`,
        html: `<p>Hola ${escapeHtml(name)}.</p><p>Recibimos una solicitud para restablecer tu contraseña de Copa Leyendas.</p><p><a href="${escapeHtml(resetUrl)}">Crear una nueva contraseña</a></p><p>El enlace vence en 30 minutos y puede utilizarse una sola vez.</p><p>Si no fuiste vos, ignorá este correo.</p>`,
      }),
    });
    if (!response.ok) {
      this.logger.error(`Resend rechazó un correo de recupero: status=${response.status}`);
      throw new BadGatewayException('No se pudo enviar el correo de recupero.');
    }
  }

  private apiKey() { return this.config.get<string>('RESEND_API_KEY')?.trim(); }
  private fromEmail() { return this.config.get<string>('PASSWORD_RESET_FROM_EMAIL')?.trim(); }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[character]!);
}
