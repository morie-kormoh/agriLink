"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckIcon, EyeIcon, EyeOffIcon, Loader2Icon, BanIcon, XIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { toast } from "@agrilink/ui/components/sonner";
import {
  adminCancelOrderAction,
  setProductHiddenAction,
  setSellerStatusAction,
} from "@/app/actions/market";

/** Approve or suspend a shop (suspending needs a reason the seller will see). */
export function SellerStatusControls({ id, status }: { id: string; status: string }) {
  const t = useTranslations("market.admin");
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const go = (s: "ACTIVE" | "SUSPENDED") =>
    start(async () => {
      const r = await setSellerStatusAction(id, s, reason || undefined);
      if (!r.ok) toast.error(r.error);
      else toast.success(s === "ACTIVE" ? t("approved") : t("suspended"));
      router.refresh();
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status !== "ACTIVE" ? (
        <Button size="sm" disabled={pending} onClick={() => go("ACTIVE")}>
          {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} {t("approve")}
        </Button>
      ) : null}
      {status !== "SUSPENDED" ? (
        <>
          <Input
            className="h-9 w-48"
            placeholder={t("reason")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-label={t("reason")}
          />
          <Button
            size="sm"
            variant="outline"
            disabled={pending || reason.trim().length < 3}
            onClick={() => go("SUSPENDED")}
          >
            <BanIcon /> {t("suspend")}
          </Button>
        </>
      ) : null}
    </div>
  );
}

export function HideProductControl({ id, hidden }: { id: string; hidden: boolean }) {
  const t = useTranslations("market.admin");
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  const run = (r: string | null) =>
    start(async () => {
      const res = await setProductHiddenAction(id, r);
      if (!res.ok) toast.error(res.error);
      router.refresh();
    });
  if (hidden)
    return (
      <Button size="sm" variant="outline" disabled={pending} onClick={() => run(null)}>
        <EyeIcon /> {t("unhide")}
      </Button>
    );
  return (
    <div className="flex items-center gap-2">
      <Input
        className="h-9 w-40"
        placeholder={t("reason")}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        aria-label={t("reason")}
      />
      <Button
        size="sm"
        variant="outline"
        disabled={pending || reason.trim().length < 3}
        onClick={() => run(reason)}
      >
        <EyeOffIcon /> {t("hide")}
      </Button>
    </div>
  );
}

export function AdminCancelOrder({ orderRef }: { orderRef: string }) {
  const t = useTranslations("market.admin");
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center gap-2">
      <Input
        className="h-9 w-40"
        placeholder={t("reason")}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        aria-label={t("reason")}
      />
      <Button
        size="sm"
        variant="outline"
        disabled={pending || reason.trim().length < 3}
        onClick={() =>
          start(async () => {
            const r = await adminCancelOrderAction(orderRef, reason);
            if (!r.ok) toast.error(r.error);
            router.refresh();
          })
        }
      >
        <XIcon /> {t("cancel")}
      </Button>
    </div>
  );
}
