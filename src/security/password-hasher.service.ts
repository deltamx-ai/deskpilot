import { Injectable } from '@nestjs/common';
import { argon2id, hash, verify } from 'argon2';

/**
 * Argon2id password hashing. Parameters follow the OWASP minimum baseline
 * (19 MiB memory, 2 iterations, 1 lane) and should be re-benchmarked before
 * changing deployment hardware or raising the security target.
 */
@Injectable()
export class PasswordHasherService {
  async hash(password: string): Promise<string> {
    return hash(password, {
      type: argon2id,
      memoryCost: 19_456,
      timeCost: 2,
      parallelism: 1,
    });
  }

  async verify(passwordHash: string, password: string): Promise<boolean> {
    try {
      return await verify(passwordHash, password);
    } catch {
      // Malformed or unsupported hashes must fail closed.
      return false;
    }
  }
}
