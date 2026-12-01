import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCommunityCourtInstitutionName1793145600000 implements MigrationInterface {
  name = 'AddCommunityCourtInstitutionName1793145600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" ADD COLUMN "institutionName" character varying(160)');
    await queryRunner.query('UPDATE "community_courts" SET "institutionName" = "name"');
    await queryRunner.query('ALTER TABLE "community_courts" ALTER COLUMN "institutionName" SET NOT NULL');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" DROP COLUMN "institutionName"');
  }
}
