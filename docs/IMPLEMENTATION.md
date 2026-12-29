# Implementation status — Modules 00–10, 12 and 14

_Last updated: 25 Dec 2026_

Not started: 13 beyond the audit log and admin pages that already exist.

## Module 00 — Foundation ✅

- Turborepo + pnpm workspaces; shared tsconfig/ESLint (`packages/config`), Prettier, Husky + lint-staged.
- `docker-compose.yml`: PostGIS 16, Redis 7, MinIO (+ bucket init), optional Mailpit. `infra/postgres/init.sql` enables `postgis`/`pg_trgm` and creates `agripay_test`.
- `packages/db`: Prisma 7 multi-file schema (`base`, `geo`, `identity`, `farmer`, `audit`), driver adapter (`@prisma/adapter-pg`), lazy client singleton, atomic ID sequences (`nextFarmerId`). Seed: 5 regions, 16 districts (3-letter codes), chiefdoms for the pilot districts (Bombali, Kenema) + "Other (not listed)" elsewhere, 10 crops, demo orgs/users/60 farmers (≈60% women).
- `packages/ui`: shadcn/ui components on Radix (button, input, select, dialog, sheet, dropdown, table, tabs, sonner, form, checkbox, switch, radio, progress, alert, avatar…), plus `PageHeader`, `StatCard`, `EmptyState`, `DataTable` (TanStack), `OtpInput`, `Stepper`. Green/gold theme, 44px touch targets. Showcase at `/dev/ui`.
- `packages/validation`: `phoneSL` (normalises to `+232…`), money helpers (decimal.js, `formatLe`), seasons/youth helpers, all Zod schemas.
- `packages/i18n`: English + draft Krio (falls back to English), `t()` for USSD/SMS; next-intl in the web app (cookie-based locale).
- `apps/ussd` (Fastify) and `apps/worker` (BullMQ); CI workflow.

## Module 01 — Identity, Authentication & Access ✅

- Phone + 6-digit OTP login (HMAC-hashed codes, 5-min expiry, 5 attempts, 3 sends/15 min per phone + per-IP limit; no account enumeration).
- Custom DB sessions (sha256-hashed token cookie, 7 days; SUPER_ADMIN 12 h; 30-min inactivity for lender/admin roles), revoke other sessions.
- Workspaces: org memberships + "my farm"; auto-select when only one; `/select-context`.
- Permission matrix + `can()` scope rules (`packages/validation/permissions.ts`), portal gating per URL prefix, server-action checks.
- Transaction PIN (argon2id), weak-PIN rules, 3 wrong attempts → 30-min lock, SMS security alerts, admin unlock; internal `POST /api/internal/auth/pin/verify` for USSD.
- Invitations by SMS link (`/invite/[token]`), revoke, remove members; `/settings/team`.
- Admin: users (suspend/activate/unlock PIN), organisations (create + invite admin, activate/deactivate), audit viewer.
- **Audit log (module 13 core):** masked, hash-chained, written in the same transaction, append-only enforced by a DB trigger.
- Next.js 16 `proxy.ts` (cookie gate + request id).

## Module 02 — Farmer Registry ✅

- 6-step registration wizard (person → location → phone & wallet → farm & crop + GPS → photo & consent → review), mobile-first.
- **Offline-first:** registrations queue in IndexedDB (Dexie) with a client UUID; sync on reconnect, every 5 min and on demand; batches of 25; backoff; per-agent queues on shared devices; photos (compressed ≤200 KB) uploaded after the record via presigned S3 URL; service worker keeps the agent pages (production builds).
- **Public pages:** `/about`, `/faqs`, `/contact` with texts from `SiteContent` and `FaqItem` (`server/site/content.ts`, edited at `/admin/site`, audited). One `SiteHeader` / `SiteFooter` (`components/site`) for all public pages; the market uses the same footer and column.
- **Messages to the team:** `server/support/service.ts`, one conversation per account; visitors keep theirs through a signed cookie or the link in the SMS. An open chat asks `/api/support` every 5 s (no websockets, so it works on Vercel). One SMS per unread answer, none while the person is reading. No e-mail is sent. Message texts are not in the audit log.
- **Installable app:** `app/manifest.ts`, PNG icons made from `public/icons/*.svg`, install button (`components/pwa/install.tsx`). The app starts at `/open`, which leads to the person's own portal. `public/sw.js` lists the only pages that may be saved on a device.
- `POST /api/sync/farmers`: idempotent per `clientRef`, per-record results.
- SaloneFarm IDs `AP-{DISTRICT}-{000123}`; KYC tiers 1–3; wallet name verification (mock provider until module 04).
- Duplicate detection: same NIN, same phone + similar name (pg_trgm), near-identical name in the same chiefdom with compatible DOB; shared-phone handling; co-op review screen.
- Co-op portal: dashboard (women/youth/disability/district), members list with search & filters, profiles with ID card, CSV import (template → dry-run preview → commit, idempotent), CSV export, duplicates.
- PostGIS: `FarmPlot.geom` kept in sync from lat/lng by trigger, GIST index.

## Module 03 — Cooperatives, Buyers & Purchases ✅

- `Cooperative` settings (dues %, flat dues, approval threshold, funding wallet), buyer settings, collection points, price lists (grade-specific beats any-grade; setting a price closes the previous one).
- Record purchase (online + idempotent `clientRef`), automatic batches per recorder / collection point / day, price override needs a reason.
- **Two-person approval**: the approver can never be the person who recorded or submitted. Held items: disputed, no wallet, over threshold, maker–checker.
- Farmer SMS acknowledgement (48 h): reply 1 confirms, 2 disputes; co-op resolves disputes (uphold cancels, reject returns to recorded).
- Buyer portal: dashboard, collections, prices, disputes, settings, supplier report (CSV).

## Module 04 — Payments Orchestrator & Ledger ✅

- `packages/payments`: Smart Split waterfall (priority rules, % of gross/remaining, fixed, outstanding balance capped at 60%, 30% farmer floor), provider adapter interface, mock provider with HMAC callbacks.
- Each split is paid **directly from the payer to its destination** — SaloneFarm never holds funds.
- Instructions: atomic claim, status check before any resend, backoff 1m/5m/15m/1h/6h, max 5 attempts, webhook `/api/webhooks/payments/[provider]`, worker tick every minute.
- Double-entry ledger posted only on success; DB triggers make it append-only and reject unbalanced journals.
- Farmer SMS receipt exactly once; farmer statement; admin instructions (retry / mark failed) and reconciliation.
- **TenkiPay** (`PAYMENT_PROVIDER_MODE=tenkipay`): each organisation connects its own keys under Settings → Payments (stored encrypted); transfers, fee quotes, signed webhooks, daily reconciliation, and payment links for loan repayments, group contributions and market orders. Tested against a fake TenkiPay server, not yet with live keys.

## Module 05 — Farm Records ✅

- Costs, income and harvests per season; verification level by who recorded it (self-reported vs agent-confirmed vs system-verified).
- Every paid purchase creates a **system-verified sale record** automatically (domain event); cancelling removes it.
- Harvest/sale records attach to the farmer's crop cycle and update actual yield.
- Season summary (costs, income, profit, yield) and co-op "close season" that sends each member one SMS summary.

## Module 06 — Savings ✅

- Harvest Lock and savings goals held by a licensed custodian (a LENDER org with `FinancialInstitution` settings). SaloneFarm mirrors balances in the ledger (`SAVINGS:{accountId}`) and on the account, updated in the same transaction as the provider confirmation.
- Opening, changing %, pausing and emergency withdrawals always need the **farmer's own PIN** (also when an agent or co-op staff helps).
- Auto-save is a Smart Split rule (priority after loan repayment, before dues). Pausing removes it from the next payment.
- Daily job: SMS 7 days before release, then the full balance is paid to the farmer's wallet; the lock rolls to next season. Goals release when reached.
- Emergency withdrawal once per season with the fee shown before the PIN. Savings transactions are append-only; balances can never go negative (DB constraints).
- Group savings (VSLA / Osusu / goal): members & roles, contributions per period (co-op staff or the group's treasurer), rotating payouts, SMS statements.
- Custodian view with ledger cross-check and CSV statement reconciliation.

## Module 07 — Farm Financial Passport & consent ✅

- `packages/finance` scoring `rules-v1.0`: identity, co-op standing, records, verified sales, savings, repayment, buyer relationship = 100 points; bands Building / Fair / Good / Strong. Pure and reproducible (inputs hash stored); gender, age, disability and location are not inputs.
- Recomputed after payments, savings movements, repayments, records and nightly (debounced via the worker with `SCORE_EXECUTION=queue`); SMS when the band changes.
- Consent: lender requests by SaloneFarm ID or exact phone → farmer grants/declines with PIN → can revoke any time. Scopes: summary ⊂ detailed ⊂ full records. 12-month default; unanswered requests expire after 30 days.
- Lender passport view: 403 without consent, every view logged and shown to the farmer (SMS at most once a day per lender), watermarked with viewer and time. Eligible-farmer search shows only consented farmers, plus an anonymised count (hidden below 5).
- Fairness monitoring: score distribution by gender and youth (aggregates only, small groups suppressed) for module 11.

## Module 08 — Credit & input vouchers ✅

- Loan products (lender admin): amounts, graduation, flat fee, minimum band, affordability (max % of expected sales), max % per sale, voucher categories/dealers, group guarantee.
- Eligibility = band + consent + no active/defaulted loan + crop/district + wallet + affordability (lower of last-12-month verified sales and expected yield × co-op price) + graduation limit (first loan capped, +50% per on-time loan).
- Plain-language disclosure (English/Krio, same text for app and USSD) before the PIN. Farmer applications grant the lender a passport view; lender offers need prior consent and the farmer's PIN acceptance.
- Approval: the offer maker can never approve it; above the institution's limit only a lender admin can. Approval issues a Crockford base-32 voucher (check digit, typo-tolerant) and registers the repayment split rule (priority 1, capped at the product's % per sale and the 30% farmer floor).
- **The farmer owes only what is spent**: each redemption adds the amount used plus its share of the fee; unused value at expiry is never owed (a voucher never used cancels the loan). 24-hour cooling-off cancel while unused.
- Agro-dealer counter: code → items from the catalogue (allowed categories only) → farmer gets an SMS code with the amount and items → redemption. Double redemption blocked (single-use code, row lock, DB check, client ref). Same-day settlement lender → dealer via the payments engine. Redemptions become verified farm records.
- Repayments from harvest splits and recorded mobile-money repayments; SMS with the new limit when fully repaid. Daily arrears job: reminder 7 days before due, LATE after due + 14 days, max one reminder a week, borrower only. Default only by a lender admin after 90 days; restructure only with the farmer's PIN.
- Lender portfolio (from loan records): disbursed, outstanding, PAR30/PAR90, repayment rate, by district, gender, crop and product.

## Module 09 — USSD & SMS channel ✅ (no network connected yet)

- `packages/ussd-menu`: menu engine and all menus with English and Krio texts. Farmer: money, savings, loans, farm, score and consent, profile, help. Agro-dealer: redeem a voucher, today's vouchers, settlement. Agent: register a farmer, check a farmer, own registrations. Unregistered numbers can register themselves or find an agent. First dial: language → PIN → menu.
- Every screen is at most 160 GSM-7 characters and 6 options ("0 Back", "00 Home", "98 More"). A test walks every menu in both languages with long names and large amounts.
- Reading private data asks for the PIN once per 3 minutes; every decision (accept a loan, allow a lender, change savings, withdraw) asks again. The full loan terms are shown before "Accept". PINs and codes are never stored or logged; a new PIN is kept only as a keyed hash until it is typed twice.
- A dropped session offers to continue for 10 minutes, only when work was unfinished. A request the gateway sends twice acts once.
- `apps/ussd`: `POST /ussd/callback` and `POST /sms/inbound` behind a `GatewayAdapter`; sessions in Redis; calls `/api/internal/ussd/[action]` with a bearer token and an HMAC signature valid for 5 minutes. In production it refuses to start without `USSD_WEBHOOK_SECRET` and `INTERNAL_API_TOKEN`.
- SMS from phones: `1` / `2 reason` answers a purchase receipt; `BAL`, `SAVE`, `LOAN`, `SCORE`, `HELP` and Krio words get an answer; anything else gets a short help. Also `POST /api/webhooks/sms/inbound` for an aggregator that posts straight to the web app.
- `/simulator`: a phone in the browser, in demo mode only and never with a real SMS gateway. `/admin/ussd`: sessions with completion rate, average steps and where people stop.
- Measured on a laptop with the real gateway, Redis and Postgres: 50 phones at once, 95% of answers within 0.3 s.

## Module 10 — Notifications & i18n ✅ (no SMS aggregator connected yet)

- Every SMS is first a `Notification` row, then goes to the provider: 3 attempts (after 30 s and 2 min), a `dedupeKey` against duplicates, delivery reports at `/api/webhooks/sms/delivery`. Codes are masked after sending.
- Core messages are templates in English and Krio (`packages/i18n/src/templates.ts`), editable at `/admin/templates` with preview and length check (at most 2 SMS parts). Letters outside GSM-7 are replaced (ɔ → o).
- Reminders wait during quiet hours (20:00–07:00) and are limited to one a day per person; receipts and codes always go at once.
- Each co-op can set a default language (Trade settings); new member accounts start in it.
- Bell and `/notifications` for everyone with an account; `/admin/notifications` to search and resend; `/api/v1/me/notifications` for the mobile app.
- About 30 less common messages still have their text in the code (translated to Krio); they use the same pipeline but can't be edited in the admin pages.

## Module 11 — Programme analytics ✅ (no PDF report or map yet)

- `/programme` and `/<portal>/analytics` (admin, co-op, buyer, lender, dealer, insurer, partner, agent): figures and charts for every module the role may see, by period and district, with CSV. Two charts on each home page; farmers see their own sales money.
- Numbers are read live from the source tables, not from snapshots.
- Groups of fewer than five people are hidden for everyone who may not see the farmers behind them.
- Details and what is missing: `docs/module/11-programme-analytics.md` §12.

## Module 12 — Insurance & crowdfunding ✅ (no licensed partner connected yet)

- Rain and harvest-yield insurance: products, enrolment with terms and PIN (app and USSD), cover with a loan, premiums from sales, loan or payment link, readings by form, CSV or webhook, automatic payouts, insurer portal `/insurer`.
- Crowdfunding: co-op campaign, approval by partner and lender, public pages at `/fund`, pledges paid at the partner, partner portal `/partner`; pledges and farmer repayments each have their own page with filters and CSV.
- Backers follow their pledge at `/fund/check` with a code and their contact. The partner records paybacks (one backer or a whole campaign), never more than farmers repaid. Problems: the backer reports, the partner answers, an admin closes; wrong paybacks are corrected only with an admin's approval.
- Details, webhook format and limits: `docs/module/12-insurance-crowdfunding.md` §9.

## Module 14 — SaloneFarm Market ✅

- Public shop for co-op produce and dealer inputs: search, cart, checkout per seller, pickup or delivery, pickup codes, stock holds, seller and admin pages. Details in `docs/module/14-marketplace.md` §18.
- Added after §18 was written:
  - **Tell me when it's back:** signed-in customers ask on a sold-out product and get one SMS when it can be bought again.
  - **Dealers resell co-op produce:** from a completed order their shop bought from a co-op, each item once, as a draft listing with its origin and quantity.
  - **Saved delivery address:** the first one is remembered and filled in at checkout; change or delete it under "My account".
  - **Admin:** `/admin/market/products` (find and hide listings) and filters by shop and day on the orders page.
  - **Offline:** the last cart stays readable without a connection. Browsing products and paying still need one.
  - **Unpaid orders** are released every 5 minutes by the worker; without a worker (Vercel) daily and on page loads.

## Scheduled jobs

The worker runs `/api/internal/jobs/daily` at 07:00 (consent & voucher expiry, loan arrears, savings releases, waiting SMS, USSD clean-up, insurance start/expiry and payouts, closing campaigns; after quiet hours so reminders go out at once) and `scores-nightly` at 01:30. Every minute it retries payments and SMS, every 5 minutes it releases unpaid market orders. All idempotent.

## API v1 (mobile-ready) ✅

- `/api/v1/*` with `{data, meta}` envelopes and `{error, code}` errors, bearer access tokens + rotating refresh tokens, OpenAPI 3.1 + Scalar docs at `/api/v1/docs`.

## Tests

- `packages/finance`: 31 tests (insurance premiums and triggers, every scoring factor and band boundary, a 300-run determinism property test, eligibility, affordability, graduation, arrears, release dates, fees, rotating payouts, voucher codes and typo detection).
- `apps/web/test/finance.test.ts`: full cycles — Harvest Lock with PIN, savings = split exactly, pause, release, early withdrawal; groups; consent grant/revoke/expiry and access logging; application → maker–checker → voucher → OTP redemption → settlement → harvest repayment → score; caps & farmer floor; offers, cooling-off, voucher expiry; arrears.
- `apps/web/e2e/finance.spec.ts`: lender approves in the browser → dealer redeems with the farmer's code → farmer sees loans, passport, savings and confirms a change with PIN; lender blocked without consent.
- `packages/payments`: 35 tests (waterfall tables + 500-run property test, mock provider, TenkiPay signatures).
- `apps/web`: trade/payments, records and API test suites added (purchases, maker–checker, disputes, waterfall payments, retries, idempotent callbacks, ledger balance, records, season close, token rotation/reuse).
- `packages/validation`: 54 unit tests (phones, money, permissions matrix, schemas).
- `packages/i18n`: 140 tests (ICU formatting, Krio fallback, key parity, every SMS template and its length).
- `packages/ussd-menu`: 18 tests (every screen in both languages, navigation, PIN rules, resume, repeated requests, signatures).
- `apps/web`: 159 integration tests on a real Postgres, 15 files (also insurance, crowdfunding, notifications, TenkiPay, market and USSD/SMS flows; originally OTP, PIN lockout, sessions, invitations, audit chain + append-only, ID concurrency, registration, idempotency, duplicates, scope, wallet verification, sync, CSV import, offline queue with fake IndexedDB).
- `apps/web/e2e`: 4 Playwright tests in a mobile viewport (agent online registration, **offline registration that syncs on reconnect**, co-op scoping, farmer PIN).
- `apps/web/e2e/support.spec.ts`: visitor and admin chat, website texts, header and footer alignment.
- `apps/web/e2e/partners.spec.ts`: insurer, farmer and crowdfunding flows with the demo people.
- `apps/ussd`: 6 tests (gateway fields, secret, Redis down, signed calls).

## Decisions & deviations from the module docs

- **Route segments instead of route groups** for portals (`/agent`, `/coop`, `/admin`, `/farmer`, …) so the proxy and service worker can match by prefix.
- **Pure finance rules live in `packages/finance`** (scoring, credit, savings, voucher codes) rather than `packages/scoring`, so the API, USSD service and worker share one implementation.
- **Lenders are also the savings custodians** (`FinancialInstitution` on LENDER organisations) — no separate custodian org type.
- **Harvest Lock stays open after a release** (balance paid out, lock moves to next season) instead of being closed and reopened each year.
- **Loans go straight from approval to DISBURSED** (voucher issued in the same step); the debt grows only as the voucher is used.
- **Cooperative = Organization (type COOPERATIVE).** `Farmer.cooperativeId` references `Organization`; module 03 adds a `Cooperative` details table keyed by `orgId`.
- **Agent assignment = membership** with role `AGENT` in a co-op org (no separate `AgentAssignment` table).
- **Farmer.userId is optional** and `Farmer.phone` is stored on the farmer, because family members often share a phone; only the first person gets the login.
- **Sessions are custom** (not Better Auth/Auth.js) to keep full control of tables and USSD PIN flows.
- **USSD menus live in `packages/ussd-menu`**, not in `apps/ussd/src/engine`, so the browser simulator runs them inside the web app: `apps/ussd` can't run on Vercel. Simulator sessions are kept in Postgres (`UssdSessionState`), gateway sessions in Redis.
- **USSD texts are in that package**, not in the web messages, so web pages don't download them.
- **Agent menu shows registrations, not commissions**: the app has no commission data yet.
- **"Repay now" on USSD** sends a TenkiPay payment link by SMS, so it works only in TenkiPay mode and needs a phone that can open links.
- **Notifications:** no e-mail channel, and template values are not stored (the final text is).
- **The `http` SMS provider and the USSD adapter are generic**; adapt their field names to the aggregator you choose (`server/notify/providers.ts`, `apps/ussd/src/gateway.ts`).
- Chiefdom lists are a starting point — verify against current official boundaries before go-live.
- Krio strings are a draft for native-speaker review during user testing.

## Next

- **Go live on phones:** a contract with an SMS/USSD aggregator (sender ID "SaloneFarm" and a short code registered with the operators), then the two adapters above.
- **TenkiPay:** a full batch in their sandbox, then live keys.
- **Krio:** review by native speakers; USSD and SMS texts are drafts.
- **Insurance and crowdfunding:** an agreement with a licensed insurer and its weather data, and a licensed crowdfunding partner or Bank of Sierra Leone approval.
- Module 13 (the rest), then the quarterly PDF report and district map of module 11.
- Splitting the services into `packages/core` + `apps/api`, with an Expo app in `apps/mobile` that uses `/api/v1`.
