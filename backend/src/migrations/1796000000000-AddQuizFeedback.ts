import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Quiz feedback: an optional explanation per question and a per-quiz policy for when students
 * see the right answers. Existing quizzes get the default policy ("after_attempt") and no
 * explanations; both columns are safe to add to a table with data.
 */
export class AddQuizFeedback1796000000000 implements MigrationInterface {
  name = 'AddQuizFeedback1796000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "quiz_questions" ADD "explanation" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "quizzes" ADD "revealAnswers" character varying(16) NOT NULL DEFAULT 'after_attempt'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "quizzes" DROP COLUMN "revealAnswers"`,
    );
    await queryRunner.query(
      `ALTER TABLE "quiz_questions" DROP COLUMN "explanation"`,
    );
  }
}
