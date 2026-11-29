import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCommunityCourtCurrentlyInUse1792886400000 implements MigrationInterface {
  name = 'AddCommunityCourtCurrentlyInUse1792886400000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" ADD COLUMN IF NOT EXISTS "currentlyInUse" boolean NOT NULL DEFAULT true');
    await queryRunner.query('UPDATE "community_courts" SET "currentlyInUse" = true');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" DROP COLUMN IF EXISTS "currentlyInUse"');
  }
}
