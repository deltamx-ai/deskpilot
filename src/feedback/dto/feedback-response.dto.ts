import { ApiProperty } from '@nestjs/swagger';
import type { AnswerFeedback } from '../../database/schema/feedback.schema.js';

const ratingByDb = { positive: 'POSITIVE', negative: 'NEGATIVE' } as const;
const reasonByDb = {
  answer_incorrect: 'ANSWER_INCORRECT',
  source_irrelevant: 'SOURCE_IRRELEVANT',
  source_outdated: 'SOURCE_OUTDATED',
  missing_information: 'MISSING_INFORMATION',
  answer_unclear: 'ANSWER_UNCLEAR',
  other: 'OTHER',
} as const;

export class FeedbackResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  messageId!: string;

  @ApiProperty({ enum: ['POSITIVE', 'NEGATIVE'] })
  rating!: 'POSITIVE' | 'NEGATIVE';

  @ApiProperty({ nullable: true })
  reason!: string | null;

  @ApiProperty({ nullable: true })
  comment!: string | null;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  static from(feedback: AnswerFeedback): FeedbackResponseDto {
    return Object.assign(new FeedbackResponseDto(), {
      id: feedback.id,
      messageId: feedback.messageId,
      rating: ratingByDb[feedback.rating],
      reason: feedback.reason ? reasonByDb[feedback.reason] : null,
      comment: feedback.comment,
      updatedAt: feedback.updatedAt,
    });
  }
}
