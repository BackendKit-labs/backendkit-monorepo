// ---------------------------------------------------------------------------
// @backendkit-labs/saga — src/lock/redis-lock.ts
//
// Redis distributed LockProvider.
// Uses SET NX PX for acquire (atomic) and DEL for release.
// Duck-typed client: works with ioredis, node-redis (v4+) and Upstash-style clients;
// each spells SET's NX/PX options differently (see dialectOf).
//
// Key schema: saga:lock:{lockKey}
// ---------------------------------------------------------------------------

import { ok, fail } from '@backendkit-labs/result';
import type { LockProvider } from '../types/lock.types';
import type { SagaResult } from '../types/error.types';

// ---- Duck-typed Redis client ----

export interface RedisLockClient {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  set(...args: any[]): Promise<unknown>;
  get(key: string): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

type Dialect = 'ioredis' | 'node-redis' | 'object-lowercase';

/**
 * ioredis: positional tokens (`'NX', 'PX', ttl`), has `defineCommand`.
 * node-redis: `{ NX, PX }` object, has `sendCommand` — it ignores positional tokens and runs a
 * plain SET, which would make every acquire succeed. Anything else: `{ nx, px }` (@upstash/redis).
 */
function dialectOf(client: RedisLockClient): Dialect {
  const c = client as unknown as Record<string, unknown>;
  if (typeof c['defineCommand'] === 'function') return 'ioredis';
  if (typeof c['sendCommand'] === 'function') return 'node-redis';
  return 'object-lowercase';
}

// ---- Implementation ----

export class RedisLockAdapter implements LockProvider {
  private readonly prefix: string;
  private readonly dialect: Dialect;

  constructor(
    private readonly client: RedisLockClient,
    options: { keyPrefix?: string } = {},
  ) {
    this.prefix = options.keyPrefix ?? 'saga:lock';
    this.dialect = dialectOf(client);
  }

  async acquire(lockKey: string, ttlMs: number): Promise<SagaResult<boolean>> {
    try {
      const key = this.key(lockKey);
      const result = await this.setNxPx(key, ttlMs);
      return ok(result === 'OK');
    } catch {
      return fail({
        category: 'LOCK_ACQUISITION_FAILED',
        lockKey,
      });
    }
  }

  async release(lockKey: string): Promise<SagaResult<void>> {
    try {
      await this.client.del(this.key(lockKey));
      return ok(undefined);
    } catch (err) {
      return fail({
        category: 'PERSISTENCE_ERROR',
        cause: err instanceof Error ? err : new Error(String(err)),
      });
    }
  }

  async isLocked(lockKey: string): Promise<SagaResult<boolean>> {
    try {
      const value = await this.client.get(this.key(lockKey));
      return ok(value !== null);
    } catch (err) {
      return fail({
        category: 'PERSISTENCE_ERROR',
        cause: err instanceof Error ? err : new Error(String(err)),
      });
    }
  }

  /** SET key 1 NX PX ttl — resolves to 'OK' only when the lock was free. */
  private setNxPx(key: string, ttlMs: number): Promise<unknown> {
    switch (this.dialect) {
      case 'ioredis':    return this.client.set(key, '1', 'NX', 'PX', ttlMs);
      case 'node-redis': return this.client.set(key, '1', { NX: true, PX: ttlMs });
      default:           return this.client.set(key, '1', { nx: true, px: ttlMs });
    }
  }

  private key(lockKey: string): string {
    return `${this.prefix}:${lockKey}`;
  }
}
