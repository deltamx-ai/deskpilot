import type { DatabaseService } from '../database/database.service.js';
import type { RedisService } from '../infrastructure/redis/redis.service.js';
import { HealthService } from './health.service.js';

function createService(
  databasePing: () => Promise<void>,
  redisPing: () => Promise<void>,
): HealthService {
  const database = { ping: vi.fn(databasePing) } as unknown as DatabaseService;
  const redis = { ping: vi.fn(redisPing) } as unknown as RedisService;

  return new HealthService(database, redis);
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
});
