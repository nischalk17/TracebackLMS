import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { REVEAL_POLICIES } from '../../entities/quiz.entity';
import type { RevealPolicy } from '../../entities/quiz.entity';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class QuizQuestionDto {
  @ApiPropertyOptional({
    description:
      'Id of an existing question; keeps its answer history when editing',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ example: 'What does DTO stand for?' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  text: string;

  @ApiProperty({ example: ['Data Transfer Object', 'Direct Table Output'] })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(300, { each: true })
  options: string[];

  @ApiProperty({ description: 'Index of the right option', example: 0 })
  @IsInt()
  @Min(0)
  correctIndex: number;

  @ApiPropertyOptional({
    example: 'Generics',
    description: 'Topic this question tests (defaults to the course title)',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(80)
  skill?: string;

  @ApiPropertyOptional({
    description:
      'Why the right answer is right. Shown to students after an attempt, depending on the quiz setting; send an empty string to clear it',
    maxLength: 1000,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  explanation?: string;
}

export class UpsertQuizDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiProperty({ minimum: 0, maximum: 100, example: 70 })
  @IsInt()
  @Min(0)
  @Max(100)
  passingScore: number;

  @ApiPropertyOptional({
    enum: REVEAL_POLICIES,
    default: 'after_attempt',
    description:
      'When students see the right answers and explanations: after every attempt (default), only after passing, or never',
  })
  @IsOptional()
  @IsIn(REVEAL_POLICIES)
  revealAnswers?: RevealPolicy;

  @ApiProperty({ type: [QuizQuestionDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => QuizQuestionDto)
  questions: QuizQuestionDto[];
}

export class SubmitAttemptDto {
  @ApiProperty({ description: 'Chosen option index per question, in order' })
  @IsArray()
  @ArrayMaxSize(50)
  @IsInt({ each: true })
  @Min(0, { each: true })
  answers: number[];
}
