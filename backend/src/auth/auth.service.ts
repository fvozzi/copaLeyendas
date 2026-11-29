import { createHash, randomBytes } from 'node:crypto';
import { BadRequestException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { PasswordResetMailerService } from './password-reset-mailer.service';
import { PasswordResetToken } from './password-reset-token.entity';
import { User } from './user.entity';

const RESET_RESPONSE = 'Si el email corresponde a un usuario, recibirás un enlace para restablecer la contraseña.';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(PasswordResetToken)
    private readonly resetTokens: Repository<PasswordResetToken>,
    private readonly jwtService: JwtService,
    private readonly resetMailer: PasswordResetMailerService,
  ) {}

  async login(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.usersRepository.findOne({ where: { email: normalizedEmail } });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const validPassword = await bcrypt.compare(password, user.passwordHash);

    if (!validPassword) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.buildAuthResponse(user);
  }

  async getCurrentUser(userId: number) {
    const user = await this.usersRepository.findOneOrFail({ where: { id: userId } });
    return this.serializeUser(user);
  }

  async requestPasswordReset(email: string) {
    this.resetMailer.assertConfigured();
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.usersRepository.findOne({ where: { email: normalizedEmail } });
    if (!user) return { message: RESET_RESPONSE };

    const recent = await this.resetTokens.findOne({
      where: { userId: user.id, createdAt: MoreThan(new Date(Date.now() - 60_000)) },
      order: { createdAt: 'DESC' },
    });
    if (recent) return { message: RESET_RESPONSE };

    const token = randomBytes(32).toString('hex');
    const resetToken = await this.resetTokens.save(this.resetTokens.create({
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + 30 * 60_000),
      usedAt: null,
    }));
    try {
      await this.resetMailer.send(user.email, user.name, this.resetMailer.resetUrl(token));
    } catch (error) {
      await this.resetTokens.delete({ id: resetToken.id });
      this.logger.error(`No se pudo enviar un recupero de contraseña para userId=${user.id}`, error instanceof Error ? error.stack : undefined);
    }
    return { message: RESET_RESPONSE };
  }

  async resetPassword(token: string, password: string) {
    const tokenHash = hashToken(token);
    const passwordHash = await bcrypt.hash(password, 12);
    await this.resetTokens.manager.transaction(async (manager) => {
      const resetToken = await manager.findOne(PasswordResetToken, { where: { tokenHash } });
      if (!resetToken || resetToken.usedAt || resetToken.expiresAt.getTime() <= Date.now()) {
        throw new BadRequestException('El enlace es inválido o ya venció. Solicitá uno nuevo.');
      }
      const consumed = await manager.update(PasswordResetToken, { id: resetToken.id, usedAt: IsNull() }, { usedAt: new Date() });
      if (consumed.affected !== 1) throw new BadRequestException('El enlace es inválido o ya venció. Solicitá uno nuevo.');
      await manager.update(User, { id: resetToken.userId }, { passwordHash });
      await manager.update(PasswordResetToken, { userId: resetToken.userId, usedAt: IsNull() }, { usedAt: new Date() });
    });
    return { message: 'Tu contraseña fue actualizada. Ya podés iniciar sesión.' };
  }

  private async buildAuthResponse(user: User) {
    return {
      accessToken: await this.jwtService.signAsync({
        sub: user.id,
        email: user.email,
        role: user.role,
      }),
      user: this.serializeUser(user),
    };
  }

  private serializeUser(user: User) {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };
  }
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}
