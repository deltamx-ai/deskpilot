import { ConflictException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { User } from '../database/schema/users.schema.js';
import type { PasswordHasherService } from '../security/password-hasher.service.js';
import type { UsersService } from '../users/users.service.js';
import { EmailAlreadyInUseError } from '../users/users.errors.js';
import type { UserView } from '../users/users.types.js';
import { AuthService } from './auth.service.js';

const userView: UserView = {
  id: 'user-id',
  email: 'user@example.com',
  displayName: 'DeskPilot User',
  status: 'active',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

const storedUser: User = {
  ...userView,
  passwordHash: 'argon2id-hash',
};

function createService(overrides?: {
  create?: () => Promise<UserView>;
  findCredentialsByEmail?: () => Promise<User | null>;
  hash?: () => Promise<string>;
  verify?: () => Promise<boolean>;
  signAsync?: () => Promise<string>;
}): {
  service: AuthService;
  createMock: ReturnType<typeof vi.fn>;
  hashMock: ReturnType<typeof vi.fn>;
  signAsyncMock: ReturnType<typeof vi.fn>;
} {
  const createMock = vi.fn(overrides?.create ?? (async () => userView));
  const users = {
    create: createMock,
    findCredentialsByEmail: vi.fn(
      overrides?.findCredentialsByEmail ?? (async () => storedUser),
    ),
  } as unknown as UsersService;
  const hashMock = vi.fn(overrides?.hash ?? (async () => 'argon2id-hash'));
  const hasher = {
    hash: hashMock,
    verify: vi.fn(overrides?.verify ?? (async () => true)),
  } as unknown as PasswordHasherService;
  const signAsyncMock = vi.fn(
    overrides?.signAsync ?? (async () => 'access-token'),
  );
  const jwt = {
    signAsync: signAsyncMock,
  } as unknown as JwtService;
  const config = {
    getOrThrow: vi.fn((key: string) => {
      if (key === 'JWT_ISSUER') return 'deskpilot';
      if (key === 'JWT_AUDIENCE') return 'deskpilot-api';
      return undefined;
    }),
    get: vi.fn((key: string) =>
      key === 'JWT_ACCESS_TTL_SECONDS' ? 900 : undefined,
    ),
  } as unknown as ConfigService;

  return {
    service: new AuthService(users, hasher, jwt, config),
    createMock,
    hashMock,
    signAsyncMock,
  };
}

describe('AuthService', () => {
  it('normalizes email and display name on registration', async () => {
    const { service, createMock, hashMock } = createService();

    await expect(
      service.register({
        email: '  User@Example.com ',
        password: 'correct horse battery staple',
        displayName: '  DeskPilot User  ',
      }),
    ).resolves.toEqual(userView);

    expect(hashMock).toHaveBeenCalledWith('correct horse battery staple');
    expect(createMock).toHaveBeenCalledWith({
      email: 'user@example.com',
      passwordHash: 'argon2id-hash',
      displayName: 'DeskPilot User',
    });
  });

  it('maps a duplicate email to a 409 conflict', async () => {
    const { service } = createService({
      create: async () => {
        throw new EmailAlreadyInUseError();
      },
    });

    await expect(
      service.register({
        email: 'user@example.com',
        password: 'correct horse battery staple',
        displayName: 'DeskPilot User',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('issues a token and returns a safe user view on login', async () => {
    const { service, signAsyncMock } = createService();

    const result = await service.login({
      email: ' User@Example.com ',
      password: 'correct horse battery staple',
    });

    expect(result).toEqual({
      accessToken: 'access-token',
      tokenType: 'Bearer',
      expiresIn: 900,
      user: userView,
    });
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(signAsyncMock).toHaveBeenCalledWith(
      { sub: 'user-id', jti: expect.any(String) },
      expect.objectContaining({
        issuer: 'deskpilot',
        audience: 'deskpilot-api',
        expiresIn: 900,
      }),
    );
  });

  it('returns the same 401 for an unknown account and a wrong password', async () => {
    const unknown = createService({
      findCredentialsByEmail: async () => null,
    });
    const wrongPassword = createService({
      verify: async () => false,
    });

    await expect(
      unknown.service.login({
        email: 'missing@example.com',
        password: 'correct horse battery staple',
      }),
    ).rejects.toMatchObject({ message: 'Invalid email or password' });
    await expect(
      wrongPassword.service.login({
        email: 'user@example.com',
        password: 'wrong password',
      }),
    ).rejects.toMatchObject({ message: 'Invalid email or password' });
  });

  it('rejects disabled users with the generic 401', async () => {
    const { service } = createService({
      findCredentialsByEmail: async () => ({
        ...storedUser,
        status: 'disabled',
      }),
    });

    await expect(
      service.login({
        email: 'user@example.com',
        password: 'correct horse battery staple',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
