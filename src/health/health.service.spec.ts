import type { ConfigService } from '@nestjs/config';
import type { RedisService } from '../infrastructure/redis/redis.service.js';
import { HealthDatabaseProbe } from './health-database.probe.js';
import { HealthService } from './health.service.js';

function createService(
  databasePing: () => Promise<void>,
  redisPing: () => Promise<void>,
  timeoutMs = 3_000,
): HealthService {
  const database = {
    ping: vi.fn(databasePing),
  } as unknown as HealthDatabaseProbe;
  const redis = { ping: vi.fn(redisPing) } as unknown as RedisService;
  const config = {
    get: vi.fn((key: string) =>
      key === 'HEALTH_CHECK_TIMEOUT_MS' ? timeoutMs : undefined,
    ),
  } as unknown as ConfigService;

  return new HealthService(database, redis, config);
}

describe('HealthService', () => {
  it('reports liveness without touching dependencies', () => {
    const service = createService(
      async () => undefined,
      async () => undefined,
    );

    expect(service.liveness()).toMatchObject({ status: 'ok' });
  });

  it('reports readiness up when both dependencies respond', async () => {
    const service = createService(
      async () => undefined,
      async () => undefined,
    );

    const report = await service.readiness();

    expect(report.status).toBe('ok');
    expect(report.checks.database.status).toBe('up');
    expect(report.checks.redis.status).toBe('up');
  });

  it('reports readiness down when PostgreSQL fails', async () => {
    const service = createService(
      async () => {
        throw new Error('database unavailable');
      },
      async () => undefined,
    );

    const report = await service.readiness();

    expect(report.status).toBe('error');
    expect(report.checks.database.status).toBe('down');
    expect(report.checks.redis.status).toBe('up');
  });

  it('reports readiness down when Redis fails', async () => {
    const service = createService(
      async () => undefined,
      async () => {
        throw new Error('redis unavailable');
      },
    );

    const report = await service.readiness();

    expect(report.status).toBe('error');
    expect(report.checks.database.status).toBe('up');
    expect(report.checks.redis.status).toBe('down');
  });

  it('bounds a hung probe by the configured readiness budget', async () => {
    const service = createService(
      () => new Promise<void>(() => undefined),
      async () => undefined,
      20,
    );
    const startedAt = Date.now();

    const report = await service.readiness();

    expect(report.status).toBe('error');
    expect(report.checks.database.status).toBe('down');
    expect(Date.now() - startedAt).toBeLessThan(500);
  });
});
