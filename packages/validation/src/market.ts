import { z } from "zod";
import { moneyLe } from "./money";
import { phoneSL } from "./phone";

/** SaloneFarm Market (module 14) inputs. Shared by forms, server actions and the API. */

const qty = z.union([z.string(), z.number()]).transform((v, ctx) => {
  const n = Number(typeof v === "string" ? v.replace(/[,\s]/g, "") : v);
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) {
    ctx.addIssue({ code: "custom", message: "Enter a quantity above 0" });
    return z.NEVER;
  }
  return Math.round(n * 100) / 100;
});

const slugText = (max: number) => z.string().trim().min(2).max(max);

export const shopSchema = z.object({
  displayName: slugText(80),
  about: z.string().trim().max(600).optional().nullable(),
  districtId: z.string().min(1),
  pickupAddress: z.string().trim().min(3).max(200),
  pickupHours: z.string().trim().max(80).optional().nullable(),
  phone: phoneSL,
  deliversTo: z.array(z.string().min(1)).max(16).default([]),
  deliveryFeeLe: moneyLe.optional().nullable(),
  acceptsCash: z.boolean().default(true),
});
export type ShopInput = z.input<typeof shopSchema>;

export const productSchema = z.object({
  categoryId: z.string().min(1),
  title: slugText(100),
  description: z.string().trim().max(1500).optional().nullable(),
  unit: z.string().trim().min(1).max(30),
  priceLe: moneyLe.refine((v) => Number(v) > 0, "Price must be above 0"),
  minOrderQty: qty.default(1),
  stepQty: qty.default(1),
  cropId: z.string().optional().nullable(),
  grade: z.string().trim().max(30).optional().nullable(),
  dealerItemId: z.string().optional().nullable(),
});
export type ProductInput = z.input<typeof productSchema>;

export const stockFromBatchSchema = z.object({
  productId: z.string().min(1),
  batchId: z.string().min(1),
  qty,
});

export const stockAdjustSchema = z.object({
  productId: z.string().min(1),
  type: z.enum(["RESTOCK", "ADJUST"]),
  /** RESTOCK: positive. ADJUST: may be negative (damaged, lost). */
  qty: z.coerce.number().refine((n) => n !== 0 && Math.abs(n) <= 1_000_000, "Enter a quantity"),
  note: z.string().trim().max(200).optional().nullable(),
});

/** Agro-dealer: put produce from a completed co-op order on sale in the dealer's own shop. */
export const restockFromOrderSchema = z.object({
  orderRef: z.string().min(1),
  itemId: z.string().min(1),
  priceLe: moneyLe.refine((v) => Number(v) > 0, "Price must be above 0"),
});

export const marketAddressSchema = z.object({
  districtId: z.string().min(1, "Choose a district."),
  address: z.string().trim().min(5, "Enter the delivery address.").max(300),
});

export const cartItemSchema = z.object({
  productId: z.string().min(1),
  qty,
});

export const checkoutSellerChoice = z.object({
  sellerId: z.string().min(1),
  fulfilment: z.enum(["PICKUP", "DELIVERY"]),
  payMethod: z.enum(["TENKIPAY", "CASH_ON_PICKUP"]),
  deliveryDistrictId: z.string().optional().nullable(),
  deliveryAddress: z.string().trim().max(200).optional().nullable(),
});

export const checkoutSchema = z.object({
  idempotencyKey: z.string().regex(/^[A-Za-z0-9._:-]{8,100}$/),
  customerName: z.string().trim().min(2).max(80),
  customerPhone: phoneSL,
  buyForOrg: z.boolean().default(false),
  sellers: z.array(checkoutSellerChoice).min(1).max(20),
});
export type CheckoutInput = z.input<typeof checkoutSchema>;

export const pickupCodeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
});

export const reasonSchema = z.object({ reason: z.string().trim().min(3).max(200) });

export const productSearchSchema = z.object({
  q: z.string().trim().max(80).optional(),
  category: z.string().max(40).optional(),
  district: z.string().max(40).optional(),
  sellerKind: z.enum(["COOPERATIVE", "AGRO_DEALER"]).optional(),
  delivery: z.coerce.boolean().optional(),
  inStock: z.coerce.boolean().optional(),
  minPrice: z.coerce.number().min(0).max(100_000_000).optional(),
  maxPrice: z.coerce.number().min(0).max(100_000_000).optional(),
  sort: z.enum(["new", "popular", "price_asc", "price_desc"]).default("new"),
  page: z.coerce.number().int().min(1).max(500).default(1),
});
export type ProductSearch = z.input<typeof productSearchSchema>;

/**
 * The search from a page URL. Unlike the API, a page never fails on a value it doesn't know
 * (an old link, a blank price field): that filter is just left out.
 */
export function searchFromParams(
  params: Record<string, string | string[] | undefined>,
  fixed: Partial<ProductSearch> = {},
): ProductSearch {
  const shape = productSearchSchema.shape;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(shape) as (keyof typeof shape)[]) {
    const raw = params[key];
    if (typeof raw !== "string" || !raw.trim()) continue;
    if ((key === "delivery" || key === "inStock") && raw !== "true") continue;
    const parsed = shape[key].safeParse(key === "q" ? raw.slice(0, 80) : raw);
    if (parsed.success) out[key] = parsed.data;
  }
  return { ...out, ...fixed } as ProductSearch;
}
