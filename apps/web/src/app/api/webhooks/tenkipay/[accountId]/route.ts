import { NextResponse } from "next/server";
import { api } from "@/server/api";
import { handleTenkiPayWebhook } from "@/server/payments/service";

/**
 * TenkiPay webhooks for one organisation's account (module 04 §6.4): stored raw, verified with that
 * account's webhook secret, deduplicated by X-TenkiPay-Delivery and safe to replay.
 * Register https://<your-domain>/api/webhooks/tenkipay/<accountId> in the TenkiPay dashboard.
 */
export const POST = api(
  async (request: Request, ctx: { params: Promise<{ accountId: string }> }) => {
    const { accountId } = await ctx.params;
    const rawBody = await request.text();
    const headers = Object.fromEntries(
      [...request.headers.entries()].map(([k, v]) => [k.toLowerCase(), v]),
    );
    return NextResponse.json(await handleTenkiPayWebhook(accountId, headers, rawBody));
  },
);
