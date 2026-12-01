import { PasswordHasherService } from './password-hasher.service.js';

describe('PasswordHasherService', () => {
  const hasher = new PasswordHasherService();
  const password = 'correct horse battery staple';

  it('creates an Argon2id hash that never contains the plain password', async () => {
    const passwordHash = await hasher.hash(password);

    expect(passwordHash).toMatch(/^\$argon2id\$/);
    expect(passwordHash).not.toContain(password);
    expect(await hasher.verify(passwordHash, password)).toBe(true);
  });

  it('generates a different salt for every hash', async () => {
    const [first, second] = await Promise.all([
      hasher.hash(password),
      hasher.hash(password),
    ]);

    expect(first).not.toBe(second);
  });

  it('rejects a wrong password and malformed hashes', async () => {
    const passwordHash = await hasher.hash(password);

    expect(await hasher.verify(passwordHash, 'wrong password')).toBe(false);
    expect(await hasher.verify('not-an-argon2-hash', password)).toBe(false);
  });
});
