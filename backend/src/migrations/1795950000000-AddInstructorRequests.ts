import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Instructor approval: a user can have an open request to become an instructor. Existing
 * users are untouched (both columns are nullable), so people who registered as instructors
 * before this change keep their role.
 */
export class AddInstructorRequests1795950000000 implements MigrationInterface {
  name = 'AddInstructorRequests1795950000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "instructorRequestStatus" character varying(16)`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD "instructorRequestedAt" TIMESTAMP`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "instructorRequestedAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" DROP COLUMN "instructorRequestStatus"`,
    );
  }
}
