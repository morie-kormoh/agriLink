import { type IncomingMessage, type Server, type ServerResponse, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@agrilink/db";
import { signRequest, signWebhook } from "@agrilink/payments";
import { connectPaymentAccount } from "@/server/payments/accounts";
import { balanceOf } from "@/server/payments/ledger";
import {
  handleTenkiPayWebhook,
  processDueInstructions,
  quoteBatch,
} from "@/server/payments/service";
import { approveBatch, submitBatch } from "@/server/trade/batches";
import { recordPurchase } from "@/server/trade/purchases";
import { setPrice, updateCoopSettings } from "@/server/trade/settings";
import { registerFarmer } from "@/server/farmers/service";
import { smsOutbox } from "@/server/sms";
import {
  type Ref,
  addMember,
  ensureReference,
  farmerInput,
  makeOrgWithMember,
  resetDb,
} from "./helpers";

/**
 * Module 04 with TenkiPay: a fake TenkiPay server that checks every signature and keeps
 * idempotency like the real one, so the whole flow runs without network access.
 */
const PK = "pk_test_coop_public";
const SK = "sk_test_coop_secret";
const WHSEC = "whsec_test_coop";

type Transfer = { id: string; status: string; body: string; key: string; amount: string };
const fake = {
  transfers: new Map<string, Transfer>(), // by idempotency key
  calls: [] as { method: string; path: string }[],
  badSignatures: 0,
  balance: "1000000.00",
};

function handler(req: IncomingMessage, res: ServerResponse) {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    const path = (req.url ?? "").split("?")[0]!;
    const method = req.method ?? "GET";
    fake.calls.push({ method, path });
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const ts = String(req.headers["x-tenkipay-timestamp"] ?? "");
    const sig = String(req.headers["x-tenkipay-signature"] ?? "");
    if (req.headers["x-tenkipay-key"] !== PK || sig !== signRequest(SK, ts, method, path, raw)) {
      fake.badSignatures++;
      return send(401, { error: { code: "INVALID_SIGNATURE", message: "Bad signature" } });
    }
    if (path === "/api/v1/merchant/balance")
      return send(200, { data: { available: fake.balance } });
    if (path === "/api/v1/merchant/transfers/quote")
      return send(200, { data: { fee: "2.00", total_debit: "0" } });
    if (path === "/api/v1/merchant/transfers" && method === "POST") {
      const key = String(req.headers["idempotency-key"] ?? "");
      const existing = fake.transfers.get(key);
      if (existing) {
        if (existing.body !== raw) return send(409, { error: { code: "IDEMPOTENCY_CONFLICT" } });
        return send(200, { data: { id: existing.id, status: existing.status, fee: "2.00" } });
      }
      const body = JSON.parse(raw) as { amount: string };
      if (Number(body.amount) > Number(fake.balance))
        return send(422, { error: { code: "INSUFFICIENT_FUNDS", message: "Top up your balance" } });
      const t = {
        id: `tr_${fake.transfers.size + 1}`,
        status: "QUEUED",
        body: raw,
        key,
        amount: body.amount,
      };
      fake.transfers.set(key, t);
      return send(201, { data: { id: t.id, status: t.status, fee: "2.00" } });
    }
    const m = /^\/api\/v1\/merchant\/transfers\/(.+)$/.exec(path);
    if (m) {
      const t = [...fake.transfers.values()].find((x) => x.id === m[1]);
      return t
        ? send(200, { data: { id: t.id, status: t.status } })
        : send(404, { error: "not found" });
    }
    return send(404, { error: "not found" });
  });
}

let server: Server;
let ref: Ref;
beforeAll(async () => {
  server = createServer(handler);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  process.env.TENKIPAY_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.PAYMENT_PROVIDER_MODE = "tenkipay";
  process.env.PAYMENTS_ENCRYPTION_KEY = "test-payments-encryption-key";
  ref = await ensureReference();
});
beforeEach(async () => {
  await resetDb();
  fake.transfers.clear();
  fake.calls.length = 0;
  fake.badSignatures = 0;
  fake.balance = "1000000.00";
});
afterAll(async () => {
  process.env.PAYMENT_PROVIDER_MODE = "mock";
  await new Promise((r) => server.close(r));
  await prisma.$disconnect();
});

async function setup(connect = true) {
  const { org, actor: adminA } = await makeOrgWithMember("COOPERATIVE", "COOP_ADMIN");
  const { actor: adminB } = await addMember(org.id, "COOP_ADMIN");
  const { actor: staff } = await addMember(org.id, "COOP_STAFF");
  const reg = await registerFarmer(staff, farmerInput(ref));
  await setPrice(adminA, { cropId: ref.cropId, priceLe: "4.00" });
  await updateCoopSettings(adminA, { duesPct: 2 });
  const account = connect
    ? await connectPaymentAccount(adminA, {
        publicKey: PK,
        secretKey: SK,
        webhookSecret: WHSEC,
        walletNumber: "TP-COOP-1",
      })
    : null;
  const r = await recordPurchase(staff, {
    farmerId: reg.farmer.id,
    cropId: ref.cropId,
    quantity: 1000,
  });
  await submitBatch(staff, r.purchase.batchId);
  return { org, adminA, adminB, staff, farmerId: reg.farmer.id, purchase: r.purchase, account };
}

function webhook(
  accountId: string,
  event: string,
  data: Record<string, unknown>,
  delivery: string,
  secret = WHSEC,
) {
  const body = JSON.stringify({ event, data });
  const ts = String(Math.floor(Date.now() / 1000));
  return handleTenkiPayWebhook(
    accountId,
    {
      "x-tenkipay-delivery": delivery,
      "x-tenkipay-event": event,
      "x-tenkipay-timestamp": ts,
      "x-tenkipay-signature": signWebhook(secret, ts, body),
    },
    body,
  );
}

describe("TenkiPay payments (module 04)", () => {
  it("connects an account: keys encrypted, signed balance call succeeds, sandbox environment", async () => {
    const { account, org } = await setup();
    expect(account).toMatchObject({ environment: "SANDBOX", active: true, lastError: null });
    expect(account?.verifiedAt).toBeTruthy();
    expect(account?.publicKey).not.toBe(PK); // masked
    const row = await prisma.orgPaymentAccount.findFirstOrThrow({ where: { orgId: org.id } });
    expect(row.secretKeyEnc).not.toContain(SK);
    expect(fake.badSignatures).toBe(0);
  });

  it("refuses live keys outside production", async () => {
    const { org, actor } = await makeOrgWithMember("COOPERATIVE", "COOP_ADMIN");
    await expect(
      connectPaymentAccount(actor, {
        publicKey: "pk_live_x123456789",
        secretKey: "sk_live_y123456789",
      }),
    ).rejects.toThrow(/production/);
    expect(await prisma.orgPaymentAccount.count({ where: { orgId: org.id } })).toBe(0);
  });

  it("won't pay before the co-op connects TenkiPay", async () => {
    const { adminB, purchase } = await setup(false);
    await expect(approveBatch(adminB, purchase.batchId)).rejects.toThrow(/TenkiPay/);
  });

  it("quotes fees and balance before approval", async () => {
    const { adminB, purchase } = await setup();
    const q = await quoteBatch(adminB, purchase.batchId);
    expect(q).toMatchObject({
      mode: "tenkipay",
      environment: "SANDBOX",
      totalLe: "4000.00",
      feesLe: "2.00",
      balanceLe: "1000000.00",
      enough: true,
    });
  });

  it("pays the farmer through TenkiPay, keeps dues in the co-op, and completes on a signed webhook", async () => {
    const { adminB, purchase, account, farmerId, org } = await setup();
    await approveBatch(adminB, purchase.batchId);

    const payment = await prisma.payment.findFirstOrThrow({
      where: { purchaseId: purchase.id },
      include: { splits: { include: { instructions: true }, orderBy: { order: "asc" } } },
    });
    const [dues, farmer] = payment.splits;
    // Dues stay with the paying co-op: no transfer, ledger only.
    expect(dues?.instructions[0]).toMatchObject({ provider: "INTERNAL", status: "SUCCESS" });
    // The farmer's share is one TenkiPay transfer to Orange Money.
    const inst = farmer!.instructions[0]!;
    expect(inst).toMatchObject({
      provider: "TENKIPAY",
      network: "ORANGE_MONEY",
      environment: "SANDBOX",
      status: "PROCESSING",
      providerRef: "tr_1",
    });
    expect(inst.providerFeeLe?.toFixed(2)).toBe("2.00");
    expect(fake.transfers.size).toBe(1);
    const sent = JSON.parse([...fake.transfers.values()][0]!.body);
    expect(sent).toMatchObject({
      amount: "3920.00",
      currency: "SLE",
      destination: { type: "ORANGE_MONEY" },
    });

    // Polling again must not create a second transfer.
    await prisma.providerInstruction.update({
      where: { id: inst.id },
      data: { nextAttemptAt: new Date(0) },
    });
    await processDueInstructions();
    expect(fake.transfers.size).toBe(1);

    // Bad signature is rejected and changes nothing.
    await expect(
      webhook(
        account!.id,
        "transfer.completed",
        { id: "tr_1", status: "COMPLETED" },
        "d-bad",
        "whsec_wrong",
      ),
    ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });

    fake.transfers.get(inst.idempotencyKey)!.status = "COMPLETED";
    expect(
      await webhook(account!.id, "transfer.completed", { id: "tr_1", status: "COMPLETED" }, "d-1"),
    ).toEqual({ ok: true });
    // Same delivery again is ignored.
    expect(
      await webhook(account!.id, "transfer.completed", { id: "tr_1", status: "COMPLETED" }, "d-1"),
    ).toMatchObject({ duplicate: true });

    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect(after.status).toBe("SUCCESS");
    const f = await prisma.farmer.findUniqueOrThrow({ where: { id: farmerId } });
    expect((await balanceOf(prisma, `FARMER:${f.agrilinkId}:WALLET`)).toFixed(2)).toBe("3920.00");
    expect((await balanceOf(prisma, `ORG:${org.id}:DUES`)).toFixed(2)).toBe("80.00");
    expect(
      smsOutbox().filter((m) => m.to === f.phone && m.body.includes(payment.ref)),
    ).toHaveLength(1);
    expect(fake.badSignatures).toBe(0);
  });

  it("a reversed transfer posts the opposite journal and leaves the payment PARTIAL", async () => {
    const { adminB, purchase, account, farmerId } = await setup();
    await approveBatch(adminB, purchase.batchId);
    await webhook(account!.id, "transfer.completed", { id: "tr_1", status: "COMPLETED" }, "d-1");
    await webhook(account!.id, "transfer.reversed", { id: "tr_1" }, "d-2");
    const payment = await prisma.payment.findFirstOrThrow({ where: { purchaseId: purchase.id } });
    expect(payment.status).toBe("PARTIAL");
    const inst = await prisma.providerInstruction.findFirstOrThrow({
      where: { providerRef: "tr_1" },
    });
    expect(inst.status).toBe("REVERSED");
    const f = await prisma.farmer.findUniqueOrThrow({ where: { id: farmerId } });
    expect((await balanceOf(prisma, `FARMER:${f.agrilinkId}:WALLET`)).toFixed(2)).toBe("0.00");
  });

  it("insufficient balance fails without automatic retries", async () => {
    const { adminB, purchase } = await setup();
    fake.balance = "100.00";
    await approveBatch(adminB, purchase.batchId);
    const inst = await prisma.providerInstruction.findFirstOrThrow({
      where: { provider: "TENKIPAY" },
    });
    expect(inst).toMatchObject({ status: "FAILED", retryable: false });
    expect(inst.lastError).toMatch(/INSUFFICIENT_FUNDS/);
  });
});
