import "server-only";
import { handleUssd } from "@agrilink/ussd-menu";
import { isDemoMode } from "../demo/flags";
import { recentDemoSms } from "../demo/sms-log";
import { env } from "../env";
import { dbSessionStore, saveUssdLog } from "./sessions";
import { directChannelApi } from "./ussd";

/**
 * The phone in the browser (/simulator) can act for any number, so it exists only in demo mode and
 * never where real SMS go out.
 */
export const simulatorEnabled = () => isDemoMode() && env().SMS_PROVIDER !== "http";

/** The same menus as apps/ussd, running inside the web app. */
export async function simulateUssd(req: { sessionId: string; phone: string; text: string }) {
  const { reply, log } = await handleUssd(
    {
      api: directChannelApi,
      store: dbSessionStore,
      secret: env().AUTH_SECRET,
      onError: (e) => console.error("[ussd]", e),
    },
    { ...req, sessionId: `sim-${req.sessionId}` },
  );
  if (log) await saveUssdLog(log);
  return reply;
}

export async function simulatorInbox(phone: string) {
  return (await recentDemoSms())
    .filter((m) => m.to === phone)
    .slice(0, 10)
    .map((m) => ({ body: m.body, at: m.at }));
}
