import { describe, it, expect } from 'vitest';
import Redis, { Cluster } from 'ioredis';
import { createClient } from 'redis';
import { IdempotencyModule, RedisIdempotencyStore, type RedisClient } from '../../src/index.js';

// Compile-time: the clients the README names are accepted without casts
// (enforced by `npm run typecheck`, which includes tests/ via tsconfig.test.json).
function accepts(client: RedisClient): RedisClient { return client; }
const forIoredis    = (c: Redis)                             => new RedisIdempotencyStore(c);
const forCluster    = (c: Cluster)                           => new RedisIdempotencyStore(c);
const forNodeRedis  = (c: ReturnType<typeof createClient>)   => new RedisIdempotencyStore(c);
const forUpstashish = (c: { get(k: string): Promise<unknown>; del(k: string): Promise<number>; set(k: string, v: string, o: { nx?: boolean; ex: number }): Promise<'OK' | null> }) =>
  new RedisIdempotencyStore(accepts(c));

// The README's forRootAsync example: a factory with a typed parameter must be accepted.
const readmeAsync = () =>
  IdempotencyModule.forRootAsync({
    inject:     ['REDIS_CLIENT'],
    useFactory: (redis: Redis) => ({ ttlSeconds: 86_400, store: new RedisIdempotencyStore(redis) }),
  });

describe('RedisClient accepts real clients (types)', () => {
  it('compiles', () => {
    expect([forIoredis, forCluster, forNodeRedis, forUpstashish, readmeAsync].every((f) => typeof f === 'function')).toBe(true);
  });
});
