import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProfileFields1797200000000 implements MigrationInterface {
  async up(query: QueryRunner) {
    await query.query(`ALTER TABLE "user"
      ALTER COLUMN "phone" TYPE varchar(20),
      ADD COLUMN "middleName" varchar NOT NULL DEFAULT '',
      ADD COLUMN "email" varchar NOT NULL DEFAULT ''`);
  }

  async down(query: QueryRunner) {
    await query.query(`ALTER TABLE "user"
      ALTER COLUMN "phone" TYPE varchar(10),
      DROP COLUMN "middleName", DROP COLUMN "email"`);
  }
}
