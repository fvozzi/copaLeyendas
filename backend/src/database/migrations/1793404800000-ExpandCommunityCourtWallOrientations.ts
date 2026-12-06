import { MigrationInterface, QueryRunner } from 'typeorm';

export class ExpandCommunityCourtWallOrientations1793404800000 implements MigrationInterface {
  name = 'ExpandCommunityCourtWallOrientations1793404800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" DROP CONSTRAINT IF EXISTS "CHK_community_wall_orientation"');
    await queryRunner.query(`ALTER TABLE "community_courts" ADD CONSTRAINT "CHK_community_wall_orientation" CHECK ("frontonWallOrientation" IS NULL OR "frontonWallOrientation" IN ('LEFT_LONG', 'RIGHT_LONG', 'LEFT_ONLY', 'RIGHT_ONLY'))`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" DROP CONSTRAINT IF EXISTS "CHK_community_wall_orientation"');
    await queryRunner.query(`UPDATE "community_courts" SET "frontonWallOrientation" = 'LEFT_LONG' WHERE "frontonWallOrientation" = 'LEFT_ONLY'`);
    await queryRunner.query(`UPDATE "community_courts" SET "frontonWallOrientation" = 'RIGHT_LONG' WHERE "frontonWallOrientation" = 'RIGHT_ONLY'`);
    await queryRunner.query(`ALTER TABLE "community_courts" ADD CONSTRAINT "CHK_community_wall_orientation" CHECK ("frontonWallOrientation" IS NULL OR "frontonWallOrientation" IN ('LEFT_LONG', 'RIGHT_LONG'))`);
  }
}
