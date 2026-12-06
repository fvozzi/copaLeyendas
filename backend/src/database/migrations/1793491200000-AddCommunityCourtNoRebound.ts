import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCommunityCourtNoRebound1793491200000 implements MigrationInterface {
  name = 'AddCommunityCourtNoRebound1793491200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" DROP CONSTRAINT IF EXISTS "CHK_community_back_type"');
    await queryRunner.query(`ALTER TABLE "community_courts" ADD CONSTRAINT "CHK_community_back_type" CHECK ("frontonBackType" IS NULL OR "frontonBackType" IN ('REBOUND', 'FREE_LIFT', 'NO_REBOUND'))`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" DROP CONSTRAINT IF EXISTS "CHK_community_back_type"');
    await queryRunner.query(`UPDATE "community_courts" SET "frontonBackType" = 'FREE_LIFT' WHERE "frontonBackType" = 'NO_REBOUND'`);
    await queryRunner.query(`ALTER TABLE "community_courts" ADD CONSTRAINT "CHK_community_back_type" CHECK ("frontonBackType" IS NULL OR "frontonBackType" IN ('REBOUND', 'FREE_LIFT'))`);
  }
}
