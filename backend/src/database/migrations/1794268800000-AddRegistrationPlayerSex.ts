import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRegistrationPlayerSex1794268800000 implements MigrationInterface {
  name = 'AddRegistrationPlayerSex1794268800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "pair_registrations" ADD "playerOneSex" "public"."player_sex" NOT NULL DEFAULT 'FEMALE'`);
    await queryRunner.query(`ALTER TABLE "pair_registrations" ADD "playerTwoSex" "public"."player_sex" NOT NULL DEFAULT 'FEMALE'`);
    await queryRunner.query(`ALTER TABLE "pair_registrations" ADD "playerThreeSex" "public"."player_sex"`);
    await queryRunner.query(`
      UPDATE "pair_registrations" registration
      SET "playerOneSex" = player.sex
      FROM "players" player
      WHERE UPPER(REGEXP_REPLACE(COALESCE(player.dni, ''), '[^A-Za-z0-9]', '', 'g'))
        = UPPER(REGEXP_REPLACE(COALESCE(registration."playerOneDni", ''), '[^A-Za-z0-9]', '', 'g'))
    `);
    await queryRunner.query(`
      UPDATE "pair_registrations" registration
      SET "playerTwoSex" = player.sex
      FROM "players" player
      WHERE UPPER(REGEXP_REPLACE(COALESCE(player.dni, ''), '[^A-Za-z0-9]', '', 'g'))
        = UPPER(REGEXP_REPLACE(COALESCE(registration."playerTwoDni", ''), '[^A-Za-z0-9]', '', 'g'))
    `);
    await queryRunner.query(`
      UPDATE "pair_registrations" registration
      SET "playerThreeSex" = player.sex
      FROM "players" player
      WHERE registration."playerThreeDni" IS NOT NULL
        AND UPPER(REGEXP_REPLACE(COALESCE(player.dni, ''), '[^A-Za-z0-9]', '', 'g'))
          = UPPER(REGEXP_REPLACE(COALESCE(registration."playerThreeDni", ''), '[^A-Za-z0-9]', '', 'g'))
    `);
    await queryRunner.query(`UPDATE "pair_registrations" SET "playerThreeSex" = 'FEMALE' WHERE "playerThreeName" IS NOT NULL AND "playerThreeSex" IS NULL`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "pair_registrations" DROP COLUMN "playerThreeSex"');
    await queryRunner.query('ALTER TABLE "pair_registrations" DROP COLUMN "playerTwoSex"');
    await queryRunner.query('ALTER TABLE "pair_registrations" DROP COLUMN "playerOneSex"');
  }
}
