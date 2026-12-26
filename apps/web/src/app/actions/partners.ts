"use server";

import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import type {
  CampaignInput,
  InsuranceProductInput,
  PartnerProfileInput,
  PledgeInput,
  ReadingInput,
} from "@agrilink/validation";
import type { Actor } from "@agrilink/validation/permissions";
import { requireActor } from "@/server/auth/actor";
import { type ActionResult, forbidden, toActionError } from "@/server/errors";
import {
  finishCampaign,
  markDeployed,
  reviewCampaign,
  saveCampaign,
  submitCampaign,
} from "@/server/funding/campaigns";
import { createPledge, demoCheckout } from "@/server/funding/pledges";
import { insurerOrgId, previewReadings, recordReadings } from "@/server/insurance/claims";
import { cancelPolicy, enrolPolicy, loanCoverOffers } from "@/server/insurance/policies";
import { saveInsuranceProduct, setInsuranceProductActive } from "@/server/insurance/products";
import { newWebhookSecret, savePartnerProfile } from "@/server/partners/service";
import { requestMeta } from "@/server/request";

/** Module 12: insurance and crowdfunding. Rules and permissions live in the services. */
async function open<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    revalidatePath("/", "layout");
    return { ok: true, data } as ActionResult<T>;
  } catch (e) {
    return toActionError(e);
  }
}
const run = <T>(fn: (actor: Actor) => Promise<T>) =>
  open(async () => fn((await requireActor()).actor));
const done = async () => undefined;

// --- Farmer --------------------------------------------------------------------
export async function loanCoverOffersAction(loanProductId: string, amountLe: string) {
  return run(async (a) => {
    if (a.role !== "FARMER" || !a.farmerId) throw forbidden();
    const kri = (await getLocale()) === "kri";
    const offers = await loanCoverOffers(a.farmerId, loanProductId, amountLe);
    return offers.map((o) => ({
      id: o.productId,
      name: o.name,
      insurer: o.insurer,
      premiumLe: o.premiumLe,
      sumInsuredLe: o.sumInsuredLe,
      lines: kri ? o.kri : o.en,
    }));
  });
}
export async function enrolPolicyAction(productId: string, pin: string) {
  return run((a) => enrolPolicy(a, { productId, pin }).then((p) => ({ ref: p.ref })));
}
export async function cancelPolicyAction(policyId: string, pin: string) {
  return run((a) => cancelPolicy(a, policyId, { pin }).then(done));
}

// --- SaloneFarm admin ------------------------------------------------------------
export async function savePartnerProfileAction(orgId: string, input: PartnerProfileInput) {
  return run((a) => savePartnerProfile(a, orgId, input).then(done));
}
export async function newWebhookSecretAction(orgId: string) {
  return run((a) => newWebhookSecret(a, orgId));
}
export async function saveInsuranceProductAction(input: InsuranceProductInput, id?: string) {
  return run((a) => saveInsuranceProduct(a, input, id).then((p) => ({ id: p.id })));
}
export async function setInsuranceProductActiveAction(id: string, active: boolean) {
  return run((a) => setInsuranceProductActive(a, id, active).then(done));
}

// --- Insurer -------------------------------------------------------------------
export async function previewReadingsAction(rows: ReadingInput[]) {
  return run((a) => previewReadings(a, rows));
}
export async function recordReadingsAction(rows: ReadingInput[]) {
  return run((a) =>
    recordReadings({ orgId: insurerOrgId(a), actor: a, source: "INSURER_UPLOAD" }, rows),
  );
}

// --- Campaigns -----------------------------------------------------------------
export async function saveCampaignAction(input: CampaignInput, id?: string) {
  return run((a) => saveCampaign(a, input, id).then((c) => ({ id: c.id })));
}
export async function submitCampaignAction(id: string) {
  return run((a) => submitCampaign(a, id).then(done));
}
export async function reviewCampaignAction(
  id: string,
  decision: "APPROVE" | "RETURN",
  note?: string,
) {
  return run((a) => reviewCampaign(a, id, { decision, note }).then(done));
}
export async function markDeployedAction(id: string, reference: string) {
  return run((a) => markDeployed(a, id, reference).then(done));
}
export async function finishCampaignAction(id: string) {
  return run((a) => finishCampaign(a, id).then(done));
}

// --- Backers (public, no account) ----------------------------------------------
export async function createPledgeAction(slug: string, input: PledgeInput) {
  return open(async () => createPledge(slug, input, (await requestMeta()).ip ?? "unknown"));
}
export async function demoCheckoutAction(ref: string, pay: boolean) {
  return open(() => demoCheckout(ref, pay));
}
