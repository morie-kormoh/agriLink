import { afterEach, describe, expect, it, vi } from "vitest";
import { signRequest, verifySignature } from "@agrilink/ussd-menu/sign";
import { type AppDeps, buildApp } from "./app";
import { type AgriLinkClient, httpClient } from "./client";
import { memoryStore } from "./store";

const ME = {
  registered: true,
  blocked: false,
  name: "Aminata Sesay",
  locale: "en",
  pinSet: true,
  roles: ["FARMER"],
  agrilinkId: "AP-BOM-000123",
  coop: null,
  wallet: null,
};

function setup(over: Partial<AppDeps> = {}) {
  const client = {
    call: vi.fn(async (action: string) => (action === "me" ? { ...ME } : null)),
    log: vi.fn(async () => {}),
    inboundSms: vi.fn(async () => ({ handledAs: "KEYWORD_BAL" })),
  };
  const app = buildApp({
    client: client as unknown as AgriLinkClient,
    store: memoryStore(),
    secret: "test",
    logLevel: "silent",
    ...over,
  });
  const post = (url: string, fields: Record<string, string>) =>
    app.inject({
      method: "POST",
      url,
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams(fields).toString(),
    });
  const dial = (text: string, url = "/ussd/callback") =>
    post(url, { sessionId: "abc", serviceCode: "*789#", phoneNumber: "+23277100001", text });
  return { app, client, post, dial };
}

describe("gateway", () => {
  it("answers health checks", async () => {
    const res = await setup({ webhookSecret: "s3cret" }).app.inject({ url: "/health" });
    expect(res.json()).toMatchObject({ status: "ok" });
  });

  it("runs the menus on the aggregator's form fields and logs the session", async () => {
    const { app, client, dial } = setup();
    const res = await dial("");
    expect(res.headers["content-type"]).toContain("text/plain");
    expect(res.body).toMatch(/^CON SaloneFarm: Aminata/);
    expect((await dial("4")).body).toContain("Add expense");
    expect((await dial("4*1")).body).toContain("Transport");
    await app.close(); // sends the waiting logs
    // One log with all steps, not one per screen.
    expect(client.log).toHaveBeenCalledTimes(1);
    expect(client.log).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: "abc", phone: "+23277100001", lastState: "EXPENSE" }),
    );
  });

  it("refuses calls without the secret, and unreadable numbers", async () => {
    const { client, dial, post } = setup({ webhookSecret: "s3cret" });
    expect((await dial("")).statusCode).toBe(401);
    expect((await dial("", "/ussd/callback?secret=wrong")).statusCode).toBe(401);
    expect(client.call).not.toHaveBeenCalled();
    expect((await dial("", "/ussd/callback?secret=s3cret")).body).toMatch(/^CON/);
    const bad = await post("/ussd/callback?secret=s3cret", { sessionId: "x", phoneNumber: "12" });
    expect(bad.body).toMatch(/^END Sorry/);
  });

  it("still answers when the session store is down", async () => {
    const down = { ...memoryStore(), get: () => Promise.reject(new Error("redis")) };
    expect((await setup({ store: down }).dial("")).body).toMatch(/^END SaloneFarm has a problem/);
  });

  it("passes SMS on, with the aggregator's id", async () => {
    const { client, post } = setup();
    const res = await post("/sms/inbound", { from: "+23277100001", text: "BAL", id: "m1" });
    expect(res.json()).toEqual({ handledAs: "KEYWORD_BAL" });
    expect(client.inboundSms).toHaveBeenCalledWith({
      from: "+23277100001",
      to: null,
      text: "BAL",
      providerRef: "m1",
    });
    expect((await post("/sms/inbound", { from: "MTN", text: "ad" })).statusCode).toBe(422);
  });
});

describe("internal API client", () => {
  afterEach(() => vi.unstubAllGlobals());
  const ctx = { phone: "+23277100001", role: "FARMER", locale: "en" } as const;

  it("signs calls and tells a refusal from a fault", async () => {
    let answer = Response.json({ data: { ok: true, locked: false, remaining: 0 } });
    const fetch = vi.fn(async (_url: URL, _init: RequestInit) => answer);
    vi.stubGlobal("fetch", fetch);
    const api = httpClient("http://web.test", "token");
    expect(await api.call("verifyPin", ctx, { pin: "2580" })).toMatchObject({ ok: true });
    const [url, init] = fetch.mock.calls[0]!;
    const h = init.headers as Record<string, string>;
    expect(url.pathname).toBe("/api/internal/ussd/verifyPin");
    expect(
      verifySignature("token", {
        timestamp: h["x-agrilink-timestamp"]!,
        signature: h["x-agrilink-signature"]!,
        path: url.pathname,
        body: String(init.body),
      }),
    ).toBe(true);
    expect(signRequest("a", "1", "/", "")).not.toBe(signRequest("b", "1", "/", ""));

    answer = Response.json({ refused: { code: "CONFLICT", message: "Offer closed." } });
    await expect(api.call("voucherSms", ctx, {})).rejects.toMatchObject({
      name: "ChannelError",
      code: "CONFLICT",
    });
    answer = Response.json({ error: "x" }, { status: 401 });
    const fault = api.call("verifyPin", ctx, { pin: "2580" });
    await expect(fault).rejects.not.toMatchObject({ name: "ChannelError" });
    await expect(fault).rejects.not.toThrow(/2580/);
  });
});
