import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { UserView } from '../users/users.types.js';
import { FeedbackResponseDto } from './dto/feedback-response.dto.js';
import { UpsertFeedbackDto } from './dto/upsert-feedback.dto.js';
import { FeedbackService } from './feedback.service.js';

@ApiTags('feedback')
@ApiBearerAuth()
@Controller('workspaces/:workspaceId/messages/:messageId/feedback')
export class FeedbackController {
  constructor(private readonly feedbackService: FeedbackService) {}

  @Put()
  @ApiOperation({
    summary: 'Create or update feedback for an assistant answer',
  })
  @ApiOkResponse({ type: FeedbackResponseDto })
  async upsert(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('messageId', new ParseUUIDPipe()) messageId: string,
    @Body() dto: UpsertFeedbackDto,
  ): Promise<FeedbackResponseDto> {
    return FeedbackResponseDto.from(
      await this.feedbackService.upsert(workspaceId, messageId, user.id, dto),
    );
  }

  @Get('me')
  @ApiOperation({ summary: 'Get my feedback for an assistant answer' })
  @ApiOkResponse({ type: FeedbackResponseDto })
  async getMine(
    @CurrentUser() user: UserView,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('messageId', new ParseUUIDPipe()) messageId: string,
  ): Promise<FeedbackResponseDto> {
    return FeedbackResponseDto.from(
      await this.feedbackService.getMine(workspaceId, messageId, user.id),
    );
  }
}
