import { describe, it, expect } from 'vitest';
import { Bulkhead } from '@backendkit-labs/bulkhead';
import { CircuitBreaker } from '@backendkit-labs/circuit-breaker';
import { RetryEngine } from '../../src/retry/retry.engine.js';

// Integration with the real @backendkit-labs/bulkhead and circuit-breaker packages
// (not duck-typed fakes): a fake can satisfy BulkheadLike while the real class does not.

function oneSlotBulkhead(): Bulkhead {
  return new Bulkhead({
    name:               'one-slot',
    maxConcurrentCalls: 1,
    maxQueueSize:       0,
    queueTimeoutMs:     1_000,
    rejectWhenFull:     true,
  });
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

describe('RetryEngine + real Bulkhead', () => {
  it('maps a full bulkhead to bulkhead-rejected and retries until a slot frees up', async () => {
    const bulkhead = oneSlotBulkhead();
    const engine = new RetryEngine({
      name:         'bh',
      defaultConfig: { maxAttempts: 5, backoff: { type: 'fixed', baseDelay: 40 } },
      integrations:  { bulkhead },
    });

    const failures: string[] = [];
    let slowInside!: () => void;
    const inside = new Promise<void>((r) => { slowInside = r; });
    const slow = engine.execute(async () => { slowInside(); await sleep(60); return 'first'; });
    await inside;
    const second = engine.execute(async () => 'second', {
      hooks: { beforeRetry: ({ error }) => { failures.push(error.type); } },
    });

    const [a, b] = await Promise.all([slow, second]);
    expect(a).toEqual({ ok: true, value: 'first' });
    expect(b).toEqual({ ok: true, value: 'second' });
    expect(failures.length).toBeGreaterThanOrEqual(1);
    expect(failures.every((t) => t === 'bulkhead-rejected')).toBe(true);
  });

  it('reports bulkhead-rejected when every attempt finds the bulkhead full', async () => {
    const bulkhead = oneSlotBulkhead();
    const engine = new RetryEngine({
      name:         'bh-full',
      defaultConfig: { maxAttempts: 2, backoff: { type: 'fixed', baseDelay: 5 } },
      integrations:  { bulkhead },
    });

    let hogInside!: () => void;
    const inside = new Promise<void>((r) => { hogInside = r; });
    const hog = engine.execute(async () => { hogInside(); await sleep(100); return 'hog'; });
    await inside; // the slot is taken before the second call arrives
    const result = await engine.execute(async () => 'never');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.type).toBe('bulkhead-rejected');
      expect(result.error.metadata.attempts).toBe(2);
    }
    await hog;
  });

  it('does not count a local bulkhead rejection as a dependency failure in the circuit breaker', async () => {
    const bulkhead = oneSlotBulkhead();
    const circuitBreaker = new CircuitBreaker({ name: 'dep', minimumCalls: 1, slidingWindowSize: 1, failureThreshold: 50 });
    const engine = new RetryEngine({
      name:         'bh-cb',
      defaultConfig: { maxAttempts: 1 },
      integrations:  { bulkhead, circuitBreaker },
    });

    let hogInside!: () => void;
    const inside = new Promise<void>((r) => { hogInside = r; });
    const hog = engine.execute(async () => { hogInside(); await sleep(50); return 'hog'; });
    await inside;
    const rejected = await engine.execute(async () => 'never');

    expect(rejected.ok).toBe(false);
    expect(circuitBreaker.getMetrics().failedCalls).toBe(0);
    expect(circuitBreaker.getState()).toBe('closed');
    await hog;
  });
});
