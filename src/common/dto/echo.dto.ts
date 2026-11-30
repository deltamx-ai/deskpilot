import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class EchoDto {
  @ApiProperty({
    description: 'Message to echo back',
    example: 'hello DeskPilot',
    maxLength: 200,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  message!: string;

  @ApiPropertyOptional({
    description: 'Optional label for the echoed message',
    example: 'smoke-test',
    maxLength: 50,
  })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  tag?: string;
}
