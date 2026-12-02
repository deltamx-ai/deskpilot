import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class CreateMessageDto {
  @ApiProperty({ example: 'Can Enterprise customers request a refund?' })
  @IsString()
  @Length(1, 8_000)
  content!: string;
}
