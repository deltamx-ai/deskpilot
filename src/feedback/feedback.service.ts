import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { WorkspacesService } from '../workspaces/workspaces.service.js';
import type { UpsertFeedbackDto } from './dto/upsert-feedback.dto.js';
import { FeedbackRepository } from './feedback.repository.js';
import type { AnswerFeedback } from '../database/schema/feedback.schema.js';

const reasonByApi = {
  ANSWER_INCORRECT: 'answer_incorrect',
  SOURCE_IRRELEVANT: 'source_irrelevant',
  SOURCE_OUTDATED: 'source_outdated',
  MISSING_INFORMATION: 'missing_information',
  ANSWER_UNCLEAR: 'answer_unclear',
  OTHER: 'other',
} as const;

@Injectable()
export class FeedbackService {
  constructor(
    private readonly repository: FeedbackRepository,
    private readonly workspacesService: WorkspacesService,
  ) {}

  async upsert(
    workspaceId: string,
    messageId: string,
    userId: string,
    dto: UpsertFeedbackDto,
  ): Promise<AnswerFeedback> {
    await this.workspacesService.get(workspaceId, userId);
    const row = await this.repository.findAssistantMessageForUser(
      workspaceId,
      messageId,
      userId,
    );

    if (!row) {
      throw new NotFoundException('Assistant message not found');
    }

    const reason = dto.reason ? reasonByApi[dto.reason] : null;

    if (dto.rating === 'NEGATIVE' && !reason) {
      throw new BadRequestException('Negative feedback requires a reason');
    }

    return this.repository.upsert({
      workspaceId,
      messageId,
      userId,
      rating: dto.rating === 'POSITIVE' ? 'positive' : 'negative',
      reason,
      comment: dto.comment ?? null,
    });
  }

  async getMine(
    workspaceId: string,
    messageId: string,
    userId: string,
  ): Promise<AnswerFeedback> {
    await this.workspacesService.get(workspaceId, userId);
    const row = await this.repository.findAssistantMessageForUser(
      workspaceId,
      messageId,
      userId,
    );

    if (!row) {
      throw new NotFoundException('Assistant message not found');
    }

    const feedback = await this.repository.findForUser(
      workspaceId,
      messageId,
      userId,
    );

    if (!feedback) {
      throw new NotFoundException('Feedback not found');
    }

    return feedback;
  }
}
