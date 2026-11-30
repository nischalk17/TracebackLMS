import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthUser } from '../auth/decorators/current-user.decorator';
import { AssistantService } from './assistant.service';

export class AskDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  question: string;
}

@ApiTags('assistant')
@ApiBearerAuth()
@Controller('courses/:courseId/assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  /** Whether the assistant is available for this course (the UI hides the chat if not). */
  @Get('status')
  status(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.assistant.status(courseId, user);
  }

  /** Ask a question answered only from this course's text lessons, with citations. */
  @Throttle({
    default: {
      limit: Number(process.env.ASSISTANT_RATE_LIMIT ?? 10),
      ttl: 60_000,
    },
  })
  @Post()
  ask(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: AskDto,
  ) {
    return this.assistant.ask(courseId, user, dto.question);
  }
}
