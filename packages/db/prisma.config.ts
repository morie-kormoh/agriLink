import path from "node:path";
import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";

// Load the monorepo root .env so `pnpm db:*` works from anywhere.
loadEnv({ path: path.resolve(import.meta.dirname, "../../.env"), quiet: true });

export default defineConfig({
  schema: "prisma/schema",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // `prisma generate` (run by postinstall, e.g. during `pnpm install` on Vercel) needs no database,
    // so a missing DATABASE_URL must not fail the install. Migrate/seed still need the real URL.
    url:
      process.env.DATABASE_URL ??
      // Placeholder only: a wrong guess must fail, never reach a real database.
      "postgresql://unset:unset@localhost:1/unset",
  },
});
