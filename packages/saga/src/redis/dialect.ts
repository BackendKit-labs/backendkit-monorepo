// ---------------------------------------------------------------------------
// @backendkit-labs/saga — src/redis/dialect.ts
//
// ioredis and node-redis (v4+) expose the same Redis commands with different
// method names and argument shapes. Calling the wrong spelling is not always an
// error: node-redis ignores ioredis-style 'NX','PX' tokens and runs a plain SET.
// The adapters detect the client once and use its spelling.
// ---------------------------------------------------------------------------

export type RedisDialect = 'ioredis' | 'node-redis' | 'other';

/** `defineCommand` → ioredis (Redis / Cluster); `sendCommand` → node-redis; anything else → 'other'. */
export function redisDialectOf(client: unknown): RedisDialect {
  const c = client as Record<string, unknown>;
  if (typeof c['defineCommand'] === 'function') return 'ioredis';
  if (typeof c['sendCommand'] === 'function') return 'node-redis';
  return 'other';
}
