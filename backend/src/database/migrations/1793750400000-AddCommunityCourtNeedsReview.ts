import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCommunityCourtNeedsReview1793750400000 implements MigrationInterface {
  name = 'AddCommunityCourtNeedsReview1793750400000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" ADD COLUMN IF NOT EXISTS "needsReview" boolean NOT NULL DEFAULT false');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" DROP COLUMN IF EXISTS "needsReview"');
  }
}
