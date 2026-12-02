import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Redis from 'ioredis';
import { createClient } from 'redis';
import { RedisLockAdapter } from '../../src/lock/redis-lock';

// Against a real Redis with the clients the docs name. REDIS_URL=redis://localhost:6379 npm run test:integration
const REDIS_URL = process.env.REDIS_URL;
if (!REDIS_URL) throw new Error('REDIS_URL is required for the Redis tests (e.g. redis://localhost:6379)');

type Conn = { client: Redis | ReturnType<typeof createClient>; pttl: (k: string) => Promise<number>; close: () => Promise<void> };
const clients: Array<{ name: string; make: () => Promise<Conn> }> = [
  { name: 'ioredis', make: async () => { const c = new Redis(REDIS_URL); return { client: c, pttl: (k) => c.pttl(k), close: async () => { c.disconnect(); } }; } },
  { name: 'node-redis', make: async () => { const c = createClient({ url: REDIS_URL }); await c.connect(); return { client: c, pttl: (k) => c.pTTL(k), close: async () => { await c.quit(); } }; } },
];

describe.each(clients)('RedisLockAdapter with $name (real Redis)', ({ make }) => {
  let conn: Conn;
  beforeAll(async () => { conn = await make(); });
  afterAll(async () => { await conn?.close(); });

  it('grants the lock once, refuses a second holder, and sets the TTL', async () => {
    const lock = new RedisLockAdapter(conn.client);
    const key = `it-${Date.now()}-${Math.random()}`;

    expect(await lock.acquire(key, 5_000)).toEqual({ ok: true, value: true });
    expect(await lock.acquire(key, 5_000)).toEqual({ ok: true, value: false });
    const pttl = await conn.pttl(`saga:lock:${key}`);
    expect(pttl).toBeGreaterThan(0);
    expect(pttl).toBeLessThanOrEqual(5_000);

    expect(await lock.isLocked(key)).toEqual({ ok: true, value: true });
    await lock.release(key);
    expect(await lock.acquire(key, 5_000)).toEqual({ ok: true, value: true });
    await lock.release(key);
  });

  it('lets exactly one of several concurrent acquirers win', async () => {
    const lock = new RedisLockAdapter(conn.client);
    const key = `it-conc-${Date.now()}-${Math.random()}`;
    const results = await Promise.all(Array.from({ length: 10 }, () => lock.acquire(key, 5_000)));
    expect(results.filter((r) => r.ok && r.value === true)).toHaveLength(1);
    await lock.release(key);
  });
});
