import { timingSafeEqual } from "node:crypto";
import formbody from "@fastify/formbody";
import Fastify from "fastify";
import { type SessionStore, handleUssd } from "@agrilink/ussd-menu";
import type { AgriLinkClient } from "./client";
import { type GatewayAdapter, genericAdapter } from "./gateway";
import { logQueue } from "./log-queue";

export interface AppDeps {
  client: AgriLinkClient;
  store: SessionStore;
  /** Key for hashing a new PIN while it is typed twice */
  secret: string;
  /** Shared with the aggregator: ?secret=… in the callback URLs, or the X-Webhook-Secret header */
  webhookSecret?: string;
  adapter?: GatewayAdapter;
  logLevel?: string;
}

/**
 * USSD and SMS for the mobile networks (module 09). The menus are in @agrilink/ussd-menu; this
 * service receives the aggregator's calls, keeps sessions in Redis and talks to the web app.
 */
export function buildApp(deps: AppDeps) {
  const adapter = deps.adapter ?? genericAdapter;
  const app = Fastify({
    logger: {
      level: deps.logLevel ?? "info",
      // The callback URL can carry the secret; bodies (PINs) are never logged.
      serializers: {
        req: (req) => ({ method: req.method, url: req.url.split("?")[0], id: req.id }),
      },
    },
  });
  app.register(formbody);
  const logs = logQueue(
    (log) => deps.client.log(log),
    (err) => app.log.warn({ err }, "ussd log"),
  );
  app.addHook("onClose", () => logs.flush());

  app.get("/health", async () => ({
    status: "ok",
    service: "agrilink-ussd",
    time: new Date().toISOString(),
  }));

  app.addHook("preHandler", async (req, reply) => {
    if (req.routeOptions.url === "/health" || !deps.webhookSecret) return;
    const given = String(
      req.headers["x-webhook-secret"] ?? (req.query as { secret?: string }).secret ?? "",
    );
    const a = Buffer.from(given);
    const b = Buffer.from(deps.webhookSecret);
    if (a.length !== b.length || !timingSafeEqual(a, b))
      return reply.code(401).send({ error: "Invalid webhook secret." });
  });

  app.post<{ Body: Record<string, unknown> }>("/ussd/callback", async (req, reply) => {
    const call = adapter.ussd(req.body ?? {});
    let text = "END Sorry, we could not read your phone number.";
    if (call) {
      try {
        const r = await handleUssd(
          {
            api: deps.client,
            store: deps.store,
            secret: deps.secret,
            onError: (err) => req.log.error({ err }, "ussd"),
          },
          call,
        );
        text = r.reply;
        if (r.log) logs.add(r.log);
      } catch (err) {
        // For example Redis is down
        req.log.error({ err }, "ussd");
        text = "END SaloneFarm has a problem now. Please dial again in a few minutes.";
      }
    }
    const out = adapter.reply(text);
    return reply.type(out.type).send(out.body);
  });

  app.post<{ Body: Record<string, unknown> }>("/sms/inbound", async (req, reply) => {
    const sms = adapter.sms(req.body ?? {});
    if (!sms) return reply.code(422).send({ error: "from must be a Sierra Leone phone number." });
    // An error here answers 500, so the aggregator sends it again.
    return { handledAs: (await deps.client.inboundSms(sms)).handledAs };
  });

  return app;
}
