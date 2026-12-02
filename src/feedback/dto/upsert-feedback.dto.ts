import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

const reasons = [
  'ANSWER_INCORRECT',
  'SOURCE_IRRELEVANT',
  'SOURCE_OUTDATED',
  'MISSING_INFORMATION',
  'ANSWER_UNCLEAR',
  'OTHER',
] as const;

export class UpsertFeedbackDto {
  @ApiProperty({ enum: ['POSITIVE', 'NEGATIVE'] })
  @IsIn(['POSITIVE', 'NEGATIVE'])
  rating!: 'POSITIVE' | 'NEGATIVE';

  @ApiPropertyOptional({ enum: reasons })
  @IsOptional()
  @IsIn(reasons)
  reason?: (typeof reasons)[number];

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;
}
