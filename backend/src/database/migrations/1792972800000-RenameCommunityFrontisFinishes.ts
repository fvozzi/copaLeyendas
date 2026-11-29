import { MigrationInterface, QueryRunner } from 'typeorm';

export class RenameCommunityFrontisFinishes1792972800000 implements MigrationInterface {
  name = 'RenameCommunityFrontisFinishes1792972800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" DROP CONSTRAINT IF EXISTS "CHK_community_frontis_finish"');
    await queryRunner.query('ALTER TABLE "community_courts" ALTER COLUMN "frontisFinish" TYPE character varying(24)');
    await queryRunner.query(`UPDATE "community_courts" SET "frontisFinish" = CASE WHEN "frontisFinish" = 'HARD' THEN 'TRADITIONAL' WHEN "frontisFinish" = 'MARBLE' THEN 'HARD_STONE' ELSE "frontisFinish" END`);
    await queryRunner.query(`ALTER TABLE "community_courts" ADD CONSTRAINT "CHK_community_frontis_finish" CHECK ("frontisFinish" IS NULL OR "frontisFinish" IN ('TRADITIONAL', 'HARD_STONE'))`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" DROP CONSTRAINT IF EXISTS "CHK_community_frontis_finish"');
    await queryRunner.query(`UPDATE "community_courts" SET "frontisFinish" = CASE WHEN "frontisFinish" = 'TRADITIONAL' THEN 'HARD' WHEN "frontisFinish" = 'HARD_STONE' THEN 'MARBLE' ELSE "frontisFinish" END`);
    await queryRunner.query('ALTER TABLE "community_courts" ALTER COLUMN "frontisFinish" TYPE character varying(10)');
    await queryRunner.query(`ALTER TABLE "community_courts" ADD CONSTRAINT "CHK_community_frontis_finish" CHECK ("frontisFinish" IS NULL OR "frontisFinish" IN ('HARD', 'MARBLE'))`);
  }
}
