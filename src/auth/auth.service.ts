import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PasswordHasherService } from '../security/password-hasher.service.js';
import { normalizeEmail } from '../users/email.utils.js';
import { EmailAlreadyInUseError } from '../users/users.errors.js';
import { UsersService } from '../users/users.service.js';
import { toUserView, type UserView } from '../users/users.types.js';
import type { AuthResult } from './auth.types.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RegisterDto } from './dto/register.dto.js';

@Injectable()
export class AuthService {
  private readonly issuer: string;
  private readonly audience: string;
  private readonly accessTokenTtlSeconds: number;

  constructor(
    private readonly usersService: UsersService,
    private readonly passwordHasher: PasswordHasherService,
    private readonly jwtService: JwtService,
    configService: ConfigService,
  ) {
    this.issuer = configService.getOrThrow<string>('JWT_ISSUER');
    this.audience = configService.getOrThrow<string>('JWT_AUDIENCE');
    this.accessTokenTtlSeconds =
      configService.get<number>('JWT_ACCESS_TTL_SECONDS') ?? 900;
  }

  async register(dto: RegisterDto): Promise<UserView> {
    const email = normalizeEmail(dto.email);
    const passwordHash = await this.passwordHasher.hash(dto.password);

    try {
      return await this.usersService.create({
        email,
        passwordHash,
        displayName: dto.displayName.trim(),
      });
    } catch (error) {
      if (error instanceof EmailAlreadyInUseError) {
        throw new ConflictException('Email is already registered');
      }

      throw error;
    }
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const credentials = await this.usersService.findCredentialsByEmail(
      normalizeEmail(dto.email),
    );

    if (!credentials) {
      throw this.invalidCredentials();
    }

    const passwordMatches = await this.passwordHasher.verify(
      credentials.passwordHash,
      dto.password,
    );

    if (!passwordMatches || credentials.status !== 'active') {
      throw this.invalidCredentials();
    }

    const tokens = await this.issueAccessToken({
      id: credentials.id,
      email: credentials.email,
      displayName: credentials.displayName,
      status: credentials.status,
      createdAt: credentials.createdAt,
      updatedAt: credentials.updatedAt,
    });

    return {
      ...tokens,
      tokenType: 'Bearer',
      user: toUserView(credentials),
    };
  }

  async issueAccessToken(
    user: UserView,
  ): Promise<{ accessToken: string; expiresIn: number }> {
    const accessToken = await this.jwtService.signAsync(
      { sub: user.id, jti: randomUUID() },
      {
        issuer: this.issuer,
        audience: this.audience,
        expiresIn: this.accessTokenTtlSeconds,
      },
    );

    return {
      accessToken,
      expiresIn: this.accessTokenTtlSeconds,
    };
  }

  private invalidCredentials(): UnauthorizedException {
    return new UnauthorizedException('Invalid email or password');
  }
}
