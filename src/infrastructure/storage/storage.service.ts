import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

@Injectable()
export class StorageService {
  private readonly root: string;

  constructor(configService: ConfigService) {
    this.root = resolve(
      configService.get<string>('STORAGE_ROOT') ?? 'var/storage',
    );
  }

  async save(key: string, data: Buffer): Promise<void> {
    const path = this.resolveKey(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data, { mode: 0o600 });
  }

  async read(key: string): Promise<Buffer> {
    return readFile(this.resolveKey(key));
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolveKey(key), { force: true });
  }

  private resolveKey(key: string): string {
    if (!key || key.startsWith('/') || key.includes('..')) {
      throw new Error('Invalid storage key');
    }

    const path = resolve(this.root, key);
    const prefix = this.root.endsWith(sep) ? this.root : `${this.root}${sep}`;

    if (!path.startsWith(prefix)) {
      throw new Error('Invalid storage key');
    }

    return path;
  }
}
