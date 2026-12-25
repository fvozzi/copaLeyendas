import { MigrationInterface, QueryRunner } from 'typeorm';

export class InheritVenueDuration1795305600000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE "categories" ALTER COLUMN "matchDurationMinutes" DROP DEFAULT, ALTER COLUMN "matchDurationMinutes" DROP NOT NULL');
    // The previous migration assigned 40 to every existing category.
    await queryRunner.query('UPDATE "categories" SET "matchDurationMinutes" = NULL WHERE "matchDurationMinutes" = 40');
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('UPDATE "categories" SET "matchDurationMinutes" = 40 WHERE "matchDurationMinutes" IS NULL');
    await queryRunner.query('ALTER TABLE "categories" ALTER COLUMN "matchDurationMinutes" SET DEFAULT 40, ALTER COLUMN "matchDurationMinutes" SET NOT NULL');
  }
}
