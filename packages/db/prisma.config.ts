import path from "node:path";
import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";

// Load the monorepo root .env so `pnpm db:*` works from anywhere.
loadEnv({ path: path.resolve(import.meta.dirname, "../../.env"), quiet: true });

/**
 * Migrations hold a lock for their whole run, which Neon's pooled address (`-pooler`) can't keep.
 * The direct address is the same without that word, so DATABASE_URL can stay the pooled one.
 */
const directAddress = (url: string) =>
  url.replace(/(@[^/?@]+?)-pooler(\.[^/?@]*\bneon\.tech\b)/, "$1$2");

export default defineConfig({
  schema: "prisma/schema",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // `prisma generate` (run by postinstall, e.g. during `pnpm install` on Vercel) needs no database,
    // so a missing DATABASE_URL must not fail the install. Migrate/seed still need the real URL.
    url: directAddress(
      process.env.DATABASE_URL ??
        // Placeholder only: a wrong guess must fail, never reach a real database.
        "postgresql://unset:unset@localhost:1/unset",
    ),
  },
});
