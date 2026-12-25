import { Redis } from "ioredis";
import type { SessionStore } from "@agrilink/ussd-menu";

const PREFIX = "agrilink:ussd:";

export function redisStore(redis: Redis): SessionStore {
  return {
    async get<T>(key: string) {
      const v = await redis.get(PREFIX + key);
      return v ? (JSON.parse(v) as T) : null;
    },
    async set(key, value, ttlSec) {
      await redis.set(PREFIX + key, JSON.stringify(value), "EX", ttlSec);
    },
    async del(key) {
      await redis.del(PREFIX + key);
    },
    async lock(key, ttlSec) {
      return (await redis.set(PREFIX + key, "1", "EX", ttlSec, "NX")) === "OK";
    },
  };
}

export const connectRedis = (url: string) =>
  new Redis(url, { maxRetriesPerRequest: 1, commandTimeout: 2_000, connectTimeout: 5_000 });

/** For tests: one process, nothing expires. */
export function memoryStore(): SessionStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: <T>(key: string) =>
      Promise.resolve(data.has(key) ? (structuredClone(data.get(key)) as T) : null),
    set: (key, value) => Promise.resolve(void data.set(key, structuredClone(value))),
    del: (key) => Promise.resolve(void data.delete(key)),
    lock: (key) => {
      if (data.has(key)) return Promise.resolve(false);
      data.set(key, 1);
      return Promise.resolve(true);
    },
  };
}
