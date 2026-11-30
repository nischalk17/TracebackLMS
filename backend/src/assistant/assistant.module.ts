import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Course } from '../entities/course.entity';
import { Enrollment } from '../entities/enrollment.entity';
import { Module as CourseModule } from '../entities/module.entity';
import { ModuleChunk } from '../entities/module-chunk.entity';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { GeminiProvider, LLM_PROVIDER } from './llm.provider';

@Module({
  imports: [
    TypeOrmModule.forFeature([Course, Enrollment, CourseModule, ModuleChunk]),
  ],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    { provide: LLM_PROVIDER, useClass: GeminiProvider },
  ],
})
export class AssistantModule {}
