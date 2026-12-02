import { ApiProperty } from '@nestjs/swagger';
import type { KnowledgeBase } from '../../database/schema/knowledge-bases.schema.js';

const statusByDb = {
  active: 'ACTIVE',
  archived: 'ARCHIVED',
} as const;

export class KnowledgeBaseResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  workspaceId!: string;

  @ApiProperty({ example: 'Product Support' })
  name!: string;

  @ApiProperty({ example: 'Manuals and support policies', nullable: true })
  description!: string | null;

  @ApiProperty({ enum: ['ACTIVE', 'ARCHIVED'] })
  status!: 'ACTIVE' | 'ARCHIVED';

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  static from(knowledgeBase: KnowledgeBase): KnowledgeBaseResponseDto {
    return Object.assign(new KnowledgeBaseResponseDto(), {
      id: knowledgeBase.id,
      workspaceId: knowledgeBase.workspaceId,
      name: knowledgeBase.name,
      description: knowledgeBase.description,
      status: statusByDb[knowledgeBase.status],
      createdAt: knowledgeBase.createdAt,
      updatedAt: knowledgeBase.updatedAt,
    });
  }
}
