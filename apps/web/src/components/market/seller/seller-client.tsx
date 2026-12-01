"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  CheckCircle2Icon,
  ImagePlusIcon,
  Loader2Icon,
  PackageCheckIcon,
  PauseIcon,
  PlayIcon,
  SaveIcon,
  TruckIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@agrilink/ui/components/dialog";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { OtpInput } from "@agrilink/ui/components/otp-input";
import { Textarea } from "@agrilink/ui/components/textarea";
import { toast } from "@agrilink/ui/components/sonner";
import {
  addPhotoAction,
  addStockFromBatchAction,
  adjustStockAction,
  advanceOrderAction,
  completeOrderAction,
  confirmRefundAction,
  removePhotoAction,
  saveProductAction,
  saveShopAction,
  sellerCancelAction,
  setProductStatusAction,
} from "@/app/actions/market";

const selectCls = "border-input bg-card min-h-11 w-full rounded-lg border px-2";

function FieldError({ errors, name }: { errors: Record<string, string[]>; name: string }) {
  const e = errors[name];
  return e?.length ? <p className="text-kola text-sm">{e[0]}</p> : null;
}

// ---- Shop ----------------------------------------------------------------------------------------

export interface ShopValues {
  displayName: string;
  about: string;
  districtId: string;
  pickupAddress: string;
  pickupHours: string;
  phone: string;
  deliversTo: string[];
  deliveryFeeLe: string;
  acceptsCash: boolean;
}

export function ShopForm({
  initial,
  districts,
  isNew,
}: {
  initial: ShopValues;
  districts: { id: string; name: string }[];
  isNew: boolean;
}) {
  const t = useTranslations("market.seller");
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, start] = useTransition();
  const set = <K extends keyof ShopValues>(k: K, val: ShopValues[K]) =>
    setV((s) => ({ ...s, [k]: val }));
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveShopAction({
            ...v,
            about: v.about || null,
            pickupHours: v.pickupHours || null,
            deliveryFeeLe: v.deliversTo.length ? v.deliveryFeeLe || "0" : null,
          });
          if (!r.ok) {
            setErrors(r.fieldErrors ?? {});
            toast.error(r.error);
            return;
          }
          setErrors({});
          toast.success(isNew ? t("shopSubmitted") : t("saved"));
          router.refresh();
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="sname">{t("shopName")}</Label>
          <Input
            id="sname"
            value={v.displayName}
            onChange={(e) => set("displayName", e.target.value)}
          />
          <FieldError errors={errors} name="displayName" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sphone">{t("shopPhone")}</Label>
          <Input
            id="sphone"
            inputMode="tel"
            value={v.phone}
            onChange={(e) => set("phone", e.target.value)}
          />
          <FieldError errors={errors} name="phone" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="sabout">{t("about")}</Label>
        <Textarea
          id="sabout"
          value={v.about}
          onChange={(e) => set("about", e.target.value)}
          rows={3}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <div className="space-y-1.5">
          <Label htmlFor="sdist">{t("district")}</Label>
          <select
            id="sdist"
            className={selectCls}
            value={v.districtId}
            onChange={(e) => set("districtId", e.target.value)}
          >
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="saddr">{t("pickupAddress")}</Label>
          <Input
            id="saddr"
            value={v.pickupAddress}
            onChange={(e) => set("pickupAddress", e.target.value)}
          />
          <FieldError errors={errors} name="pickupAddress" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="shours">{t("pickupHours")}</Label>
        <Input
          id="shours"
          placeholder={t("pickupHoursHint")}
          value={v.pickupHours}
          onChange={(e) => set("pickupHours", e.target.value)}
        />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-ink font-semibold">{t("deliveryDistricts")}</legend>
        <p className="text-slate text-sm">{t("deliveryHint")}</p>
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
          {districts.map((d) => (
            <label key={d.id} className="flex min-h-10 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-primary size-4"
                checked={v.deliversTo.includes(d.id)}
                onChange={(e) =>
                  set(
                    "deliversTo",
                    e.target.checked
                      ? [...v.deliversTo, d.id]
                      : v.deliversTo.filter((x) => x !== d.id),
                  )
                }
              />
              {d.name}
            </label>
          ))}
        </div>
        {v.deliversTo.length ? (
          <div className="max-w-48 space-y-1.5 pt-2">
            <Label htmlFor="sfee">{t("deliveryFee")}</Label>
            <Input
              id="sfee"
              inputMode="decimal"
              value={v.deliveryFeeLe}
              onChange={(e) => set("deliveryFeeLe", e.target.value)}
            />
          </div>
        ) : null}
      </fieldset>
      <label className="flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          className="accent-primary size-5"
          checked={v.acceptsCash}
          onChange={(e) => set("acceptsCash", e.target.checked)}
        />
        {t("acceptsCash")}
      </label>
      <Button type="submit" className="min-h-11" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
        {isNew ? t("openShop") : t("save")}
      </Button>
    </form>
  );
}

// ---- Product ---------------------------------------------------------------------------------------

export interface ProductValues {
  categoryId: string;
  title: string;
  description: string;
  unit: string;
  unitSizeKg: string;
  priceLe: string;
  minOrderQty: string;
  stepQty: string;
  cropId: string;
  grade: string;
  dealerItemId: string;
}

export function ProductForm({
  id,
  initial,
  categories,
  crops,
  dealerItems,
  sellerKind,
  basePath,
}: {
  id?: string;
  initial: ProductValues;
  categories: { id: string; label: string; kind: string; restricted: boolean }[];
  crops: { id: string; name: string }[];
  dealerItems: { id: string; name: string; unit: string; unitPriceLe: string; category: string }[];
  sellerKind: "COOPERATIVE" | "AGRO_DEALER";
  basePath: string;
}) {
  const t = useTranslations("market.seller");
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [pending, start] = useTransition();
  const set = <K extends keyof ProductValues>(k: K, val: ProductValues[K]) =>
    setV((s) => ({ ...s, [k]: val }));
  const cats = categories.filter((c) => sellerKind === "AGRO_DEALER" || c.kind === "PRODUCE");
  const kind = categories.find((c) => c.id === v.categoryId)?.kind;
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveProductAction(
            {
              categoryId: v.categoryId,
              title: v.title,
              description: v.description || null,
              unit: v.unit,
              unitSizeKg: v.unitSizeKg ? Number(v.unitSizeKg) : null,
              priceLe: v.priceLe,
              minOrderQty: v.minOrderQty || 1,
              stepQty: v.stepQty || 1,
              cropId: v.cropId || null,
              grade: v.grade || null,
              dealerItemId: v.dealerItemId || null,
            },
            id,
          );
          if (!r.ok) {
            setErrors(r.fieldErrors ?? {});
            toast.error(r.error);
            return;
          }
          toast.success(t("saved"));
          if (!id) router.push(`${basePath}/products/${r.data.id}`);
          else router.refresh();
        });
      }}
    >
      {!id && sellerKind === "AGRO_DEALER" && dealerItems.length ? (
        <div className="space-y-1.5">
          <Label htmlFor="pitem">{t("fromCatalogue")}</Label>
          <select
            id="pitem"
            className={selectCls}
            value={v.dealerItemId}
            onChange={(e) => {
              const item = dealerItems.find((i) => i.id === e.target.value);
              const cat = categories.find((c) =>
                item
                  ? c.label.toLowerCase().startsWith(item.category.slice(0, 4).toLowerCase())
                  : false,
              );
              setV((s) => ({
                ...s,
                dealerItemId: e.target.value,
                ...(item
                  ? {
                      title: item.name,
                      unit: item.unit,
                      priceLe: item.unitPriceLe,
                      categoryId: cat?.id ?? s.categoryId,
                    }
                  : {}),
              }));
            }}
          >
            <option value="">{t("noCatalogueItem")}</option>
            {dealerItems.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="pcat">{t("category")}</Label>
          <select
            id="pcat"
            className={selectCls}
            value={v.categoryId}
            onChange={(e) => set("categoryId", e.target.value)}
          >
            {cats.map((c) => (
              <option
                key={c.id}
                value={c.id}
                disabled={c.restricted && sellerKind !== "AGRO_DEALER"}
              >
                {c.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ptitle">{t("title")}</Label>
          <Input id="ptitle" value={v.title} onChange={(e) => set("title", e.target.value)} />
          <FieldError errors={errors} name="title" />
        </div>
      </div>
      {kind === "PRODUCE" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pcrop">{t("crop")}</Label>
            <select
              id="pcrop"
              className={selectCls}
              value={v.cropId}
              onChange={(e) => set("cropId", e.target.value)}
            >
              <option value="">{t("chooseCrop")}</option>
              {crops.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {sellerKind === "COOPERATIVE" ? (
              <p className="text-slate text-xs">{t("cropHint")}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pgrade">{t("grade")}</Label>
            <Input
              id="pgrade"
              value={v.grade}
              onChange={(e) => set("grade", e.target.value)}
              placeholder={t("gradeHint")}
            />
          </div>
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="punit">{t("unit")}</Label>
          <Input
            id="punit"
            value={v.unit}
            onChange={(e) => set("unit", e.target.value)}
            placeholder={t("unitHint")}
          />
          <FieldError errors={errors} name="unit" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="psize">{t("unitSizeKg")}</Label>
          <Input
            id="psize"
            inputMode="decimal"
            value={v.unitSizeKg}
            onChange={(e) => set("unitSizeKg", e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pprice">{t("price")}</Label>
          <Input
            id="pprice"
            inputMode="decimal"
            value={v.priceLe}
            onChange={(e) => set("priceLe", e.target.value)}
          />
          <FieldError errors={errors} name="priceLe" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1.5">
            <Label htmlFor="pmin">{t("minQty")}</Label>
            <Input
              id="pmin"
              inputMode="decimal"
              value={v.minOrderQty}
              onChange={(e) => set("minOrderQty", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pstep">{t("stepQty")}</Label>
            <Input
              id="pstep"
              inputMode="decimal"
              value={v.stepQty}
              onChange={(e) => set("stepQty", e.target.value)}
            />
          </div>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pdesc">{t("description")}</Label>
        <Textarea
          id="pdesc"
          rows={4}
          value={v.description}
          onChange={(e) => set("description", e.target.value)}
        />
      </div>
      <Button type="submit" className="min-h-11" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
        {id ? t("save") : t("createDraft")}
      </Button>
    </form>
  );
}

/** Resize in the browser (max 1200px) and re-encode until it fits the 300 KB limit. */
async function compress(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  for (const q of [0.82, 0.7, 0.6, 0.5, 0.4]) {
    const url = canvas.toDataURL("image/jpeg", q);
    if ((url.length * 3) / 4 < 290 * 1024) return url;
  }
  throw new Error("too large");
}

export function PhotoManager({
  id,
  photoCount,
  version,
}: {
  id: string;
  photoCount: number;
  version: number;
}) {
  const t = useTranslations("market.seller");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {Array.from({ length: photoCount }, (_, i) => (
          <li key={i} className="relative">
            <img
              src={`/market/img/${id}/${i}?v=${version}`}
              alt={t("photoN", { n: i + 1 })}
              className="aspect-[4/3] w-full rounded-lg border object-cover"
            />
            <Button
              size="icon"
              variant="secondary"
              className="absolute top-1 right-1 size-9"
              aria-label={t("removePhoto", { n: i + 1 })}
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await removePhotoAction(id, i);
                  if (!r.ok) toast.error(r.error);
                  router.refresh();
                })
              }
            >
              <Trash2Icon />
            </Button>
          </li>
        ))}
      </ul>
      {photoCount < 4 ? (
        <>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              start(async () => {
                try {
                  const url = await compress(file);
                  const r = await addPhotoAction(id, url);
                  if (!r.ok) toast.error(r.error);
                  router.refresh();
                } catch {
                  toast.error(t("photoTooLarge"));
                }
              });
            }}
          />
          <Button
            variant="outline"
            className="min-h-11"
            disabled={pending}
            onClick={() => input.current?.click()}
          >
            {pending ? <Loader2Icon className="animate-spin" /> : <ImagePlusIcon />}
            {t("addPhoto")}
          </Button>
        </>
      ) : null}
    </div>
  );
}

export function ProductStatusButtons({
  id,
  status,
  hidden,
}: {
  id: string;
  status: string;
  hidden: boolean;
}) {
  const t = useTranslations("market.seller");
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (s: "ACTIVE" | "PAUSED" | "ARCHIVED") =>
    start(async () => {
      const r = await setProductStatusAction(id, s);
      if (!r.ok) toast.error(r.error);
      else toast.success(t(`status_${s}`));
      router.refresh();
    });
  return (
    <div className="flex flex-wrap gap-2">
      {status !== "ACTIVE" ? (
        <Button className="min-h-11" disabled={pending || hidden} onClick={() => go("ACTIVE")}>
          <PlayIcon /> {t("publish")}
        </Button>
      ) : (
        <Button
          variant="outline"
          className="min-h-11"
          disabled={pending}
          onClick={() => go("PAUSED")}
        >
          <PauseIcon /> {t("pause")}
        </Button>
      )}
      <Button
        variant="ghost"
        className="min-h-11"
        disabled={pending}
        onClick={() => go("ARCHIVED")}
      >
        <Trash2Icon /> {t("archive")}
      </Button>
    </div>
  );
}

// ---- Stock -----------------------------------------------------------------------------------------

export function StockFromBatchForm({
  productId,
  unit,
  unitSizeKg,
  batches,
}: {
  productId: string;
  unit: string;
  unitSizeKg: number;
  batches: { id: string; ref: string; availableKg: string }[];
}) {
  const t = useTranslations("market.seller");
  const router = useRouter();
  const [batchId, setBatchId] = useState(batches[0]?.id ?? "");
  const [qty, setQty] = useState("");
  const [pending, start] = useTransition();
  const batch = batches.find((b) => b.id === batchId);
  const maxUnits = batch ? Math.floor(Number(batch.availableKg) / unitSizeKg) : 0;
  if (!batches.length) return <p className="text-slate text-sm">{t("noBatches")}</p>;
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await addStockFromBatchAction({ productId, batchId, qty });
          if (!r.ok) toast.error(r.error);
          else {
            toast.success(t("stockAdded"));
            setQty("");
          }
          router.refresh();
        });
      }}
    >
      <div className="min-w-56 flex-1 space-y-1.5">
        <Label htmlFor={`b-${productId}`}>{t("batch")}</Label>
        <select
          id={`b-${productId}`}
          className={selectCls}
          value={batchId}
          onChange={(e) => setBatchId(e.target.value)}
        >
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {t("batchOption", { ref: b.ref, kg: Number(b.availableKg).toLocaleString("en") })}
            </option>
          ))}
        </select>
      </div>
      <div className="w-36 space-y-1.5">
        <Label htmlFor={`q-${productId}`}>{t("qtyIn", { unit })}</Label>
        <Input
          id={`q-${productId}`}
          inputMode="decimal"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          placeholder={`≤ ${maxUnits}`}
        />
      </div>
      <Button type="submit" className="min-h-11" disabled={pending || !qty}>
        {pending ? <Loader2Icon className="animate-spin" /> : <PackageCheckIcon />}
        {t("addFromBatch")}
      </Button>
    </form>
  );
}

export function AdjustStockForm({
  productId,
  canRestock,
}: {
  productId: string;
  canRestock: boolean;
}) {
  const t = useTranslations("market.seller");
  const router = useRouter();
  const [type, setType] = useState<"RESTOCK" | "ADJUST">(canRestock ? "RESTOCK" : "ADJUST");
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const n = Number(qty);
          const r = await adjustStockAction({
            productId,
            type,
            qty: type === "ADJUST" ? -Math.abs(n) : n,
            note: note || null,
          });
          if (!r.ok) toast.error(r.error);
          else {
            toast.success(t("stockChanged"));
            setQty("");
            setNote("");
          }
          router.refresh();
        });
      }}
    >
      {canRestock ? (
        <div className="w-40 space-y-1.5">
          <Label htmlFor={`t-${productId}`}>{t("change")}</Label>
          <select
            id={`t-${productId}`}
            className={selectCls}
            value={type}
            onChange={(e) => setType(e.target.value as "RESTOCK" | "ADJUST")}
          >
            <option value="RESTOCK">{t("restock")}</option>
            <option value="ADJUST">{t("remove")}</option>
          </select>
        </div>
      ) : null}
      <div className="w-28 space-y-1.5">
        <Label htmlFor={`aq-${productId}`}>
          {type === "RESTOCK" ? t("addQty") : t("removeQty")}
        </Label>
        <Input
          id={`aq-${productId}`}
          inputMode="decimal"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
        />
      </div>
      <div className="min-w-48 flex-1 space-y-1.5">
        <Label htmlFor={`an-${productId}`}>{t("reason")}</Label>
        <Input
          id={`an-${productId}`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={type === "ADJUST" ? t("reasonHint") : ""}
        />
      </div>
      <Button type="submit" variant="outline" className="min-h-11" disabled={pending || !qty}>
        {pending ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
        {t("saveStock")}
      </Button>
    </form>
  );
}

// ---- Orders ----------------------------------------------------------------------------------------

function ReasonDialog({
  trigger,
  title,
  body,
  confirm,
  destructive,
  onConfirm,
}: {
  trigger: React.ReactNode;
  title: string;
  body: string;
  confirm: string;
  destructive?: boolean;
  onConfirm: (reason: string) => Promise<boolean>;
}) {
  const t = useTranslations("market.seller");
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t("reasonHint")}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t("back")}
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            disabled={pending || reason.trim().length < 3}
            onClick={() =>
              start(async () => {
                if (await onConfirm(reason)) setOpen(false);
              })
            }
          >
            {pending ? <Loader2Icon className="animate-spin" /> : null}
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SellerOrderActions({
  orderRef,
  status,
  fulfilment,
  refundDue,
  locked,
  cash,
}: {
  cash: boolean;
  orderRef: string;
  status: string;
  fulfilment: "PICKUP" | "DELIVERY";
  refundDue: boolean;
  locked: boolean;
}) {
  const t = useTranslations("market.seller");
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const advance = (to: "PREPARING" | "READY") =>
    start(async () => {
      const r = await advanceOrderAction(orderRef, to);
      if (!r.ok) toast.error(r.error);
      router.refresh();
    });
  const open = ["PAID", "PLACED", "PREPARING", "READY"].includes(status);
  return (
    <div className="space-y-5">
      {open ? (
        <div className="flex flex-wrap gap-2">
          {status === "PAID" || status === "PLACED" ? (
            <Button className="min-h-11" disabled={pending} onClick={() => advance("PREPARING")}>
              <PackageCheckIcon /> {t("startPreparing")}
            </Button>
          ) : null}
          {status !== "READY" ? (
            <Button
              variant={status === "PREPARING" ? "default" : "outline"}
              className="min-h-11"
              disabled={pending}
              onClick={() => advance("READY")}
            >
              <TruckIcon /> {fulfilment === "DELIVERY" ? t("markOutForDelivery") : t("markReady")}
            </Button>
          ) : null}
        </div>
      ) : null}
      {open ? (
        <form
          className="bg-paddy/10 space-y-3 rounded-xl p-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            start(async () => {
              const r = await completeOrderAction(orderRef, code);
              if (!r.ok) {
                setCode("");
                setError(r.error);
                return;
              }
              toast.success(t("completed"));
              router.refresh();
            });
          }}
        >
          <p className="text-ink font-semibold">{t("handOver")}</p>
          <p className="text-slate text-sm">{cash ? t("handOverHintCash") : t("handOverHint")}</p>
          <OtpInput
            value={code}
            onChange={setCode}
            disabled={pending || locked}
            aria-label={t("pickupCode")}
          />
          {error ? <p className="text-kola text-sm font-semibold">{error}</p> : null}
          {locked ? <p className="text-kola text-sm font-semibold">{t("codeLocked")}</p> : null}
          <Button
            type="submit"
            className="min-h-11"
            disabled={pending || code.length !== 6 || locked}
          >
            {pending ? <Loader2Icon className="animate-spin" /> : <CheckCircle2Icon />}
            {t("complete")}
          </Button>
        </form>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {open || status === "PENDING_PAYMENT" ? (
          <ReasonDialog
            trigger={
              <Button variant="ghost" className="text-kola min-h-11">
                <XIcon /> {t("cancelOrder")}
              </Button>
            }
            title={t("cancelTitle", { ref: orderRef })}
            body={t("cancelBody")}
            confirm={t("cancelOrder")}
            destructive
            onConfirm={async (reason) => {
              const r = await sellerCancelAction(orderRef, reason);
              if (!r.ok) {
                toast.error(r.error);
                return false;
              }
              router.refresh();
              return true;
            }}
          />
        ) : null}
        {refundDue ? (
          <ReasonDialog
            trigger={<Button className="min-h-11">{t("markRefunded")}</Button>}
            title={t("refundTitle", { ref: orderRef })}
            body={t("refundBody")}
            confirm={t("markRefunded")}
            onConfirm={async (note) => {
              const r = await confirmRefundAction(orderRef, note);
              if (!r.ok) {
                toast.error(r.error);
                return false;
              }
              router.refresh();
              return true;
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
