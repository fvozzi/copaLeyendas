import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAnnualAgenda1794355200000 implements MigrationInterface {
  name = 'AddAnnualAgenda1794355200000';
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "public"."agenda_entry_type" AS ENUM('FRIENDLY', 'COPA_LEYENDAS')`);
    await queryRunner.query(`CREATE TABLE "event_calendars" ("id" SERIAL NOT NULL, "year" integer NOT NULL, "title" character varying(140) NOT NULL, "published" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_event_calendar_year" UNIQUE ("year"), CONSTRAINT "PK_event_calendars" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE TABLE "agenda_entries" ("id" SERIAL NOT NULL, "calendarId" integer NOT NULL, "type" "public"."agenda_entry_type" NOT NULL, "title" character varying(180) NOT NULL, "description" text, "startsAt" date NOT NULL, "endsAt" date NOT NULL, "placeName" character varying(180) NOT NULL, "address" character varying(240), "locality" character varying(120) NOT NULL, "province" character varying(120) NOT NULL, "country" character varying(120) NOT NULL DEFAULT 'Argentina', "latitude" numeric(10,7), "longitude" numeric(10,7), "tournamentId" integer, "flyerStoredName" character varying, "flyerOriginalName" character varying, "published" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_agenda_entries" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE TABLE "friendly_tournaments" ("id" SERIAL NOT NULL, "agendaEntryId" integer NOT NULL, "slug" character varying(180) NOT NULL, "summary" text, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_friendly_entry" UNIQUE ("agendaEntryId"), CONSTRAINT "UQ_friendly_slug" UNIQUE ("slug"), CONSTRAINT "PK_friendly_tournaments" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE TABLE "friendly_tournament_photos" ("id" SERIAL NOT NULL, "friendlyTournamentId" integer NOT NULL, "storedName" character varying NOT NULL, "originalName" character varying NOT NULL, "caption" character varying, "takenAt" date, "sortOrder" integer NOT NULL DEFAULT 0, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_friendly_tournament_photos" PRIMARY KEY ("id"))`);
    await queryRunner.query(`ALTER TABLE "agenda_entries" ADD CONSTRAINT "FK_agenda_calendar" FOREIGN KEY ("calendarId") REFERENCES "event_calendars"("id") ON DELETE CASCADE`);
    await queryRunner.query(`ALTER TABLE "agenda_entries" ADD CONSTRAINT "FK_agenda_tournament" FOREIGN KEY ("tournamentId") REFERENCES "tournaments"("id") ON DELETE SET NULL`);
    await queryRunner.query(`ALTER TABLE "friendly_tournaments" ADD CONSTRAINT "FK_friendly_agenda" FOREIGN KEY ("agendaEntryId") REFERENCES "agenda_entries"("id") ON DELETE CASCADE`);
    await queryRunner.query(`ALTER TABLE "friendly_tournament_photos" ADD CONSTRAINT "FK_friendly_photo" FOREIGN KEY ("friendlyTournamentId") REFERENCES "friendly_tournaments"("id") ON DELETE CASCADE`);
    await queryRunner.query(`CREATE INDEX "IDX_agenda_dates" ON "agenda_entries" ("startsAt", "endsAt")`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "friendly_tournament_photos"`); await queryRunner.query(`DROP TABLE "friendly_tournaments"`); await queryRunner.query(`DROP TABLE "agenda_entries"`); await queryRunner.query(`DROP TABLE "event_calendars"`); await queryRunner.query(`DROP TYPE "public"."agenda_entry_type"`);
  }
}
