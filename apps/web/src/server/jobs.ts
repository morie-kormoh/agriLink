import "server-only";
import { closeUssdSessions } from "./channel/sessions";
import { expireVouchers } from "./credit/vouchers";
import { runArrearsJob } from "./credit/loans";
import { expireConsents } from "./passport/consent";
import { expireUnpaid } from "./market/orders";
import { recomputeAllScores } from "./passport/service";
import { reconcileTenkiPayAccounts } from "./payments/service";
import { runCampaignJob } from "./funding/campaigns";
import { payClaims } from "./insurance/claims";
import { runPolicyJob } from "./insurance/policies";
import { deliverDue } from "./notify/service";
import { runScheduledReleases } from "./savings/service";

/**
 * Scheduled jobs (modules 06–08). The worker calls /api/internal/jobs/{name} on a schedule;
 * each job is idempotent, so running it twice is harmless.
 */
export const JOBS = {
  "savings-releases": (now: Date) => runScheduledReleases(now),
  "loan-arrears": (now: Date) => runArrearsJob(now),
  "consent-expiry": (now: Date) => expireConsents(now),
  "voucher-expiry": (now: Date) => expireVouchers(now),
  "scores-nightly": () => recomputeAllScores(),
  "payments-reconcile": () => reconcileTenkiPayAccounts(),
  // SaloneFarm Market: release stock of unpaid orders (run every 5 minutes where the host allows it).
  "market-expire-holds": (now: Date) => expireUnpaid(now),
  // SMS retries and reminders waiting for the morning (worker: every minute).
  "sms-due": (now: Date) => deliverDue(now),
  // Dropped USSD sessions and expired simulator state.
  "ussd-cleanup": (now: Date) => closeUssdSessions(now),
  // Module 12: cover that lapses or ends, waiting refunds and claims, campaigns that close.
  "insurance-policies": (now: Date) => runPolicyJob(now),
  "insurance-claims": () => payClaims(),
  "campaigns-close": (now: Date) => runCampaignJob(now),
} as const;

export type JobName = keyof typeof JOBS;

export async function runJob(name: string, now = new Date()) {
  const fn = (JOBS as Record<string, (now: Date) => Promise<unknown>>)[name];
  if (!fn) return null;
  return fn(now);
}

/** All daily jobs in a sensible order. */
export async function runDailyJobs(now = new Date()) {
  const out: Record<string, unknown> = {};
  for (const name of [
    "consent-expiry",
    "voucher-expiry",
    "loan-arrears",
    "savings-releases",
    "payments-reconcile",
    "market-expire-holds",
    "sms-due",
    "ussd-cleanup",
    "insurance-policies",
    "insurance-claims",
    "campaigns-close",
  ] as const)
    out[name] = await JOBS[name](now);
  return out;
}
