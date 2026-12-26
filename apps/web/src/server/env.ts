import "server-only";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  AUTH_SECRET: z.string().min(16, "AUTH_SECRET must be at least 16 characters"),
  INTERNAL_API_TOKEN: z.string().min(8).default("change-me-internal-token"),
  /** Gateway: console (log only), memory (tests), http (real aggregator). "queue" = console + SMS_EXECUTION=queue */
  SMS_PROVIDER: z.enum(["console", "memory", "queue", "http"]).default("console"),
  /** inline = send at once; queue = apps/worker sends (needs Redis) */
  SMS_EXECUTION: z.enum(["inline", "queue"]).default("inline"),
  SMS_API_URL: z.string().url().optional(),
  SMS_API_KEY: z.string().optional(),
  SMS_SENDER_ID: z.string().max(11).default("SaloneFarm"),
  /** The aggregator sends this with delivery reports and incoming SMS */
  SMS_WEBHOOK_SECRET: z.string().min(16).optional(),
  /** Short code people dial, shown in SMS and in the simulator */
  USSD_CODE: z.string().default("*789#"),
  RATE_LIMIT_STORE: z.enum(["redis", "memory"]).default("redis"),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default("us-east-1"),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  S3_BUCKET: z.string().default("agripay"),
  /** mock = simulated payments; tenkipay = TenkiPay (sandbox or live is decided by each account's keys).
   *  "sandbox" and "live" are accepted as older spellings of "tenkipay". */
  PAYMENT_PROVIDER_MODE: z.enum(["mock", "tenkipay", "sandbox", "live"]).default("mock"),
  TENKIPAY_BASE_URL: z.string().url().default("https://me.tenkipay.com"),
  /** Encrypts TenkiPay secret keys at rest (any long random string; required for PAYMENT_PROVIDER_MODE=tenkipay) */
  PAYMENTS_ENCRYPTION_KEY: z.string().min(16).optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

/** Validated environment (lazy, so `next build` works without secrets). */
export function env(): Env {
  if (!cached) {
    // A blank line in .env ("KEY=") means "not set", so optional values and defaults still work.
    const set = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
    const parsed = schema.safeParse(set);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      throw new Error(`Invalid environment: ${issues}. See .env.example at the repo root.`);
    }
    cached = parsed.data;
  }
  return cached;
}

export const isProd = () => process.env.NODE_ENV === "production";
