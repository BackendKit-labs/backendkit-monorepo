import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Redis from 'ioredis';
import { RateLimiterFactory } from '../../src/factory';
import type { RateLimiterConfig } from '../../src/interfaces/config.interface';

// RateLimiter against a real Redis: REDIS_URL=redis://localhost:6379 npm run test:integration
const REDIS_URL = process.env.REDIS_URL;
if (!REDIS_URL) throw new Error('REDIS_URL is required for the Redis tests (e.g. redis://localhost:6379)');

// A fixed clock in the middle of a 60 s window: no window boundary can split the sequence.
const NOW = 1_800_000_030_000;
const clock = { now: () => NOW };

const algorithms: Array<{ name: string; config: Record<string, unknown> }> = [
  { name: 'fixed-window',           config: { algorithm: 'fixed-window', windowMs: 60_000, maxRequests: 10 } },
  { name: 'sliding-window-log',     config: { algorithm: 'sliding-window-log', windowMs: 60_000, maxRequests: 10 } },
  { name: 'sliding-window-counter', config: { algorithm: 'sliding-window-counter', windowMs: 60_000, maxRequests: 10 } },
  { name: 'token-bucket',           config: { algorithm: 'token-bucket', bucketSize: 10, tokensPerSecond: 0.000001 } },
];

let redis: Redis;
beforeAll(() => { redis = new Redis(REDIS_URL); });
afterAll(() => { redis?.disconnect(); });

async function run(config: RateLimiterConfig, weights: number[]): Promise<Array<{ allowed: boolean; remaining: number }>> {
  const limiter = RateLimiterFactory.create(config, clock);
  const out: Array<{ allowed: boolean; remaining: number }> = [];
  for (const w of weights) {
    const r = await limiter.consume('client-1', w);
    if (!r.ok) throw r.error;
    out.push({ allowed: r.value.allowed, remaining: r.value.remaining });
  }
  return out;
}

describe.each(algorithms)('$name: memory and Redis enforce the same limit with weights', ({ config }) => {
  it('limit 10, weights 4,5,5,1 → allow, allow, deny, allow (a denied request consumes nothing)', async () => {
    const prefix = `it-rl-${Date.now()}-${Math.random().toString(36).slice(2)}:`;
    const memory = await run({ ...config, store: 'memory', keyPrefix: prefix } as RateLimiterConfig, [4, 5, 5, 1]);
    const onRedis = await run({ ...config, store: 'redis', redisOptions: { client: redis }, keyPrefix: prefix } as RateLimiterConfig, [4, 5, 5, 1]);

    expect(onRedis.map((r) => r.allowed)).toEqual([true, true, false, true]);
    expect(onRedis.map((r) => r.remaining)).toEqual([6, 1, 0, 0]);
    expect(memory).toEqual(onRedis);
  });
});

describe('resetAll() on Redis', () => {
  it('removes only this limiter\'s keys, not the rest of the database', async () => {
    const tag = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const mine = RateLimiterFactory.create({ algorithm: 'fixed-window', windowMs: 60_000, maxRequests: 2, store: 'redis', redisOptions: { client: redis }, keyPrefix: `rl-a-${tag}:` } as RateLimiterConfig, clock);
    const other = RateLimiterFactory.create({ algorithm: 'fixed-window', windowMs: 60_000, maxRequests: 2, store: 'redis', redisOptions: { client: redis }, keyPrefix: `rl-b-${tag}:` } as RateLimiterConfig, clock);
    await redis.set(`app:session:${tag}`, 'precious');

    for (const l of [mine, other]) { await l.consume('u1', 2); await l.consume('u2', 2); }
    expect((await mine.consume('u1')).ok && (await mine.consume('u1'))).toMatchObject({ value: { allowed: false } });

    await mine.resetAll();

    expect(await redis.get(`app:session:${tag}`)).toBe('precious');
    expect(await redis.keys(`rl-a-${tag}:*`)).toEqual([]);
    expect((await redis.keys(`rl-b-${tag}:*`)).length).toBe(2);
    const afterReset = await mine.consume('u1');
    expect(afterReset.ok && afterReset.value.allowed).toBe(true);
    const otherStill = await other.consume('u1');
    expect(otherStill.ok && otherStill.value.allowed).toBe(false);
  });
});
