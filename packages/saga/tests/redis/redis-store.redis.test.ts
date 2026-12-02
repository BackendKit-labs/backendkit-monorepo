import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Redis from 'ioredis';
import { createClient } from 'redis';
import { RedisAdapter } from '../../src/persistence/redis-store';
import { SagaStatus, type SagaId, type SagaState } from '../../src/types/saga.types';

// RedisAdapter (SagaStore) against a real Redis with the clients the README names.
const REDIS_URL = process.env.REDIS_URL;
if (!REDIS_URL) throw new Error('REDIS_URL is required for the Redis tests (e.g. redis://localhost:6379)');

type Conn = { client: Redis | ReturnType<typeof createClient>; ttl: (k: string) => Promise<number>; close: () => Promise<void> };
const clients: Array<{ name: string; make: () => Promise<Conn> }> = [
  { name: 'ioredis', make: async () => { const c = new Redis(REDIS_URL); return { client: c, ttl: (k) => c.ttl(k), close: async () => { c.disconnect(); } }; } },
  { name: 'node-redis', make: async () => { const c = createClient({ url: REDIS_URL }); await c.connect(); return { client: c, ttl: (k) => c.ttl(k), close: async () => { await c.quit(); } }; } },
];

function state(id: string, over: Partial<SagaState> = {}): SagaState {
  return {
    id: id as SagaId, sagaType: 'order', status: SagaStatus.RUNNING, correlationId: `c-${id}`,
    steps: [], currentStepIndex: 0, createdAt: 1_000, updatedAt: 1_000, metadata: {}, version: 1, ...over,
  };
}

describe.each(clients)('RedisAdapter with $name (real Redis)', ({ make }) => {
  let conn: Conn;
  let store: RedisAdapter;
  let prefix: string;

  beforeAll(async () => {
    conn = await make();
    prefix = `it-saga-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    store = new RedisAdapter(conn.client, { keyPrefix: prefix, ttlSeconds: 300 });
  });
  afterAll(async () => { await conn?.close(); });

  it('saves, loads, updates with version check, and applies the TTL', async () => {
    expect(await store.save(state('s1', { createdAt: 1_000 }))).toEqual({ ok: true, value: undefined });
    expect(await store.load('s1' as SagaId)).toMatchObject({ ok: true, value: { id: 's1', status: 'RUNNING' } });

    const ttl = await conn.ttl(`${prefix}:state:s1`);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(300);

    expect(await store.save(state('s1', { version: 2, status: SagaStatus.COMPLETED }))).toEqual({ ok: true, value: undefined });
    const stale = await store.save(state('s1', { version: 2 }));
    expect(stale.ok).toBe(false);
  });

  it('lists by status, by type, by time window (newest first) and paginates', async () => {
    await store.save(state('s2', { createdAt: 2_000, sagaType: 'payment' }));
    await store.save(state('s3', { createdAt: 3_000, status: SagaStatus.FAILED }));

    const all = await store.list();
    expect(all.ok && all.value.map((s) => s.id)).toEqual(['s3', 's2', 's1']);

    const completed = await store.list({ status: SagaStatus.COMPLETED });
    expect(completed.ok && completed.value.map((s) => s.id)).toEqual(['s1']);

    const payments = await store.list({ sagaType: 'payment' });
    expect(payments.ok && payments.value.map((s) => s.id)).toEqual(['s2']);

    const window = await store.list({ createdAfter: 1_500, createdBefore: 3_500 });
    expect(window.ok && window.value.map((s) => s.id)).toEqual(['s3', 's2']);

    const page = await store.list({ limit: 1, offset: 1 });
    expect(page.ok && page.value.map((s) => s.id)).toEqual(['s2']);
  });

  it('finds by event token and deletes with its indexes', async () => {
    await store.save(state('s4', { createdAt: 4_000, status: SagaStatus.WAITING_FOR_EVENT, eventToken: 'tok-4' }));
    expect(await store.findByEventToken('tok-4')).toMatchObject({ ok: true, value: { id: 's4' } });

    expect(await store.delete('s4' as SagaId)).toEqual({ ok: true, value: undefined });
    expect((await store.load('s4' as SagaId)).ok).toBe(false);
    expect((await store.findByEventToken('tok-4')).ok).toBe(false);
    const waiting = await store.list({ status: SagaStatus.WAITING_FOR_EVENT });
    expect(waiting.ok && waiting.value).toEqual([]);
  });
});
