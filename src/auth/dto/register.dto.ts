import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

const normalizeEmailInput = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

const trimStringInput = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class RegisterDto {
  @ApiProperty({
    example: 'user@example.com',
    description: 'Normalized email address; stored as lowercase',
    maxLength: 320,
  })
  @Transform(normalizeEmailInput)
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @ApiProperty({
    example: 'correct horse battery staple',
    minLength: 12,
    maxLength: 128,
    description: 'Plain password; never stored or logged',
  })
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;

  @ApiProperty({
    example: 'DeskPilot User',
    maxLength: 120,
    description: 'Display name',
  })
  @Transform(trimStringInput)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  displayName!: string;
}
