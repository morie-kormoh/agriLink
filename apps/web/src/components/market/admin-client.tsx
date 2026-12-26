"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  BanIcon,
  Trash2Icon,
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  Loader2Icon,
  XIcon,
} from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { toast } from "@agrilink/ui/components/sonner";
import {
  adminCancelOrderAction,
  adminRemoveShopImageAction,
  setProductHiddenAction,
  setSellerStatusAction,
} from "@/app/actions/market";
import { ReasonDialog } from "@/components/reason-dialog";

/** Approve or suspend a shop (suspending needs a reason the seller will see). */
export function SellerStatusControls({
  id,
  name,
  status,
}: {
  id: string;
  name: string;
  status: string;
}) {
  const t = useTranslations("market.admin");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex justify-end gap-2">
      {status !== "ACTIVE" ? (
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await setSellerStatusAction(id, "ACTIVE");
              if (!r.ok) toast.error(r.error);
              else toast.success(t("approved"));
              router.refresh();
            })
          }
        >
          {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} {t("approve")}
        </Button>
      ) : null}
      {status !== "SUSPENDED" ? (
        <ReasonDialog
          trigger={
            <Button size="sm" variant="outline">
              <BanIcon /> {t("suspend")}
            </Button>
          }
          title={t("suspendTitle", { name })}
          body={t("suspendBody")}
          reasonLabel={t("reason")}
          confirm={t("suspend")}
          done={t("suspended")}
          action={(reason) => setSellerStatusAction(id, "SUSPENDED", reason)}
        />
      ) : null}
    </div>
  );
}

/** Take down a logo or cover that breaks the rules. */
export function RemoveShopImageControl({ id, kind }: { id: string; kind: "LOGO" | "COVER" }) {
  const t = useTranslations("market.admin");
  return (
    <ReasonDialog
      trigger={
        <Button size="sm" variant="outline">
          <Trash2Icon /> {t(`remove_${kind}`)}
        </Button>
      }
      title={t(`remove_${kind}_title`)}
      body={t("removeImageBody")}
      reasonLabel={t("reason")}
      confirm={t("removeImage")}
      done={t("imageRemoved")}
      action={(reason) => adminRemoveShopImageAction(id, kind, reason)}
    />
  );
}

export function HideProductControl({
  id,
  name,
  hidden,
}: {
  id: string;
  name: string;
  hidden: boolean;
}) {
  const t = useTranslations("market.admin");
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!hidden)
    return (
      <div className="flex justify-end">
        <ReasonDialog
          trigger={
            <Button size="sm" variant="outline">
              <EyeOffIcon /> {t("hide")}
            </Button>
          }
          title={t("hideTitle", { name })}
          body={t("hideBody")}
          reasonLabel={t("reason")}
          confirm={t("hide")}
          done={t("hiddenDone")}
          action={(reason) => setProductHiddenAction(id, reason)}
        />
      </div>
    );
  return (
    <div className="flex justify-end">
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await setProductHiddenAction(id, null);
            if (!r.ok) toast.error(r.error);
            router.refresh();
          })
        }
      >
        <EyeIcon /> {t("unhide")}
      </Button>
    </div>
  );
}

export function AdminCancelOrder({ orderRef }: { orderRef: string }) {
  const t = useTranslations("market.admin");
  return (
    <div className="flex justify-end">
      <ReasonDialog
        trigger={
          <Button size="sm" variant="outline">
            <XIcon /> {t("cancel")}
          </Button>
        }
        title={t("cancelTitle", { ref: orderRef })}
        body={t("cancelBody")}
        reasonLabel={t("reason")}
        confirm={t("cancelConfirm")}
        done={t("cancelled")}
        action={(reason) => adminCancelOrderAction(orderRef, reason)}
      />
    </div>
  );
}
