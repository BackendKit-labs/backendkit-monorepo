export interface IRateLimiterStore<TState = unknown> {
  get(key: string): Promise<TState | null>;
  set(key: string, state: TState, ttlMs?: number): Promise<void>;
  delete(key: string): Promise<void>;
  /**
   * Remove stored state. With `prefix`, only keys starting with it (what `RateLimiter.resetAll()` uses);
   * without it, everything this store owns.
   */
  clear(prefix?: string): Promise<void>;
}
