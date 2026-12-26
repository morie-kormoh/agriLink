# Deploying a demo to Vercel

Vercel hosts the web app (`apps/web`): all portals and the `/api/v1` API. Docker, the worker
(`apps/worker`) and the USSD service (`apps/ussd`) do not run on Vercel and are not needed for the demo:
the phone simulator at `/simulator` runs the same USSD menus inside the web app.

| Part                          | Demo hosting                                                                                   |
| ----------------------------- | ---------------------------------------------------------------------------------------------- |
| Web app + API                 | Vercel (Root Directory `apps/web`)                                                             |
| PostgreSQL (PostGIS, pg_trgm) | Neon (Vercel Marketplace), region Frankfurt                                                    |
| Redis                         | Not needed (rate limits fall back to memory). Optional: Upstash `rediss://` URL in `REDIS_URL` |
| Scheduled jobs                | Vercel Cron (`apps/web/vercel.json`): daily jobs 07:00, scores 01:30 UTC                       |
| SMS                           | Printed in Vercel → Logs (`SMS_PROVIDER=console`)                                              |

## 1. Database

Create a Neon database (Frankfurt). From your computer, using the **direct** (non-pooled) URL:

```bash
DATABASE_URL="<neon direct url>" pnpm db:deploy
DATABASE_URL="<neon direct url>" pnpm db:seed
DATABASE_URL="<neon direct url>" pnpm --filter @agrilink/web seed:demo
```

After an update that adds a module, run the same three commands again. They keep existing data and add what is new.

## 2. Vercel project

Import the GitHub repo → **Root Directory: `apps/web`** (framework Next.js, pnpm detected). Region comes from `vercel.json` (`fra1`).

## 3. Environment variables (Production)

| Name                    | Value                                                                   |
| ----------------------- | ----------------------------------------------------------------------- |
| `DATABASE_URL`          | Neon **pooled** URL                                                     |
| `AUTH_SECRET`           | long random string (`openssl rand -base64 32`)                          |
| `INTERNAL_API_TOKEN`    | long random string                                                      |
| `CRON_SECRET`           | long random string (≥ 16 chars) — Vercel sends it to the cron endpoints |
| `APP_URL`               | `https://<project>.vercel.app`                                          |
| `SMS_PROVIDER`          | `console`                                                               |
| `PAYMENT_PROVIDER_MODE` | `mock`                                                                  |
| `DEMO_MODE`             | `true` — enables the fixed sign-in code below (demo data only)          |
| `DEV_OTP_CODE`          | `123456`                                                                |
| `MVP_MODE`              | `true` — only the MVP screens (docs/mvp/scope.md)                       |

Optional: `USSD_CODE` (default `*789#`), the code shown in SMS and on the simulator.

Do **not** set `REDIS_URL` unless you add Upstash. Redeploy after changing variables.

### Real SMS and USSD

Turn `DEMO_MODE` off first; the simulator disappears then.

1. **SMS:** set `SMS_PROVIDER=http`, `SMS_API_URL`, `SMS_API_KEY`, `SMS_SENDER_ID` and `SMS_WEBHOOK_SECRET` (16+ chars).
   The request format is generic: adapt `apps/web/src/server/notify/providers.ts` to your aggregator.
   Give the aggregator these URLs, with the secret in the `X-Webhook-Secret` header or as `?secret=…`:
   `https://<project>.vercel.app/api/webhooks/sms/delivery` (delivery reports) and
   `https://<project>.vercel.app/api/webhooks/sms/inbound` (SMS from phones).
2. **USSD:** run `apps/ussd` on any host for long-running Node services, with `REDIS_URL`, `APP_URL`,
   `INTERNAL_API_TOKEN` (the same as in Vercel) and `USSD_WEBHOOK_SECRET`. The aggregator calls
   `https://<ussd host>/ussd/callback?secret=<USSD_WEBHOOK_SECRET>`.
3. On the Hobby plan, failed SMS and reminders are retried only once a day; use the worker or Pro.

### TenkiPay (real mobile money)

To move real money through Orange Money, Africell Money and Qcell Money via TenkiPay:

1. Set `PAYMENT_PROVIDER_MODE=tenkipay` and `PAYMENTS_ENCRYPTION_KEY` (long random string; never change it
   afterwards or stored keys can't be read). Run `pnpm --filter @agrilink/db exec prisma migrate deploy`.
2. Each co-op, buyer or lender admin opens **Settings → Payments** and pastes their TenkiPay keys.
   `pk_test_`/`sk_test_` = sandbox; `pk_live_`/`sk_live_` = live (accepted only when `DEMO_MODE` is not `true`).
   SaloneFarm checks the keys with a balance call and shows the result.
3. Copy the **Webhook URL** shown there (`https://<project>.vercel.app/api/webhooks/tenkipay/<id>`) into the
   TenkiPay dashboard, and paste TenkiPay's webhook secret (`whsec_…`) into SaloneFarm. Without it, payments
   only update through the daily reconciliation.
4. Before going live: test a full batch in sandbox, confirm fees on the approval screen, top up the TenkiPay
   balance, then replace the keys with live ones.

## 4. Try it

Open `/login`, click **Reset demo**, then use the one-click personas (or any demo number with code `123456`).
Open `/simulator` to use SaloneFarm like a farmer with a simple phone (Aminata Sesay, PIN 2580).
Follow `docs/mvp/demo-script.md`; the **SMS** button bottom-right shows what each person received.
API docs: `https://<project>.vercel.app/api/v1/docs`.

## Troubleshooting

"Something went wrong" → Vercel → Project → **Logs**, filter by the failing request; the real error is logged there.

- `ECONNREFUSED 127.0.0.1:6379` → a `REDIS_URL` pointing to localhost is set: remove it.
- `Invalid environment: …` → a variable above is missing or too short.
- Database connection / SSL errors → check you used the Neon **pooled** URL with `sslmode=require`.

## Limits of the demo setup

- Hobby plan: cron jobs run at most once a day, so the per-minute payment retry check does not run
  (normal demo payments succeed immediately; the 999/997 test wallets stay pending). Use Pro, or an external
  scheduler calling `GET /api/internal/payments/tick` with `Authorization: Bearer $CRON_SECRET`.
- Never enable `DEMO_MODE` on a deployment with real farmers' data: anyone could sign in as anyone.
