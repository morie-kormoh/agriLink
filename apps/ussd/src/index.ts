import path from "node:path";
import { config as loadEnv } from "dotenv";
import { buildApp } from "./app";
import { httpClient } from "./client";
import { connectRedis, redisStore } from "./store";

loadEnv({ path: path.resolve(import.meta.dirname, "../../../.env"), quiet: true });

const env = process.env;
const token = env.INTERNAL_API_TOKEN || "change-me-internal-token";
const webhookSecret = env.USSD_WEBHOOK_SECRET || undefined;
if (env.NODE_ENV === "production" && (!webhookSecret || token === "change-me-internal-token")) {
  // Without them anyone who finds the URL could dial as any phone number.
  console.error("Set USSD_WEBHOOK_SECRET and INTERNAL_API_TOKEN in production.");
  process.exit(1);
}

const redis = connectRedis(env.REDIS_URL || "redis://localhost:6379");
const app = buildApp({
  client: httpClient(env.APP_URL || "http://localhost:3000", token),
  store: redisStore(redis),
  secret: token,
  webhookSecret,
  logLevel: env.LOG_LEVEL,
});
redis.on("error", (err) => app.log.warn({ err: err.message }, "redis"));

app.listen({ port: Number(env.USSD_PORT ?? 4000), host: "0.0.0.0" }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void app.close().then(() => {
      redis.disconnect();
      process.exit(0);
    });
  });
}
