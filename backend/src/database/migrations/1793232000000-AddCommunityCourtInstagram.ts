import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCommunityCourtInstagram1793232000000 implements MigrationInterface {
  name = 'AddCommunityCourtInstagram1793232000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "community_courts" ADD COLUMN IF NOT EXISTS "contactInstagram" character varying(300)');
    await queryRunner.query(`
      UPDATE "community_courts"
      SET "contactInstagram" = "contactUrl", "contactUrl" = NULL
      WHERE LOWER(COALESCE("contactUrl", '')) LIKE '%instagram.com/%'
        AND "contactInstagram" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('UPDATE "community_courts" SET "contactUrl" = COALESCE("contactUrl", "contactInstagram") WHERE "contactInstagram" IS NOT NULL');
    await queryRunner.query('ALTER TABLE "community_courts" DROP COLUMN IF EXISTS "contactInstagram"');
  }
}
