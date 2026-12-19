import { MigrationInterface, QueryRunner } from 'typeorm';

export class CapitalizePelotaAPaleta1795132800000 implements MigrationInterface {
  name = 'CapitalizePelotaAPaleta1795132800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const column of ['title', 'excerpt', 'body']) {
      await queryRunner.query(`
        UPDATE "content_posts"
        SET "${column}" = replace("${column}", 'pelota a paleta', 'Pelota a Paleta')
        WHERE "${column}" LIKE '%pelota a paleta%'
      `);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const column of ['title', 'excerpt', 'body']) {
      await queryRunner.query(`
        UPDATE "content_posts"
        SET "${column}" = replace("${column}", 'Pelota a Paleta', 'pelota a paleta')
        WHERE "${column}" LIKE '%Pelota a Paleta%'
      `);
    }
  }
}
