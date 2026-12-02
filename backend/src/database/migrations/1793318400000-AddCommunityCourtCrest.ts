import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCommunityCourtCrest1793318400000 implements MigrationInterface {
  name = 'AddCommunityCourtCrest1793318400000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" ADD COLUMN IF NOT EXISTS "crestStoredName" character varying(100)');
    await queryRunner.query('ALTER TABLE "community_courts" ADD COLUMN IF NOT EXISTS "crestOriginalName" character varying(220)');
    await queryRunner.query('ALTER TABLE "community_courts" ADD COLUMN IF NOT EXISTS "crestMimeType" character varying(50)');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" DROP COLUMN IF EXISTS "crestMimeType"');
    await queryRunner.query('ALTER TABLE "community_courts" DROP COLUMN IF EXISTS "crestOriginalName"');
    await queryRunner.query('ALTER TABLE "community_courts" DROP COLUMN IF EXISTS "crestStoredName"');
  }
}
