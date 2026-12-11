import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPlayerPushSubscriptions1793836800000 implements MigrationInterface {
  name = 'AddPlayerPushSubscriptions1793836800000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "player_push_subscriptions" (
        "id" SERIAL NOT NULL,
        "documentNumber" character varying(80) NOT NULL,
        "endpoint" text NOT NULL,
        "p256dh" text NOT NULL,
        "auth" text NOT NULL,
        "userAgent" character varying,
        "lastNotificationKey" character varying,
        "lastSuccessAt" TIMESTAMP WITH TIME ZONE,
        "lastFailureAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_player_push_subscriptions_endpoint" UNIQUE ("endpoint"),
        CONSTRAINT "PK_player_push_subscriptions" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS "IDX_player_push_subscriptions_document" ON "player_push_subscriptions" ("documentNumber")');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "player_push_subscriptions"');
  }
}
