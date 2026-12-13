import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTournamentAssignmentCategory1794182400000 implements MigrationInterface {
  name = 'AddTournamentAssignmentCategory1794182400000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "tournament_player_assignments" ADD "categoryId" integer');
    await queryRunner.query(`
      UPDATE "tournament_player_assignments" assignment
      SET "categoryId" = candidate."categoryId"
      FROM (
        SELECT DISTINCT ON (assignment_inner.id) assignment_inner.id AS "assignmentId", registration."categoryId"
        FROM "tournament_player_assignments" assignment_inner
        INNER JOIN "players" player ON player.id = assignment_inner."playerId"
        INNER JOIN "pair_registrations" registration
          ON registration."localityId" = assignment_inner."localityId"
          AND trim(player.dni) IN (trim(registration."playerOneDni"), trim(registration."playerTwoDni"), trim(COALESCE(registration."playerThreeDni", '')))
        INNER JOIN "registration_access_grants" access_grant
          ON access_grant.id = registration."accessGrantId"
          AND access_grant."tournamentId" = assignment_inner."tournamentId"
        ORDER BY assignment_inner.id, registration."updatedAt" DESC, registration.id DESC
      ) candidate
      WHERE assignment.id = candidate."assignmentId"
    `);
    await queryRunner.query(`
      UPDATE "tournament_player_assignments" assignment
      SET "categoryId" = locality."categoryId"
      FROM "localities" locality
      WHERE assignment."localityId" = locality.id
        AND assignment."categoryId" IS NULL
        AND locality."categoryId" IS NOT NULL
    `);
    await queryRunner.query('ALTER TABLE "tournament_player_assignments" ADD CONSTRAINT "FK_player_assignment_category" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE RESTRICT');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "tournament_player_assignments" DROP CONSTRAINT "FK_player_assignment_category"');
    await queryRunner.query('ALTER TABLE "tournament_player_assignments" DROP COLUMN "categoryId"');
  }
}
