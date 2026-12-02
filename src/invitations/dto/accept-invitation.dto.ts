import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class AcceptInvitationDto {
  @ApiProperty({ description: 'One-time invitation token' })
  @IsString()
  @MinLength(20)
  token!: string;
}
