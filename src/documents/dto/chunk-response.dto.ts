import { ApiProperty } from '@nestjs/swagger';
import type { DocumentChunk } from '../../database/schema/chunks.schema.js';

export class ChunkResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  chunkIndex!: number;

  @ApiProperty()
  content!: string;

  @ApiProperty()
  tokenCount!: number;

  @ApiProperty({ nullable: true })
  pageStart!: number | null;

  @ApiProperty({ nullable: true })
  pageEnd!: number | null;

  @ApiProperty({ type: [String] })
  headingPath!: string[];

  static from(chunk: DocumentChunk): ChunkResponseDto {
    return Object.assign(new ChunkResponseDto(), {
      id: chunk.id,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      tokenCount: chunk.tokenCount,
      pageStart: chunk.pageStart,
      pageEnd: chunk.pageEnd,
      headingPath: chunk.headingPath,
    });
  }
}
