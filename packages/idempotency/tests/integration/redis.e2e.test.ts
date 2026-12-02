import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Controller, HttpCode, Module, Post, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import Redis from 'ioredis';
import { createClient } from 'redis';
import {
  Idempotent,
  IdempotencyModule,
  RedisIdempotencyStore,
  type RedisClient,
} from '../../src/index.js';

// End-to-end against a real Redis and the two clients the README names.
// Wired as the README says: the store is passed in the module options (forRootAsync).
const REDIS_URL = process.env.REDIS_URL;
if (!REDIS_URL) throw new Error('REDIS_URL is required for the integration tests (e.g. redis://localhost:6379)');

type Client = { name: string; make: () => Promise<{ client: unknown; ttl: (k: string) => Promise<number>; close: () => Promise<void> }> };

const clients: Client[] = [
  {
    name: 'ioredis',
    make: async () => {
      const c = new Redis(REDIS_URL);
      return { client: c, ttl: (k) => c.ttl(k), close: async () => { c.disconnect(); } };
    },
  },
  {
    name: 'node-redis',
    make: async () => {
      const c = createClient({ url: REDIS_URL });
      await c.connect();
      return { client: c, ttl: (k) => c.ttl(k), close: async () => { await c.quit(); } };
    },
  },
];

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe.each(clients)('RedisIdempotencyStore with $name (real Redis, NestJS app)', ({ make }) => {
  let app: INestApplication;
  let base: string;
  let handlerCalls = 0;
  let redis: Awaited<ReturnType<Client['make']>>;

  beforeAll(async () => {
    redis = await make();

    @Controller('orders')
    class OrdersController {
      @Post()
      @HttpCode(201)
      @Idempotent({ ttlSeconds: 120, pendingStrategy: 'reject' })
      async create() {
        handlerCalls++;
        await sleep(150);
        return { orderId: `ord_${handlerCalls}` };
      }
    }

    @Module({
      imports: [
        IdempotencyModule.forRootAsync({
          useFactory: () => ({ ttlSeconds: 120, store: new RedisIdempotencyStore(redis.client as RedisClient) }),
        }),
      ],
      controllers: [OrdersController],
    })
    class AppModule {}

    app = await NestFactory.create(AppModule, { logger: false });
    await app.listen(0);
    base = (await app.getUrl()).replace('[::1]', 'localhost');
  });

  afterAll(async () => {
    await app?.close();
    await redis?.close();
  });

  const post = (key: string) =>
    fetch(`${base}/orders`, { method: 'POST', headers: { 'Idempotency-Key': key } });

  it('runs the handler once for a repeated key and replays the stored response', async () => {
    const key = `seq-${Date.now()}-${Math.random()}`;
    const before = handlerCalls;

    const first = await post(key);
    const second = await post(key);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.headers.get('idempotent-replayed')).toBe('true');
    expect(await second.json()).toEqual(await first.json());
    expect(handlerCalls - before).toBe(1);

    const ttl = await redis.ttl(`POST:/orders:${key}`);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(120);
  });

  it('lets only one of several concurrent requests with the same key run the handler', async () => {
    const key = `conc-${Date.now()}-${Math.random()}`;
    const before = handlerCalls;

    const responses = await Promise.all(Array.from({ length: 5 }, () => post(key)));
    const statuses = responses.map((r) => r.status).sort();

    expect(handlerCalls - before).toBe(1);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(4);
  });
});
