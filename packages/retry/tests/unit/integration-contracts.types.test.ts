import { describe, it, expect } from 'vitest';
import type { BkLoggerLike, RetryConfig } from '../../src/retry/types.js';

// Compile-time contracts, enforced by `npm run typecheck` (tsconfig.test.json).
// If a contract is narrowed again, these assignments stop compiling.

// The logger only needs warn(): console fits, and so does a logger that has nothing else
// (e.g. the one-line adapter for @backendkit-labs/observability's LoggerService).
const consoleLogger: BkLoggerLike = console;
const warnOnly: BkLoggerLike = { warn: (_msg: string, _meta?: unknown) => {} };

// dynamicDelay may return undefined to fall back to the backoff strategy.
const useBackoff: RetryConfig['dynamicDelay'] = () => undefined;
const fixed: RetryConfig['dynamicDelay'] = () => 0;

describe('integration contracts (types)', () => {
  it('accepts the documented shapes', () => {
    expect([consoleLogger, warnOnly, useBackoff, fixed].every(Boolean)).toBe(true);
  });
});
