"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  ExternalLinkIcon,
  Loader2Icon,
  MessageSquareIcon,
  RefreshCwIcon,
  SmartphoneIcon,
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
import { Textarea } from "@agrilink/ui/components/textarea";
import { toast } from "@agrilink/ui/components/sonner";
import {
  customerCancelAction,
  refreshOrderPaymentAction,
  resendPickupCodeAction,
  retryCheckoutAction,
  simulatePaymentAction,
} from "@/app/actions/market";

/** Pay one order: TenkiPay link, or the simulated payment in demo (mock) mode. */
export function PayOrder({
  orderRef,
  checkoutUrl,
  simulated,
  amount,
}: {
  orderRef: string;
  checkoutUrl: string | null;
  simulated: boolean;
  amount: string;
}) {
  const t = useTranslations("market");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [url, setUrl] = useState(checkoutUrl);

  // While waiting for TenkiPay, check every 10 seconds (the webhook usually arrives first).
  useEffect(() => {
    if (simulated) return;
    const id = setInterval(() => {
      void refreshOrderPaymentAction(orderRef).then(() => router.refresh());
    }, 10_000);
    return () => clearInterval(id);
  }, [simulated, orderRef, router]);

  if (simulated)
    return (
      <div className="space-y-2">
        <Button
          size="lg"
          className="min-h-12"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await simulatePaymentAction(orderRef);
              if (!r.ok) toast.error(r.error);
              router.refresh();
            })
          }
        >
          {pending ? <Loader2Icon className="animate-spin" /> : <SmartphoneIcon />}
          {t("paySimulated", { amount })}
        </Button>
        <p className="text-slate text-sm">{t("simulatedNote")}</p>
      </div>
    );

  return (
    <div className="flex flex-wrap gap-2">
      {url ? (
        <Button size="lg" className="min-h-12" asChild>
          <a href={url}>
            <ExternalLinkIcon /> {t("payWithTenkiPay", { amount })}
          </a>
        </Button>
      ) : (
        <Button
          size="lg"
          className="min-h-12"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await retryCheckoutAction(orderRef);
              if (!r.ok || !r.data.url) toast.error(r.ok ? t("linkFailed") : r.error);
              else setUrl(r.data.url);
            })
          }
        >
          {pending ? <Loader2Icon className="animate-spin" /> : <RefreshCwIcon />}
          {t("getPayLink")}
        </Button>
      )}
      <Button
        size="lg"
        variant="outline"
        className="min-h-12"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await refreshOrderPaymentAction(orderRef);
            router.refresh();
          })
        }
      >
        <RefreshCwIcon /> {t("iHavePaid")}
      </Button>
    </div>
  );
}

export function CancelOrderButton({ orderRef }: { orderRef: string }) {
  const t = useTranslations("market");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="min-h-12">
          <XIcon /> {t("cancelOrder")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("cancelOrderTitle", { ref: orderRef })}</DialogTitle>
          <DialogDescription>{t("cancelOrderBody")}</DialogDescription>
        </DialogHeader>
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={t("reasonPlaceholder")}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            {t("keepOrder")}
          </Button>
          <Button
            variant="destructive"
            disabled={pending || reason.trim().length < 3}
            onClick={() =>
              start(async () => {
                const r = await customerCancelAction(orderRef, reason);
                if (!r.ok) {
                  toast.error(r.error);
                  return;
                }
                setOpen(false);
                toast.success(t("orderCancelled"));
                router.refresh();
              })
            }
          >
            {pending ? <Loader2Icon className="animate-spin" /> : null}
            {t("cancelOrder")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ResendCodeButton({ orderRef }: { orderRef: string }) {
  const t = useTranslations("market");
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      className="min-h-12"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await resendPickupCodeAction(orderRef);
          if (!r.ok) toast.error(r.error);
          else toast.success(t("codeResent"));
        })
      }
    >
      {pending ? <Loader2Icon className="animate-spin" /> : <MessageSquareIcon />}
      {t("resendCode")}
    </Button>
  );
}
