import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPasswordResetTokens1793059200000 implements MigrationInterface {
  name = 'AddPasswordResetTokens1793059200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE "password_reset_tokens" (
      "id" SERIAL NOT NULL,
      "userId" integer NOT NULL,
      "tokenHash" character(64) NOT NULL,
      "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL,
      "usedAt" TIMESTAMP WITH TIME ZONE,
      "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
      CONSTRAINT "PK_password_reset_tokens" PRIMARY KEY ("id"),
      CONSTRAINT "UQ_password_reset_tokens_hash" UNIQUE ("tokenHash"),
      CONSTRAINT "FK_password_reset_tokens_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
    )`);
    await queryRunner.query('CREATE INDEX "IDX_password_reset_tokens_user_created" ON "password_reset_tokens" ("userId", "createdAt")');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "password_reset_tokens"');
  }
}
