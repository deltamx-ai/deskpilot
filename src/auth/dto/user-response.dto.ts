import { ApiProperty } from '@nestjs/swagger';
import type { UserView } from '../../users/users.types.js';

export class UserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'user@example.com' })
  email!: string;

  @ApiProperty({ example: 'DeskPilot User' })
  displayName!: string;

  @ApiProperty({ enum: ['active', 'disabled'], example: 'active' })
  status!: 'active' | 'disabled';

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  static from(user: UserView): UserResponseDto {
    return Object.assign(new UserResponseDto(), user);
  }
}
