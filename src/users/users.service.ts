import { Injectable } from '@nestjs/common';
import type { User } from '../database/schema/users.schema.js';
import { UsersRepository } from './users.repository.js';
import type { CreateUserInput, UserView } from './users.types.js';

@Injectable()
export class UsersService {
  constructor(private readonly repository: UsersRepository) {}

  create(input: CreateUserInput): Promise<UserView> {
    return this.repository.create(input);
  }

  findById(id: string): Promise<UserView | null> {
    return this.repository.findById(id);
  }

  findByEmail(email: string): Promise<UserView | null> {
    return this.repository.findByEmail(email);
  }

  findCredentialsByEmail(email: string): Promise<User | null> {
    return this.repository.findCredentialsByEmail(email);
  }
}
