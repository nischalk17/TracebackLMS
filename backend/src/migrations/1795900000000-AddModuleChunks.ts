import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddModuleChunks1795900000000 implements MigrationInterface {
  name = 'AddModuleChunks1795900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "module_chunks" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "moduleId" uuid NOT NULL,
        "courseId" uuid NOT NULL,
        "position" integer NOT NULL,
        "text" text NOT NULL,
        "embedding" jsonb NOT NULL,
        "sourceHash" character varying NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_module_chunks_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_module_chunks_module" FOREIGN KEY ("moduleId") REFERENCES "modules"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_module_chunks_courseId" ON "module_chunks" ("courseId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_module_chunks_courseId"`);
    await queryRunner.query(`DROP TABLE "module_chunks"`);
  }
}
