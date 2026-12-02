import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID, Length } from 'class-validator';

export class CreateConversationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  knowledgeBaseId!: string;

  @ApiProperty({ example: 'Refund policy questions' })
  @IsString()
  @Length(1, 255)
  title!: string;
}
