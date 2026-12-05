import { Injectable } from '@nestjs/common';
import type { IdempotencyRecord } from '../idempotency.types.js';
import type { IdempotencyStore } from './idempotency-store.interface.js';

/**
 * Minimal client shape, so callers don't need a specific Redis package.
 * Satisfied by `ioredis` (Redis / Cluster), `redis` (node-redis v4+) and
 * clients with an Upstash-style `set(key, value, { nx, ex })`.
 */
export interface RedisClient {
  get(key: string): Promise<unknown>;
  del(key: string): Promise<unknown>;
  // Each client spells SET's options differently; see `dialectOf`.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  set(...args: any[]): Promise<unknown>;
}

type Dialect = 'ioredis' | 'node-redis' | 'object-lowercase';

/**
 * ioredis takes SET options as positional tokens (`'EX', ttl, 'NX'`) and has `defineCommand`;
 * node-redis takes an `{ NX, EX }` object and has `sendCommand`; anything else gets `{ nx, ex }`
 * (e.g. @upstash/redis). Getting this wrong is silent: node-redis ignores unknown option keys and
 * runs a plain SET, which disables idempotency.
 */
function dialectOf(client: RedisClient): Dialect {
  const c = client as unknown as Record<string, unknown>;
  if (typeof c['defineCommand'] === 'function') return 'ioredis';
  if (typeof c['sendCommand'] === 'function') return 'node-redis';
  return 'object-lowercase';
}

@Injectable()
export class RedisIdempotencyStore implements IdempotencyStore {
  private readonly dialect: Dialect;

  constructor(private readonly redis: RedisClient) {
    this.dialect = dialectOf(redis);
  }

  async setIfAbsent(record: IdempotencyRecord, ttlSeconds: number): Promise<IdempotencyRecord | null> {
    const value = JSON.stringify(record);
    // SET key value NX EX ttl — atomic, no GET+SET race
    const result = await this.setNx(record.key, value, ttlSeconds);
    if (result !== null && result !== undefined) {
      // SET succeeded (key was absent) → first time we see this key
      return null;
    }
    // key already existed — return whatever is stored
    return this.get(record.key);
  }

  async get(key: string): Promise<IdempotencyRecord | null> {
    return parse(await this.redis.get(key));
  }

  async complete(key: string, statusCode: number, body: unknown, ttlSeconds: number): Promise<void> {
    const current = await this.get(key);
    if (!current) return;
    const record: IdempotencyRecord = {
      ...current,
      status:      'completed',
      statusCode,
      body,
      completedAt: Date.now(),
    };
    await this.setEx(key, JSON.stringify(record), ttlSeconds);
  }

  async delete(key: string): Promise<void> {
    await this.redis.del(key);
  }

  /** SET key value NX EX ttl. Resolves to null when the key already existed. */
  private setNx(key: string, value: string, ttlSeconds: number): Promise<unknown> {
    switch (this.dialect) {
      case 'ioredis':    return this.redis.set(key, value, 'EX', ttlSeconds, 'NX');
      case 'node-redis': return this.redis.set(key, value, { NX: true, EX: ttlSeconds });
      default:           return this.redis.set(key, value, { nx: true, ex: ttlSeconds });
    }
  }

  /** SET key value EX ttl (overwrite). */
  private setEx(key: string, value: string, ttlSeconds: number): Promise<unknown> {
    switch (this.dialect) {
      case 'ioredis':    return this.redis.set(key, value, 'EX', ttlSeconds);
      case 'node-redis': return this.redis.set(key, value, { EX: ttlSeconds });
      default:           return this.redis.set(key, value, { ex: ttlSeconds });
    }
  }
}

/** Raw clients return the JSON string; some (e.g. @upstash/redis) already deserialize it. */
function parse(raw: unknown): IdempotencyRecord | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') return JSON.parse(raw) as IdempotencyRecord;
  return raw as IdempotencyRecord;
}
