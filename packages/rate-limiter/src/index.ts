// Public barrel - punto de entrada del paquete
export { IRateLimiter } from './interfaces/rate-limiter.interface';
export { IRateLimiterAlgorithm, ConsumeResult } from './interfaces/algorithm.interface';
export { IRateLimiterStore } from './interfaces/store.interface';
export {
  RateLimiterConfig,
  RateLimiterCircuitBreakerConfig,
  AlgorithmType,
  StoreType,
  TokenBucketConfig,
  FixedWindowConfig,
  SlidingWindowLogConfig,
  SlidingWindowCounterConfig,
} from './interfaces/config.interface';
export { ILogger } from './interfaces/logger.interface';
export { IMetricsRecorder } from './interfaces/metrics.interface';
export { RateLimitResult } from './interfaces/result.interface';
export { RateLimitError, StoreError, AlgorithmError, ConfigError } from './errors';
export { Clock, SystemClock, isPositiveInt, delay } from './utils';
export { MemoryStore } from './stores';
export {
  RedisStore,
  RedisStoreOptions,
  CircuitBreakerLike,
  AtomicConsumeResult,
  IAtomicConsumeStore,
  supportsAtomicConsume,
  createRedisStore,
} from './stores';
export {
  TokenBucketAlgorithm,
  TokenBucketState,
  FixedWindowAlgorithm,
  FixedWindowState,
  SlidingWindowLogAlgorithm,
  SlidingWindowLogState,
  SlidingWindowCounterAlgorithm,
  SlidingWindowCounterState,
  resolveAlgorithm,
  getAvailableAlgorithms,
} from './algorithms';
export { RateLimiter } from './rate-limiter';
export { RateLimiterFactory } from './factory';
export { calculateDecay, calculateRemaining } from './token-counter';

// Result monad - re-export directo del paquete oficial
export type { Result } from './utils';
export { ok, fail } from './utils';

// NestJS integration lives in '@backendkit-labs/rate-limiter/nestjs' so that this entry point
// can be imported without @nestjs/common (an optional peer).
