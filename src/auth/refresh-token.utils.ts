import { createHmac, randomBytes } from 'node:crypto';
import type { CookieOptions, Request } from 'express';
import type { ConfigService } from '@nestjs/config';

export function createRefreshToken(): string {
  return randomBytes(48).toString('base64url');
}

export function hashRefreshToken(token: string, pepper: string): string {
  return createHmac('sha256', pepper).update(token).digest('hex');
}

export function readCookie(
  request: Request,
  cookieName: string,
): string | undefined {
  const header = request.headers.cookie;

  if (!header) {
    return undefined;
  }

  for (const part of header.split(';')) {
    const separator = part.indexOf('=');

    if (separator === -1) {
      continue;
    }

    const name = part.slice(0, separator).trim();

    if (name === cookieName) {
      return decodeURIComponent(part.slice(separator + 1).trim());
    }
  }

  return undefined;
}

export function getRefreshCookieOptions(
  configService: ConfigService,
): CookieOptions {
  const ttlSeconds =
    configService.get<number>('REFRESH_SESSION_TTL_SECONDS') ?? 2_592_000;
  const sameSite =
    configService.get<'lax' | 'strict' | 'none'>('REFRESH_COOKIE_SAME_SITE') ??
    'lax';
  const secure =
    configService.get<boolean | undefined>('REFRESH_COOKIE_SECURE') ??
    configService.get<string>('NODE_ENV') === 'production';

  return {
    httpOnly: true,
    secure,
    sameSite,
    path: '/api/v1/auth',
    maxAge: ttlSeconds * 1000,
    domain: configService.get<string>('REFRESH_COOKIE_DOMAIN'),
  };
}
