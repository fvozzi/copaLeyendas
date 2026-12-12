import { MigrationInterface, QueryRunner } from 'typeorm';

export class MovePlayerTeamsToTournaments1794009600000 implements MigrationInterface {
  name = 'MovePlayerTeamsToTournaments1794009600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "public"."player_sex" AS ENUM('FEMALE', 'MALE', 'OTHER')`);
    await queryRunner.query(`ALTER TABLE "players" ADD "sex" "public"."player_sex" NOT NULL DEFAULT 'FEMALE'`);
    await queryRunner.query(`ALTER TABLE "players" ADD "country" character varying NOT NULL DEFAULT 'Argentina'`);
    await queryRunner.query(`ALTER TABLE "pair_registrations" ADD "playerOneCountry" character varying NOT NULL DEFAULT 'Argentina'`);
    await queryRunner.query(`ALTER TABLE "pair_registrations" ADD "playerOneCuil" character varying`);
    await queryRunner.query(`ALTER TABLE "pair_registrations" ADD "playerTwoCountry" character varying NOT NULL DEFAULT 'Argentina'`);
    await queryRunner.query(`ALTER TABLE "pair_registrations" ADD "playerTwoCuil" character varying`);
    await queryRunner.query(`ALTER TABLE "pair_registrations" ADD "playerThreeCountry" character varying`);
    await queryRunner.query(`ALTER TABLE "pair_registrations" ADD "playerThreeCuil" character varying`);
    await queryRunner.query(`
      CREATE TABLE "tournament_player_assignments" (
        "id" SERIAL NOT NULL,
        "tournamentId" integer NOT NULL,
        "playerId" integer NOT NULL,
        "localityId" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_tournament_player_assignment" UNIQUE ("tournamentId", "playerId"),
        CONSTRAINT "PK_tournament_player_assignments" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`ALTER TABLE "tournament_player_assignments" ADD CONSTRAINT "FK_player_assignment_tournament" FOREIGN KEY ("tournamentId") REFERENCES "tournaments"("id") ON DELETE CASCADE`);
    await queryRunner.query(`ALTER TABLE "tournament_player_assignments" ADD CONSTRAINT "FK_player_assignment_player" FOREIGN KEY ("playerId") REFERENCES "players"("id") ON DELETE CASCADE`);
    await queryRunner.query(`ALTER TABLE "tournament_player_assignments" ADD CONSTRAINT "FK_player_assignment_locality" FOREIGN KEY ("localityId") REFERENCES "localities"("id") ON DELETE CASCADE`);

    // Registrations are the strongest evidence of whom a player represented in
    // each edition. Keep the most recently updated registration if old data has
    // more than one team for the same player and tournament.
    await queryRunner.query(`
      INSERT INTO "tournament_player_assignments" ("tournamentId", "playerId", "localityId")
      SELECT candidate."tournamentId", candidate."playerId", candidate."localityId"
      FROM (
        SELECT access_grant."tournamentId", player.id AS "playerId", registration."localityId",
          row_number() OVER (
            PARTITION BY access_grant."tournamentId", player.id
            ORDER BY registration."updatedAt" DESC, registration.id DESC
          ) AS position
        FROM "pair_registrations" registration
        INNER JOIN "registration_access_grants" access_grant ON access_grant.id = registration."accessGrantId"
        CROSS JOIN LATERAL (VALUES
          (registration."playerOneDni"),
          (registration."playerTwoDni"),
          (registration."playerThreeDni")
        ) roster(dni)
        INNER JOIN "players" player ON trim(player.dni) = trim(roster.dni)
        WHERE access_grant."tournamentId" IS NOT NULL AND roster.dni IS NOT NULL
      ) candidate
      WHERE candidate.position = 1
      ON CONFLICT ("tournamentId", "playerId") DO UPDATE SET "localityId" = EXCLUDED."localityId"
    `);

    await queryRunner.query(`
      UPDATE "players" player SET "country" = 'Uruguay'
      WHERE EXISTS (
        SELECT 1 FROM "tournament_player_assignments" assignment
        INNER JOIN "localities" locality ON locality.id = assignment."localityId"
        WHERE assignment."playerId" = player.id
          AND lower(trim(locality."provinceName")) = 'uruguay'
      )
    `);
    await queryRunner.query(`
      UPDATE "pair_registrations" registration SET
        "playerOneCountry" = COALESCE((SELECT player.country FROM "players" player WHERE trim(player.dni) = trim(registration."playerOneDni") LIMIT 1), 'Argentina'),
        "playerOneCuil" = (SELECT player.cuil FROM "players" player WHERE trim(player.dni) = trim(registration."playerOneDni") LIMIT 1),
        "playerTwoCountry" = COALESCE((SELECT player.country FROM "players" player WHERE trim(player.dni) = trim(registration."playerTwoDni") LIMIT 1), 'Argentina'),
        "playerTwoCuil" = (SELECT player.cuil FROM "players" player WHERE trim(player.dni) = trim(registration."playerTwoDni") LIMIT 1),
        "playerThreeCountry" = (SELECT player.country FROM "players" player WHERE registration."playerThreeDni" IS NOT NULL AND trim(player.dni) = trim(registration."playerThreeDni") LIMIT 1),
        "playerThreeCuil" = (SELECT player.cuil FROM "players" player WHERE registration."playerThreeDni" IS NOT NULL AND trim(player.dni) = trim(registration."playerThreeDni") LIMIT 1)
    `);

    // Every roster that exists before this refactor belongs to the only active
    // edition (Silvina Cimadamore). This also preserves manually created teams
    // whose locality has no category or no registration yet.
    await queryRunner.query(`
      INSERT INTO "tournament_player_assignments" ("tournamentId", "playerId", "localityId")
      SELECT edition.id, player.id, player."localityId"
      FROM "players" player
      CROSS JOIN LATERAL (
        SELECT tournament.id
        FROM "tournaments" tournament
        WHERE tournament.status = 'ACTIVE'
        ORDER BY (lower(tournament.name) = lower('Silvina Cimadamore')) DESC,
          tournament."startsAt" DESC NULLS LAST, tournament.id DESC
        LIMIT 1
      ) edition
      WHERE player."localityId" IS NOT NULL
      ON CONFLICT ("tournamentId", "playerId") DO UPDATE SET "localityId" = EXCLUDED."localityId"
    `);

    await queryRunner.query(`ALTER TABLE "players" DROP CONSTRAINT "FK_players_locality"`);
    await queryRunner.query(`ALTER TABLE "players" DROP COLUMN "localityId"`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "players" ADD "localityId" integer`);
    await queryRunner.query(`
      UPDATE "players" player
      SET "localityId" = latest."localityId"
      FROM (
        SELECT DISTINCT ON (assignment."playerId") assignment."playerId", assignment."localityId"
        FROM "tournament_player_assignments" assignment
        INNER JOIN "tournaments" tournament ON tournament.id = assignment."tournamentId"
        ORDER BY assignment."playerId", (tournament.status = 'ACTIVE') DESC, tournament."startsAt" DESC NULLS LAST, assignment.id DESC
      ) latest
      WHERE latest."playerId" = player.id
    `);
    await queryRunner.query(`ALTER TABLE "players" ADD CONSTRAINT "FK_players_locality" FOREIGN KEY ("localityId") REFERENCES "localities"("id") ON DELETE SET NULL`);
    await queryRunner.query(`ALTER TABLE "tournament_player_assignments" DROP CONSTRAINT "FK_player_assignment_locality"`);
    await queryRunner.query(`ALTER TABLE "tournament_player_assignments" DROP CONSTRAINT "FK_player_assignment_player"`);
    await queryRunner.query(`ALTER TABLE "tournament_player_assignments" DROP CONSTRAINT "FK_player_assignment_tournament"`);
    await queryRunner.query(`DROP TABLE "tournament_player_assignments"`);
    await queryRunner.query(`ALTER TABLE "pair_registrations" DROP COLUMN "playerThreeCuil"`);
    await queryRunner.query(`ALTER TABLE "pair_registrations" DROP COLUMN "playerThreeCountry"`);
    await queryRunner.query(`ALTER TABLE "pair_registrations" DROP COLUMN "playerTwoCuil"`);
    await queryRunner.query(`ALTER TABLE "pair_registrations" DROP COLUMN "playerTwoCountry"`);
    await queryRunner.query(`ALTER TABLE "pair_registrations" DROP COLUMN "playerOneCuil"`);
    await queryRunner.query(`ALTER TABLE "pair_registrations" DROP COLUMN "playerOneCountry"`);
    await queryRunner.query(`ALTER TABLE "players" DROP COLUMN "country"`);
    await queryRunner.query(`ALTER TABLE "players" DROP COLUMN "sex"`);
    await queryRunner.query(`DROP TYPE "public"."player_sex"`);
  }
}
