import { type ChannelApi, ChannelError, type HandleResult } from "@agrilink/ussd-menu";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, signRequest } from "@agrilink/ussd-menu/sign";
import type { SmsRequest } from "./gateway";

export interface AgriLinkClient extends ChannelApi {
  log(entry: NonNullable<HandleResult["log"]>): Promise<void>;
  inboundSms(sms: SmsRequest): Promise<{ handledAs: string }>;
}

/** The web app's internal API. The gateway waits only a few seconds, so calls stop after 8. */
export function httpClient(baseUrl: string, token: string): AgriLinkClient {
  async function post(path: string, payload: unknown) {
    const body = JSON.stringify(payload);
    const timestamp = String(Date.now());
    const res = await fetch(new URL(path, baseUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${token}`,
        [TIMESTAMP_HEADER]: timestamp,
        [SIGNATURE_HEADER]: signRequest(token, timestamp, path, body),
      },
      body,
      signal: AbortSignal.timeout(8_000),
    });
    // The body may repeat what was sent, so only the status goes into the error.
    if (!res.ok) throw new Error(`SaloneFarm API ${path} answered ${res.status}`);
    return (await res.json()) as Record<string, unknown>;
  }
  return {
    async call(action, ctx, input) {
      const r = await post(`/api/internal/ussd/${action}`, { ...ctx, input });
      const refused = r.refused as { code: string; message: string } | undefined;
      if (refused) throw new ChannelError(refused.code, refused.message);
      return r.data as never;
    },
    async log(entry) {
      await post("/api/internal/ussd/log", entry);
    },
    async inboundSms(sms) {
      return (await post("/api/internal/sms/inbound", sms)) as { handledAs: string };
    },
  };
}
