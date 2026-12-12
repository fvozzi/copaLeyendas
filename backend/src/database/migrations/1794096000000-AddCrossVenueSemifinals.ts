import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCrossVenueSemifinals1794096000000 implements MigrationInterface {
  name = 'AddCrossVenueSemifinals1794096000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "tournament_categories" ADD "crossVenueSemifinals" boolean NOT NULL DEFAULT false');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "tournament_categories" DROP COLUMN "crossVenueSemifinals"');
  }
}
