import { ApiProperty } from '@nestjs/swagger';
import type {
  Conversation,
  Message,
  MessageSource,
} from '../../database/schema/conversations.schema.js';
import type { LlmGenerateResult } from '../../infrastructure/ai/llm.types.js';

const roleByDb = { user: 'USER', assistant: 'ASSISTANT' } as const;
const statusByDb = {
  answered: 'ANSWERED',
  insufficient_evidence: 'INSUFFICIENT_EVIDENCE',
  needs_human_review: 'NEEDS_HUMAN_REVIEW',
  failed: 'FAILED',
} as const;

export class ConversationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  workspaceId!: string;

  @ApiProperty({ format: 'uuid' })
  knowledgeBaseId!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  static from(conversation: Conversation): ConversationResponseDto {
    return Object.assign(new ConversationResponseDto(), {
      id: conversation.id,
      workspaceId: conversation.workspaceId,
      knowledgeBaseId: conversation.knowledgeBaseId,
      title: conversation.title,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
    });
  }
}

export class MessageResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['USER', 'ASSISTANT'] })
  role!: 'USER' | 'ASSISTANT';

  @ApiProperty()
  content!: string;

  @ApiProperty({
    enum: ['ANSWERED', 'INSUFFICIENT_EVIDENCE', 'NEEDS_HUMAN_REVIEW', 'FAILED'],
    nullable: true,
  })
  answerStatus!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  static from(message: Message): MessageResponseDto {
    return Object.assign(new MessageResponseDto(), {
      id: message.id,
      role: roleByDb[message.role],
      content: message.content,
      answerStatus: message.answerStatus
        ? statusByDb[message.answerStatus]
        : null,
      createdAt: message.createdAt,
    });
  }
}

export class SourceResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  sourceOrder!: number;

  @ApiProperty({ format: 'uuid' })
  documentId!: string;

  @ApiProperty({ format: 'uuid' })
  documentVersionId!: string;

  @ApiProperty()
  documentTitle!: string;

  @ApiProperty()
  filename!: string;

  @ApiProperty({ nullable: true })
  pageStart!: number | null;

  @ApiProperty({ nullable: true })
  pageEnd!: number | null;

  @ApiProperty({ type: [String] })
  headingPath!: string[];

  @ApiProperty()
  excerpt!: string;

  static from(source: MessageSource): SourceResponseDto {
    return Object.assign(new SourceResponseDto(), {
      id: source.id,
      sourceOrder: source.sourceOrder,
      documentId: source.documentId,
      documentVersionId: source.documentVersionId,
      documentTitle: source.documentTitle,
      filename: source.filename,
      pageStart: source.pageStart,
      pageEnd: source.pageEnd,
      headingPath: source.headingPath,
      excerpt: source.excerpt,
    });
  }
}

export class AskResponseDto {
  @ApiProperty({ type: MessageResponseDto })
  userMessage!: MessageResponseDto;

  @ApiProperty({ type: MessageResponseDto })
  assistantMessage!: MessageResponseDto;

  @ApiProperty({ type: [SourceResponseDto] })
  sources!: SourceResponseDto[];

  @ApiProperty({
    example: { model: 'local-grounded-v1', inputTokens: 10, outputTokens: 20 },
  })
  usage!: {
    model: string;
    inputTokens: number;
    outputTokens: number;
  };

  static from(
    userMessage: Message,
    assistantMessage: Message,
    sources: MessageSource[],
    usage: LlmGenerateResult['usage'],
  ): AskResponseDto {
    return Object.assign(new AskResponseDto(), {
      userMessage: MessageResponseDto.from(userMessage),
      assistantMessage: MessageResponseDto.from(assistantMessage),
      sources: sources.map((source) => SourceResponseDto.from(source)),
      usage: {
        model: assistantMessage.providerModel ?? 'unknown',
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
      },
    });
  }
}
