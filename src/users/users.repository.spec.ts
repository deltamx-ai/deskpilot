import type { User } from '../database/schema/users.schema.js';
import type { Database } from '../database/database.types.js';
import { EmailAlreadyInUseError } from './users.errors.js';
import { UsersRepository } from './users.repository.js';
import type { UserView } from './users.types.js';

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

describe('UsersRepository', () => {
  it('creates a user and returns the safe user view', async () => {
    const returning = vi.fn().mockResolvedValue([userView]);
    const values = vi.fn().mockReturnValue({ returning });
    const insert = vi.fn().mockReturnValue({ values });
    const repository = new UsersRepository({
      insert,
    } as unknown as Database);

    const input = {
      email: userView.email,
      passwordHash: 'argon2id-hash',
      displayName: userView.displayName,
    };

    await expect(repository.create(input)).resolves.toEqual(userView);
    expect(insert).toHaveBeenCalledTimes(1);
    expect(values).toHaveBeenCalledWith(input);
  });

  it('maps a PostgreSQL unique violation to EmailAlreadyInUseError', async () => {
    const returning = vi.fn().mockRejectedValue({ code: '23505' });
    const values = vi.fn().mockReturnValue({ returning });
    const insert = vi.fn().mockReturnValue({ values });
    const repository = new UsersRepository({
      insert,
    } as unknown as Database);

    await expect(
      repository.create({
        email: userView.email,
        passwordHash: 'argon2id-hash',
        displayName: userView.displayName,
      }),
    ).rejects.toBeInstanceOf(EmailAlreadyInUseError);
  });

  it('maps a wrapped unique violation from a cause', async () => {
    const returning = vi.fn().mockRejectedValue({ cause: { code: '23505' } });
    const values = vi.fn().mockReturnValue({ returning });
    const insert = vi.fn().mockReturnValue({ values });
    const repository = new UsersRepository({
      insert,
    } as unknown as Database);

    await expect(
      repository.create({
        email: userView.email,
        passwordHash: 'argon2id-hash',
        displayName: userView.displayName,
      }),
    ).rejects.toBeInstanceOf(EmailAlreadyInUseError);
  });

  it('finds a safe user by id', async () => {
    const limit = vi.fn().mockResolvedValue([userView]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    const repository = new UsersRepository({
      select,
    } as unknown as Database);

    await expect(repository.findById('user-id')).resolves.toEqual(userView);
  });

  it('finds a safe user by email', async () => {
    const limit = vi.fn().mockResolvedValue([userView]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    const repository = new UsersRepository({
      select,
    } as unknown as Database);

    await expect(repository.findByEmail('user@example.com')).resolves.toEqual(
      userView,
    );
  });

  it('returns null when the user does not exist', async () => {
    const limit = vi.fn().mockResolvedValue([]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    const repository = new UsersRepository({
      select,
    } as unknown as Database);

    await expect(repository.findById('missing')).resolves.toBeNull();
  });

  it('returns credentials only through the credential lookup', async () => {
    const limit = vi.fn().mockResolvedValue([storedUser]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    const repository = new UsersRepository({
      select,
    } as unknown as Database);

    await expect(
      repository.findCredentialsByEmail(storedUser.email),
    ).resolves.toEqual(storedUser);
  });
});
