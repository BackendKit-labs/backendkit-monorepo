import { IRateLimiterAlgorithm, ConsumeResult } from '../interfaces/algorithm.interface';
import { validatePositiveInt } from '../utils';

export interface FixedWindowState {
  count: number;
  windowStart: number;
  windowMs: number;
  maxRequests: number;
}

export class FixedWindowAlgorithm implements IRateLimiterAlgorithm<FixedWindowState> {
  readonly name = 'fixed-window';

  initialState(config: Record<string, unknown>, _now?: number): FixedWindowState {
    return {
      count: 0,
      windowStart: 0,
      windowMs: validatePositiveInt(config.windowMs, 'windowMs'),
      maxRequests: validatePositiveInt(config.maxRequests, 'maxRequests', true),
    };
  }

  consume(state: FixedWindowState, weight: number, now: number): ConsumeResult<FixedWindowState> {
    const windowStart = this.getWindowStart(now, state.windowMs);

    if (windowStart !== state.windowStart) {
      const allowed = weight <= state.maxRequests;
      const count = allowed ? weight : 0;
      const newState: FixedWindowState = {
        ...state,
        count,
        windowStart,
      };

      return {
        allowed,
        remaining: allowed ? Math.max(0, state.maxRequests - count) : 0,
        resetAt: windowStart + state.windowMs,
        state: newState,
      };
    }

    const newCount = state.count + weight;
    const allowed = newCount <= state.maxRequests;
    // A denied request consumes nothing (same rule as the other algorithms and the Redis script).
    const count = allowed ? newCount : state.count;

    return {
      allowed,
      remaining: allowed ? Math.max(0, state.maxRequests - count) : 0,
      resetAt: windowStart + state.windowMs,
      state: {
        ...state,
        count,
      },
    };
  }

  getLimit(config: Record<string, unknown>): number {
    return config.maxRequests as number;
  }

  private getWindowStart(now: number, windowMs: number): number {
    return Math.floor(now / windowMs) * windowMs;
  }
}
