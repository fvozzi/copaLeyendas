import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCommunityCourtLocationConfirmation1793577600000 implements MigrationInterface {
  name = 'AddCommunityCourtLocationConfirmation1793577600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" ADD COLUMN IF NOT EXISTS "locationConfirmed" boolean NOT NULL DEFAULT true');
    await queryRunner.query('ALTER TABLE "community_courts" ADD COLUMN IF NOT EXISTS "sourceName" character varying(160)');
    await queryRunner.query('ALTER TABLE "community_courts" ADD COLUMN IF NOT EXISTS "sourceUrl" character varying(300)');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" DROP COLUMN IF EXISTS "sourceUrl"');
    await queryRunner.query('ALTER TABLE "community_courts" DROP COLUMN IF EXISTS "sourceName"');
    await queryRunner.query('ALTER TABLE "community_courts" DROP COLUMN IF EXISTS "locationConfirmed"');
  }
}
