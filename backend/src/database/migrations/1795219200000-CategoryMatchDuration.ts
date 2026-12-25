import { MigrationInterface, QueryRunner } from 'typeorm';

export class CategoryMatchDuration1795219200000 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE "categories" ADD "matchDurationMinutes" integer NOT NULL DEFAULT 40 CHECK ("matchDurationMinutes" BETWEEN 1 AND 240)');
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query('ALTER TABLE "categories" DROP COLUMN "matchDurationMinutes"');
  }
}
