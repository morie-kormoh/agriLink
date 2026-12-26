import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ExternalLinkIcon, PackageIcon, PlusIcon, StoreIcon } from "lucide-react";
import { prisma } from "@agrilink/db";
import { Button } from "@agrilink/ui/components/button";
import { EmptyState, PageHeader, StatStrip, StatusBadge } from "@agrilink/ui/components/blocks";
import { cn } from "@agrilink/ui/lib/utils";
import { formatLe, formatSlPhone } from "@agrilink/validation";
import { hasPermission } from "@agrilink/validation/permissions";
import { OrderStatusBadge } from "@/components/market/order-status";
import { ProductPhoto, ProvenanceTag } from "@/components/market/product-card";
import { PaymentAccountSection } from "@/components/payments/payment-account";
import { requirePortal } from "@/server/auth/actor";
import { AppError } from "@/server/errors";
import {
  SELLER_TABS,
  type SellerTab,
  getSellerOrder,
  listSellerOrders,
  sellerOverview,
} from "@/server/market/orders";
import { getShopProduct, listCategories, listShopProducts } from "@/server/market/products";
import { shopFor } from "@/server/market/sellers";
import { batchesForProduct } from "@/server/market/stock";
import {
  AdjustStockForm,
  PhotoManager,
  ProductForm,
  ProductStatusButtons,
  SellerOrderActions,
  ShopForm,
  StockFromBatchForm,
} from "./seller-client";
import { ShopImages } from "./shop-images";

/**
 * Seller side of SaloneFarm Market (module 14 §9.3), shared by the co-op (/coop/market) and
 * agro-dealer (/dealer/market) portals. These pages use the normal portal layout plus a sub-navbar.
 */
export type SellerPrefix = "/coop" | "/dealer";

async function ctx(prefix: SellerPrefix) {
  const current = await requirePortal(prefix);
  const { actor } = current;
  const shop = await shopFor(actor);
  return {
    actor,
    shop,
    base: `${prefix}/market`,
    canEdit: hasPermission(actor.role, "market.product.edit"),
    canManageShop: hasPermission(actor.role, "market.shop.manage"),
  };
}

export async function SellerNav({ prefix, active }: { prefix: SellerPrefix; active: string }) {
  const t = await getTranslations("market.seller");
  const { shop, base, canManageShop } = await ctx(prefix);
  const counts = shop
    ? await prisma.marketOrder.count({
        where: { sellerId: shop.id, status: { in: ["PAID", "PLACED"] } },
      })
    : 0;
  const items = [
    { key: "overview", href: base, label: t("navOverview") },
    { key: "products", href: `${base}/products`, label: t("navProducts") },
    {
      key: "orders",
      href: `${base}/orders`,
      label: counts ? t("navOrdersCount", { count: counts }) : t("navOrders"),
    },
    { key: "stock", href: `${base}/stock`, label: t("navStock") },
    ...(canManageShop ? [{ key: "setup", href: `${base}/setup`, label: t("navSetup") }] : []),
  ];
  return (
    <nav
      aria-label={t("navLabel")}
      className="-mx-4 mb-6 overflow-x-auto border-b px-4 md:mx-0 md:px-0"
    >
      <ul className="flex min-w-max items-center gap-1">
        {items.map((i) => (
          <li key={i.key}>
            <Link
              href={i.href}
              aria-current={active === i.key ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center border-b-2 px-3 text-sm font-semibold",
                active === i.key
                  ? "border-primary text-ink"
                  : "text-slate hover:text-ink border-transparent",
              )}
            >
              {i.label}
            </Link>
          </li>
        ))}
        {shop?.status === "ACTIVE" ? (
          <li className="ml-auto">
            <Link
              href={`/market/s/${shop.slug}`}
              className="text-primary inline-flex min-h-11 items-center gap-1.5 px-3 text-sm font-semibold"
              target="_blank"
            >
              <ExternalLinkIcon className="size-4" aria-hidden /> {t("viewShop")}
            </Link>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}

async function ShopStatus({ status, reason }: { status: string; reason?: string | null }) {
  const t = await getTranslations("market.seller");
  const tone = status === "ACTIVE" ? "success" : status === "PENDING" ? "warning" : "destructive";
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <StatusBadge tone={tone}>{t(`shop_${status}`)}</StatusBadge>
      {reason ? <span className="text-slate text-sm">{reason}</span> : null}
    </span>
  );
}

async function NoShop({ base, canManageShop }: { base: string; canManageShop: boolean }) {
  const t = await getTranslations("market.seller");
  return (
    <EmptyState
      icon={StoreIcon}
      title={t("noShop")}
      description={canManageShop ? t("noShopHint") : t("noShopStaff")}
      action={
        canManageShop ? (
          <Button asChild>
            <Link href={`${base}/setup`}>{t("openShop")}</Link>
          </Button>
        ) : undefined
      }
    />
  );
}

export async function SellerOverviewPage({ prefix }: { prefix: SellerPrefix }) {
  const t = await getTranslations("market.seller");
  const { actor, shop, base, canManageShop } = await ctx(prefix);
  return (
    <>
      <PageHeader
        title={t("marketTitle")}
        description={t("marketSubtitle")}
        actions={shop ? <ShopStatus status={shop.status} reason={shop.statusReason} /> : null}
      />
      <SellerNav prefix={prefix} active="overview" />
      {!shop ? (
        <NoShop base={base} canManageShop={canManageShop} />
      ) : (
        <OverviewBody actor={actor} base={base} />
      )}
    </>
  );
}

async function OverviewBody({
  actor,
  base,
}: {
  actor: Parameters<typeof sellerOverview>[0];
  base: string;
}) {
  const t = await getTranslations("market.seller");
  const o = await sellerOverview(actor);
  if (!o) return null;
  return (
    <div className="space-y-6">
      {o.shop.status === "PENDING" ? (
        <p className="bg-gold/15 text-ink rounded-xl p-4">{t("pendingNote")}</p>
      ) : null}
      <StatStrip
        items={[
          { label: t("ordersWaiting"), value: o.waiting, tone: o.waiting ? "danger" : undefined },
          { label: t("ordersInProgress"), value: o.toPrepare },
          {
            label: t("salesWeek"),
            value: formatLe(o.weekSalesLe),
            hint: t("ordersCount", { count: o.weekOrders }),
            tone: "good",
          },
          { label: t("activeProducts"), value: o.activeProducts },
        ]}
      />
      {o.refunds.length ? (
        <section className="bg-kola/10 space-y-2 rounded-xl p-4">
          <h2 className="text-ink font-semibold">{t("refundsDue")}</h2>
          <ul className="space-y-1 text-sm">
            {o.refunds.map((r) => (
              <li key={r.ref}>
                <Link
                  href={`${base}/orders/${r.ref}`}
                  className="font-mono font-semibold underline"
                >
                  {r.ref}
                </Link>{" "}
                · {formatLe(r.totalLe)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="bg-card space-y-3 rounded-xl border p-5">
        <h2 className="text-ink font-semibold">{t("lowStock")}</h2>
        {o.lowStock.length ? (
          <ul className="divide-y text-sm">
            {o.lowStock.map((p) => (
              <li key={p.id} className="flex justify-between py-2">
                <Link href={`${base}/products/${p.id}`} className="hover:underline">
                  {p.title}
                </Link>
                <span className="tabular-nums">
                  {p.stockQty.toString()} {p.unit}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate text-sm">{t("stockOk")}</p>
        )}
      </section>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link href={`${base}/orders`}>{t("navOrders")}</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href={`${base}/products/new`}>
            <PlusIcon /> {t("newProduct")}
          </Link>
        </Button>
      </div>
    </div>
  );
}

export async function SellerSetupPage({ prefix }: { prefix: SellerPrefix }) {
  const t = await getTranslations("market.seller");
  const { actor, shop, base, canManageShop } = await ctx(prefix);
  if (!canManageShop) redirect(base);
  const [districts, org] = await Promise.all([
    prisma.district.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.organization.findUnique({
      where: { id: actor.orgId ?? "" },
      include: { agroDealer: true },
    }),
  ]);
  const dealerNotVerified = org?.type === "AGRO_DEALER" && !org.agroDealer?.verified;
  return (
    <>
      <PageHeader
        title={shop ? t("shopSettings") : t("openShop")}
        actions={shop ? <ShopStatus status={shop.status} reason={shop.statusReason} /> : null}
      />
      <SellerNav prefix={prefix} active="setup" />
      <div className="space-y-6">
        {dealerNotVerified ? (
          <p className="bg-gold/15 text-ink rounded-xl p-4">
            {t("dealerVerifyFirst")}{" "}
            <Link href="/dealer/profile" className="font-semibold underline">
              {t("shopProfileLink")}
            </Link>
          </p>
        ) : (
          <>
            {shop ? (
              <section className="bg-card space-y-4 rounded-xl border p-5">
                <h2 className="font-display text-ink text-xl font-semibold">{t("shopImages")}</h2>
                <ShopImages shop={shop} />
              </section>
            ) : null}
            <section className="bg-card rounded-xl border p-5">
              <ShopForm
                isNew={!shop}
                districts={districts}
                initial={{
                  displayName: shop?.displayName ?? org?.name ?? "",
                  about: shop?.about ?? "",
                  districtId:
                    shop?.districtId ??
                    org?.districtId ??
                    org?.agroDealer?.districtId ??
                    districts[0]?.id ??
                    "",
                  pickupAddress: shop?.pickupAddress ?? "",
                  pickupHours: shop?.pickupHours ?? "",
                  phone: shop
                    ? formatSlPhone(shop.phone)
                    : org?.phone
                      ? formatSlPhone(org.phone)
                      : "",
                  deliversTo: shop?.deliversTo ?? [],
                  deliveryFeeLe: shop?.deliveryFeeLe?.toFixed(2) ?? "",
                  acceptsCash: shop?.acceptsCash ?? true,
                }}
              />
            </section>
          </>
        )}
        <section className="space-y-2">
          <h2 className="font-display text-ink text-xl font-semibold">{t("mobileMoneyTitle")}</h2>
          <p className="text-slate max-w-prose text-sm">{t("mobileMoneyBody")}</p>
          <PaymentAccountSection actor={actor} />
        </section>
      </div>
    </>
  );
}

const PRODUCT_TONE = {
  ACTIVE: "success",
  DRAFT: "muted",
  PAUSED: "warning",
  ARCHIVED: "muted",
} as const;

export async function SellerProductsPage({ prefix }: { prefix: SellerPrefix }) {
  const t = await getTranslations("market.seller");
  const tc = await getTranslations("market");
  const { actor, shop, base, canEdit, canManageShop } = await ctx(prefix);
  return (
    <>
      <PageHeader
        title={t("navProducts")}
        actions={
          shop && canEdit ? (
            <Button asChild>
              <Link href={`${base}/products/new`}>
                <PlusIcon /> {t("newProduct")}
              </Link>
            </Button>
          ) : null
        }
      />
      <SellerNav prefix={prefix} active="products" />
      {!shop ? (
        <NoShop base={base} canManageShop={canManageShop} />
      ) : (
        <ProductsTable actor={actor} base={base} t={t} tc={tc} />
      )}
    </>
  );
}

async function ProductsTable({
  actor,
  base,
  t,
  tc,
}: {
  actor: Parameters<typeof listShopProducts>[0];
  base: string;
  t: Awaited<ReturnType<typeof getTranslations>>;
  tc: Awaited<ReturnType<typeof getTranslations>>;
}) {
  const products = await listShopProducts(actor);
  if (!products.length)
    return (
      <EmptyState icon={PackageIcon} title={t("noProducts")} description={t("noProductsHint")} />
    );
  return (
    <div className="bg-card overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead className="text-slate border-b text-left">
          <tr>
            <th className="px-4 py-3 font-semibold">{t("product")}</th>
            <th className="px-4 py-3 font-semibold">{t("price")}</th>
            <th className="px-4 py-3 text-right font-semibold">{t("inStock")}</th>
            <th className="px-4 py-3 text-right font-semibold">{t("held")}</th>
            <th className="px-4 py-3 font-semibold">{t("statusCol")}</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {products.map((p) => (
            <tr key={p.id}>
              <td className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <ProductPhoto
                    id={p.id}
                    photoCount={p.photoCount}
                    icon={p.category.icon}
                    title=""
                    className="size-11 shrink-0 rounded-lg"
                  />
                  <div>
                    <Link
                      href={`${base}/products/${p.id}`}
                      className="text-ink font-semibold hover:underline"
                    >
                      {p.title}
                    </Link>
                    <span className="text-slate block text-xs">
                      {tc(`cat.${p.category.nameKey}`)}
                    </span>
                  </div>
                </div>
              </td>
              <td className="px-4 py-3 tabular-nums">
                {formatLe(p.priceLe)} / {p.unit}
              </td>
              <td className="px-4 py-3 text-right tabular-nums">{p.stockQty.toString()}</td>
              <td className="px-4 py-3 text-right tabular-nums">{p.heldQty.toString()}</td>
              <td className="px-4 py-3">
                <StatusBadge tone={PRODUCT_TONE[p.status]}>{t(`p_${p.status}`)}</StatusBadge>
                {p.hiddenReason ? (
                  <span className="text-kola block text-xs">{t("hiddenBy")}</span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function productFormData(actor: Parameters<typeof listShopProducts>[0]) {
  const tc = await getTranslations("market");
  const [categories, crops, dealer] = await Promise.all([
    listCategories(),
    prisma.crop.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    actor.orgId
      ? prisma.agroDealer.findUnique({
          where: { orgId: actor.orgId },
          include: { catalogue: { where: { active: true } } },
        })
      : null,
  ]);
  return {
    categories: categories.map((c) => ({
      id: c.id,
      label: tc(`cat.${c.nameKey}`),
      kind: c.kind,
      restricted: c.restricted,
    })),
    crops,
    dealerItems: (dealer?.catalogue ?? []).map((i) => ({
      id: i.id,
      name: i.name,
      unit: i.unit,
      unitPriceLe: i.unitPriceLe.toFixed(2),
      category: i.category,
    })),
  };
}

export async function SellerNewProductPage({ prefix }: { prefix: SellerPrefix }) {
  const t = await getTranslations("market.seller");
  const { actor, shop, base, canEdit } = await ctx(prefix);
  if (!shop || !canEdit) redirect(`${base}/products`);
  const data = await productFormData(actor);
  const first = data.categories.find((c) => shop.kind === "AGRO_DEALER" || c.kind === "PRODUCE");
  return (
    <>
      <PageHeader title={t("newProduct")} description={t("newProductHint")} />
      <SellerNav prefix={prefix} active="products" />
      <section className="bg-card rounded-xl border p-5">
        <ProductForm
          {...data}
          sellerKind={shop.kind}
          basePath={base}
          initial={{
            categoryId: first?.id ?? "",
            title: "",
            description: "",
            unit: shop.kind === "COOPERATIVE" ? "bag (50 kg)" : "bag",
            unitSizeKg: shop.kind === "COOPERATIVE" ? "50" : "",
            priceLe: "",
            minOrderQty: "1",
            stepQty: "1",
            cropId: "",
            grade: "",
            dealerItemId: "",
          }}
        />
      </section>
    </>
  );
}

export async function SellerProductPage({ prefix, id }: { prefix: SellerPrefix; id: string }) {
  const t = await getTranslations("market.seller");
  const { actor, shop, base, canEdit } = await ctx(prefix);
  if (!shop) redirect(base);
  let detail;
  try {
    detail = await getShopProduct(actor, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const { product: p, moves } = detail;
  const data = await productFormData(actor);
  const batches =
    shop.kind === "COOPERATIVE"
      ? (await batchesForProduct(actor, p.id)).map((b) => ({
          id: b.id,
          ref: b.ref,
          availableKg: b.availableKg.toFixed(0),
        }))
      : [];
  return (
    <>
      <PageHeader
        title={p.title}
        description={`${formatLe(p.priceLe)} / ${p.unit} · ${t("stockLine", { stock: p.stockQty.toString(), held: p.heldQty.toString(), unit: p.unit })}`}
        actions={
          canEdit ? (
            <ProductStatusButtons id={p.id} status={p.status} hidden={!!p.hiddenReason} />
          ) : null
        }
      />
      <SellerNav prefix={prefix} active="products" />
      <div className="space-y-6">
        {p.hiddenReason ? (
          <p className="bg-kola/10 text-ink rounded-xl p-4">
            {t("hiddenNote", { reason: p.hiddenReason })}
          </p>
        ) : null}
        {p.status === "DRAFT" ? (
          <p className="bg-gold/15 text-ink rounded-xl p-4">{t("draftNote")}</p>
        ) : null}
        {p.kind === "PRODUCE" ? <ProvenanceTag source={p.sourceSummary} /> : null}
        <section className="bg-card space-y-4 rounded-xl border p-5">
          <h2 className="font-display text-ink text-xl font-semibold">{t("stock")}</h2>
          {shop.kind === "COOPERATIVE" ? (
            p.cropId && p.unitSizeKg ? (
              <StockFromBatchForm
                productId={p.id}
                unit={p.unit}
                unitSizeKg={Number(p.unitSizeKg)}
                batches={batches}
              />
            ) : (
              <p className="text-slate text-sm">{t("setCropFirst")}</p>
            )
          ) : null}
          <AdjustStockForm productId={p.id} canRestock={shop.kind === "AGRO_DEALER"} />
          {moves.length ? (
            <details>
              <summary className="text-primary cursor-pointer text-sm font-semibold">
                {t("stockHistory")}
              </summary>
              <ul className="mt-2 divide-y text-sm">
                {moves.map((m) => (
                  <li key={m.id} className="flex justify-between gap-3 py-1.5">
                    <span>
                      {t(`move_${m.type}`)}
                      {m.note ? <span className="text-slate"> · {m.note}</span> : null}
                    </span>
                    <span className="tabular-nums">
                      {m.qty.gt(0) ? `+${m.qty.toString()}` : m.qty.toString()}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>
        {canEdit ? (
          <>
            <section className="bg-card space-y-4 rounded-xl border p-5">
              <h2 className="font-display text-ink text-xl font-semibold">{t("photos")}</h2>
              <PhotoManager id={p.id} photoCount={p.photoCount} version={p.updatedAt.getTime()} />
            </section>
            <section className="bg-card space-y-4 rounded-xl border p-5">
              <h2 className="font-display text-ink text-xl font-semibold">{t("details")}</h2>
              <ProductForm
                id={p.id}
                {...data}
                sellerKind={shop.kind}
                basePath={base}
                initial={{
                  categoryId: p.categoryId,
                  title: p.title,
                  description: p.description ?? "",
                  unit: p.unit,
                  unitSizeKg: p.unitSizeKg?.toString() ?? "",
                  priceLe: p.priceLe.toFixed(2),
                  minOrderQty: p.minOrderQty.toString(),
                  stepQty: p.stepQty.toString(),
                  cropId: p.cropId ?? "",
                  grade: p.grade ?? "",
                  dealerItemId: p.dealerItemId ?? "",
                }}
              />
            </section>
          </>
        ) : null}
      </div>
    </>
  );
}

export async function SellerStockPage({ prefix }: { prefix: SellerPrefix }) {
  const t = await getTranslations("market.seller");
  const { actor, shop, base, canManageShop } = await ctx(prefix);
  if (!shop) {
    return (
      <>
        <PageHeader title={t("navStock")} />
        <SellerNav prefix={prefix} active="stock" />
        <NoShop base={base} canManageShop={canManageShop} />
      </>
    );
  }
  const products = await listShopProducts(actor);
  const withBatches = await Promise.all(
    products.map(async (p) => ({
      p,
      batches:
        shop.kind === "COOPERATIVE" && p.cropId && p.unitSizeKg
          ? (await batchesForProduct(actor, p.id)).map((b) => ({
              id: b.id,
              ref: b.ref,
              availableKg: b.availableKg.toFixed(0),
            }))
          : [],
    })),
  );
  return (
    <>
      <PageHeader
        title={t("navStock")}
        description={shop.kind === "COOPERATIVE" ? t("stockCoopHint") : t("stockDealerHint")}
      />
      <SellerNav prefix={prefix} active="stock" />
      {products.length ? (
        <ul className="space-y-4">
          {withBatches.map(({ p, batches }) => (
            <li key={p.id} className="bg-card space-y-3 rounded-xl border p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Link
                  href={`${base}/products/${p.id}`}
                  className="text-ink font-semibold hover:underline"
                >
                  {p.title}
                </Link>
                <span className="text-slate text-sm tabular-nums">
                  {t("stockLine", {
                    stock: p.stockQty.toString(),
                    held: p.heldQty.toString(),
                    unit: p.unit,
                  })}
                </span>
              </div>
              {shop.kind === "COOPERATIVE" && p.cropId && p.unitSizeKg ? (
                <StockFromBatchForm
                  productId={p.id}
                  unit={p.unit}
                  unitSizeKg={Number(p.unitSizeKg)}
                  batches={batches}
                />
              ) : null}
              <AdjustStockForm productId={p.id} canRestock={shop.kind === "AGRO_DEALER"} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={PackageIcon} title={t("noProducts")} description={t("noProductsHint")} />
      )}
    </>
  );
}

export async function SellerOrdersPage({
  prefix,
  tab,
}: {
  prefix: SellerPrefix;
  tab: string | undefined;
}) {
  const t = await getTranslations("market.seller");
  const { actor, shop, base, canManageShop } = await ctx(prefix);
  const current = (tab && tab in SELLER_TABS ? tab : "new") as SellerTab;
  if (!shop) {
    return (
      <>
        <PageHeader title={t("navOrders")} />
        <SellerNav prefix={prefix} active="orders" />
        <NoShop base={base} canManageShop={canManageShop} />
      </>
    );
  }
  const { orders, tabCounts } = await listSellerOrders(actor, current);
  return (
    <>
      <PageHeader title={t("navOrders")} />
      <SellerNav prefix={prefix} active="orders" />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label={t("orderTabs")}>
        {(Object.keys(SELLER_TABS) as SellerTab[]).map((k) => (
          <Link
            key={k}
            role="tab"
            aria-selected={k === current}
            href={`${base}/orders?tab=${k}`}
            className={cn(
              "inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold",
              k === current
                ? "bg-indigo border-indigo text-white"
                : "bg-card text-slate hover:text-ink",
            )}
          >
            {t(`tab_${k}`)}
            <span className="tabular-nums opacity-75">{tabCounts[k]}</span>
          </Link>
        ))}
      </div>
      {orders.length ? (
        <ul className="bg-card divide-y rounded-xl border">
          {orders.map((o) => (
            <li key={o.id}>
              <Link
                href={`${base}/orders/${o.ref}`}
                className="hover:bg-secondary/50 flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3"
              >
                <span className="min-w-0 flex-1">
                  <span className="text-ink block font-semibold">
                    <span className="font-mono">{o.ref}</span> · {o.customerName}
                  </span>
                  <span className="text-slate block truncate text-sm">
                    {o.items.map((i) => `${i.qty.toString()} ${i.unit} ${i.title}`).join(", ")}
                  </span>
                </span>
                <span className="text-slate text-sm">{t(`f_${o.fulfilment}`)}</span>
                <span className="font-semibold tabular-nums">{formatLe(o.totalLe)}</span>
                <OrderStatusBadge status={o.status} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={PackageIcon} title={t("noOrdersTab")} />
      )}
    </>
  );
}

export async function SellerOrderPage({
  prefix,
  orderRef,
}: {
  prefix: SellerPrefix;
  orderRef: string;
}) {
  const t = await getTranslations("market.seller");
  const tm = await getTranslations("market");
  const { actor, base } = await ctx(prefix);
  let o;
  try {
    o = await getSellerOrder(actor, orderRef);
  } catch (e) {
    if (e instanceof AppError && (e.code === "NOT_FOUND" || e.code === "FORBIDDEN")) notFound();
    throw e;
  }
  const deliveryDistrict = o.deliveryDistrictId
    ? await prisma.district.findUnique({
        where: { id: o.deliveryDistrictId },
        select: { name: true },
      })
    : null;
  const locked = !!o.codeLockedUntil && o.codeLockedUntil > new Date();
  return (
    <>
      <PageHeader
        title={<span className="font-mono">{o.ref}</span>}
        actions={<OrderStatusBadge status={o.status} />}
      />
      <SellerNav prefix={prefix} active="orders" />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <section className="bg-card space-y-4 rounded-xl border p-5">
          {o.flagged ? (
            <p className="bg-kola/10 text-ink rounded-xl p-4 font-semibold">{o.flagged}</p>
          ) : null}
          {o.status === "PENDING_PAYMENT" ? (
            <p className="bg-gold/15 text-ink rounded-xl p-4">{t("waitingPayment")}</p>
          ) : null}
          <table className="w-full text-sm">
            <caption className="sr-only">{tm("items")}</caption>
            <tbody className="divide-y">
              {o.items.map((i) => (
                <tr key={i.id}>
                  <td className="py-2">
                    <span className="text-ink font-semibold">{i.title}</span>
                    <span className="text-slate block">
                      {i.qty.toString()} {i.unit} × {formatLe(i.priceLe)}
                    </span>
                  </td>
                  <td className="py-2 text-right tabular-nums">{formatLe(i.totalLe)}</td>
                </tr>
              ))}
              {o.deliveryFeeLe.gt(0) ? (
                <tr>
                  <td className="text-slate py-2">{tm("deliveryFeeLabel")}</td>
                  <td className="py-2 text-right tabular-nums">{formatLe(o.deliveryFeeLe)}</td>
                </tr>
              ) : null}
              <tr>
                <td className="text-ink py-2 font-semibold">{tm("total")}</td>
                <td className="font-display py-2 text-right text-lg font-bold tabular-nums">
                  {formatLe(o.totalLe)}
                </td>
              </tr>
            </tbody>
          </table>
          <SellerOrderActions
            orderRef={o.ref}
            status={o.status}
            fulfilment={o.fulfilment}
            refundDue={o.status === "CANCELLED" && !!o.paidAt}
            locked={locked}
            cash={o.payMethod === "CASH_ON_PICKUP"}
          />
        </section>
        <aside className="bg-card h-fit space-y-3 rounded-xl border p-5 text-sm">
          <h2 className="text-ink font-semibold">{t("customer")}</h2>
          <p>
            {o.customerName}
            <br />
            <a href={`tel:${o.customerPhone}`} className="text-primary underline">
              {formatSlPhone(o.customerPhone)}
            </a>
          </p>
          {o.customerOrgId ? <p className="text-slate">{t("businessOrder")}</p> : null}
          <p>
            <span className="text-slate">{t("fulfilmentLabel")}: </span>
            {t(`f_${o.fulfilment}`)}
            {o.fulfilment === "DELIVERY" ? (
              <span className="block">
                {o.deliveryAddress}
                {deliveryDistrict ? `, ${deliveryDistrict.name}` : ""}
              </span>
            ) : null}
          </p>
          <p>
            <span className="text-slate">{t("paymentLabel")}: </span>
            {t(`pay_${o.payMethod}`)}
            {o.paidAt
              ? ` · ${t("paidAt", { at: o.paidAt.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) })}`
              : ""}
          </p>
          <details>
            <summary className="text-primary cursor-pointer font-semibold">{tm("history")}</summary>
            <ol className="mt-2 space-y-1 border-l-2 pl-4">
              {o.events.map((e) => (
                <li key={e.id}>
                  <span className="font-semibold">{tm(`status.${e.status}`)}</span>
                  <span className="text-slate">
                    {" "}
                    ·{" "}
                    {e.createdAt.toLocaleString("en-GB", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  {e.note ? <span className="text-slate block">{e.note}</span> : null}
                </li>
              ))}
            </ol>
          </details>
          <Link href={`${base}/orders`} className="text-primary block font-semibold">
            {t("allOrders")}
          </Link>
        </aside>
      </div>
    </>
  );
}
