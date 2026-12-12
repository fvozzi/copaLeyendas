import { MigrationInterface, QueryRunner } from 'typeorm';

export class PlanTournamentTeamsAndLockZoneEntries1793923200000 implements MigrationInterface {
  name = 'PlanTournamentTeamsAndLockZoneEntries1793923200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "tournament_categories" ADD "plannedTeamCount" integer NOT NULL DEFAULT 0');
    await queryRunner.query('ALTER TABLE "zone_entries" ADD "locked" boolean NOT NULL DEFAULT false');
    await queryRunner.query('ALTER TABLE "registration_access_grants" ADD "tournamentId" integer');
    await queryRunner.query(`UPDATE "registration_access_grants" AS access_grant SET "tournamentId" = candidate."tournamentId" FROM (
      SELECT DISTINCT ON (registration."accessGrantId") registration."accessGrantId", category."tournamentId"
      FROM "pair_registrations" registration
      INNER JOIN "zone_entries" entry ON entry."registrationId" = registration.id
      INNER JOIN "zones" zone ON zone.id = entry."zoneId"
      INNER JOIN "tournament_categories" category ON category.id = zone."tournamentCategoryId"
      ORDER BY registration."accessGrantId", category."tournamentId" DESC
    ) candidate WHERE access_grant.id = candidate."accessGrantId"`);
    await queryRunner.query(`UPDATE "registration_access_grants" AS access_grant SET "tournamentId" = (
      SELECT category."tournamentId" FROM "tournament_categories" category
      INNER JOIN "tournaments" tournament ON tournament.id = category."tournamentId"
      WHERE category."categoryId" = access_grant."categoryId"
      ORDER BY (tournament.status = 'ACTIVE') DESC, tournament."startsAt" DESC NULLS LAST, tournament.id DESC LIMIT 1
    ) WHERE access_grant."tournamentId" IS NULL`);
    await queryRunner.query('ALTER TABLE "registration_access_grants" ADD CONSTRAINT "FK_registration_grant_tournament" FOREIGN KEY ("tournamentId") REFERENCES "tournaments"("id") ON DELETE CASCADE');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "registration_access_grants" DROP CONSTRAINT "FK_registration_grant_tournament"');
    await queryRunner.query('ALTER TABLE "registration_access_grants" DROP COLUMN "tournamentId"');
    await queryRunner.query('ALTER TABLE "zone_entries" DROP COLUMN "locked"');
    await queryRunner.query('ALTER TABLE "tournament_categories" DROP COLUMN "plannedTeamCount"');
  }
}
