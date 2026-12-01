import { ApiProperty } from '@nestjs/swagger';
import type { AuthResult } from '../auth.types.js';
import { UserResponseDto } from './user-response.dto.js';

export class AuthResponseDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIs...' })
  accessToken!: string;

  @ApiProperty({ example: 'Bearer' })
  tokenType!: 'Bearer';

  @ApiProperty({
    example: 900,
    description: 'Access token lifetime in seconds',
  })
  expiresIn!: number;

  @ApiProperty({ type: UserResponseDto })
  user!: UserResponseDto;

  static from(result: AuthResult): AuthResponseDto {
    const response = new AuthResponseDto();
    response.accessToken = result.accessToken;
    response.tokenType = result.tokenType;
    response.expiresIn = result.expiresIn;
    response.user = UserResponseDto.from(result.user);
    return response;
  }
}
