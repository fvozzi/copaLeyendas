import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCommunityCourtSourceAliases1793664000000 implements MigrationInterface {
  name = 'AddCommunityCourtSourceAliases1793664000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "community_courts" ADD COLUMN IF NOT EXISTS "sourceAliases" jsonb NOT NULL DEFAULT '[]'::jsonb`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" DROP COLUMN IF EXISTS "sourceAliases"');
  }
}
