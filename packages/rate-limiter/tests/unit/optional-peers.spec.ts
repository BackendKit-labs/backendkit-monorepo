import { describe, expect, it, vi } from 'vitest';

// ioredis and @nestjs/* are optional peers: the main entry point must load without them.
// If anything reachable from src/index.ts imports them at module load, these mocks throw.
vi.mock('ioredis', () => { throw new Error('main entry imported ioredis'); });
vi.mock('@nestjs/common', () => { throw new Error('main entry imported @nestjs/common'); });
vi.mock('@nestjs/core', () => { throw new Error('main entry imported @nestjs/core'); });

describe('main entry point without optional peers', () => {
  it('imports and runs a memory limiter', async () => {
    const { RateLimiterFactory } = await import('../../src/index');
    const limiter = RateLimiterFactory.create({ algorithm: 'fixed-window', windowMs: 60_000, maxRequests: 1, store: 'memory' } as never);
    const r = await limiter.consume('k');
    expect(r.ok && r.value.allowed).toBe(true);
  });
});
