import { MigrationInterface, QueryRunner } from 'typeorm';

export class ExpandCommunityCourtColors1792800000000 implements MigrationInterface {
  name = 'ExpandCommunityCourtColors1792800000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" DROP CONSTRAINT IF EXISTS "CHK_community_court_color"');
    await queryRunner.query(`ALTER TABLE "community_courts" ADD CONSTRAINT "CHK_community_court_color" CHECK ("courtColor" IS NULL OR "courtColor" IN ('WHITE', 'BLUE', 'LIGHT_BLUE', 'GREEN', 'YELLOW', 'GRAY', 'OTHER'))`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE "community_courts" SET "courtColor" = 'GRAY' WHERE "courtColor" IN ('LIGHT_BLUE', 'YELLOW', 'OTHER')`);
    await queryRunner.query('ALTER TABLE "community_courts" DROP CONSTRAINT IF EXISTS "CHK_community_court_color"');
    await queryRunner.query(`ALTER TABLE "community_courts" ADD CONSTRAINT "CHK_community_court_color" CHECK ("courtColor" IS NULL OR "courtColor" IN ('WHITE', 'BLUE', 'GREEN', 'GRAY'))`);
  }
}
