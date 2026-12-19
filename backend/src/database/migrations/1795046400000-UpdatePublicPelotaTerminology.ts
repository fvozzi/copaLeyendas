import { MigrationInterface, QueryRunner } from 'typeorm';

export class UpdatePublicPelotaTerminology1795046400000 implements MigrationInterface {
  name = 'UpdatePublicPelotaTerminology1795046400000';

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const column of ['title', 'excerpt', 'body']) {
      await queryRunner.query(`
        UPDATE "content_posts"
        SET "${column}" = replace(
          replace(
            replace("${column}", 'PELOTA PALETA', 'PELOTA A PALETA'),
            'Pelota paleta', 'Pelota a Paleta'
          ),
          'pelota paleta', 'pelota a paleta'
        )
        WHERE "${column}" LIKE '%pelota paleta%'
           OR "${column}" LIKE '%Pelota paleta%'
           OR "${column}" LIKE '%PELOTA PALETA%'
      `);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const column of ['title', 'excerpt', 'body']) {
      await queryRunner.query(`
        UPDATE "content_posts"
        SET "${column}" = replace(
          replace(
            replace("${column}", 'PELOTA A PALETA', 'PELOTA PALETA'),
            'Pelota a Paleta', 'Pelota paleta'
          ),
          'pelota a paleta', 'pelota paleta'
        )
        WHERE "${column}" LIKE '%pelota a paleta%'
           OR "${column}" LIKE '%Pelota a Paleta%'
           OR "${column}" LIKE '%PELOTA A PALETA%'
      `);
    }
  }
}
