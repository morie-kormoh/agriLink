import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import type { Role } from "@agrilink/db";
import type { Actor } from "@agrilink/validation/permissions";
import { getSessionUser, listContexts } from "../auth/actor";
import { AppError } from "../errors";

/**
 * Who is shopping in SaloneFarm Market. Unlike the portals, the market needs only a session, not a
 * chosen workspace: any signed-in person can buy. When their active workspace is an agro-dealer,
 * they may also buy for their shop.
 */
export interface MarketUser {
  userId: string;
  name: string | null;
  phone: string;
  locale: string;
  role: Role;
  orgId: string | null;
  orgName: string | null;
  /** Agro-dealer workspace: may buy for the organisation. */
  canBuyForOrg: boolean;
}

export const GUEST_CART_COOKIE = "agrilink_cart";

export const getMarketUser = cache(async (): Promise<MarketUser | null> => {
  const su = await getSessionUser();
  if (!su) return null;
  const contexts = await listContexts(su.user.id);
  const active =
    contexts.find((c) => c.role === su.session.activeRole && c.orgId === su.session.activeOrgId) ??
    (contexts.length === 1 ? contexts[0] : null);
  return {
    userId: su.user.id,
    name: su.user.name,
    phone: su.user.phone,
    locale: su.user.locale,
    role: active?.role ?? "CUSTOMER",
    orgId: active?.orgId ?? null,
    orgName: active?.orgName ?? null,
    canBuyForOrg: active?.role === "AGRO_DEALER" && !!active.orgId,
  };
});

export async function requireMarketUser(): Promise<MarketUser> {
  const u = await getMarketUser();
  if (!u) throw new AppError("UNAUTHENTICATED", "Sign in to continue.", "market.errors.signIn");
  return u;
}

export function marketActor(u: MarketUser): Actor {
  return { userId: u.userId, role: u.role, orgId: u.orgId };
}

/** The cart owner: the signed-in user, or the visitor's guest cart cookie. */
export type CartOwner = { userId: string } | { guestToken: string };

export async function currentCartOwner(create = false): Promise<CartOwner | null> {
  const u = await getMarketUser();
  if (u) return { userId: u.userId };
  const jar = await cookies();
  const token = jar.get(GUEST_CART_COOKIE)?.value;
  if (token && /^[A-Za-z0-9_-]{20,64}$/.test(token)) return { guestToken: token };
  if (!create) return null;
  const fresh = crypto.randomUUID().replace(/-/g, "");
  jar.set(GUEST_CART_COOKIE, fresh, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30,
  });
  return { guestToken: fresh };
}

/** MarketUser for API calls authenticated with a workspace (mobile app). */
export function marketUserFromCurrent(current: {
  actor: Actor;
  user: { id: string; name: string | null; phone: string; locale: string };
  context: { orgName: string | null };
}): MarketUser {
  return {
    userId: current.user.id,
    name: current.user.name,
    phone: current.user.phone,
    locale: current.user.locale,
    role: current.actor.role,
    orgId: current.actor.orgId,
    orgName: current.context.orgName,
    canBuyForOrg: current.actor.role === "AGRO_DEALER" && !!current.actor.orgId,
  };
}
