"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BanknoteIcon, Loader2Icon, MoreHorizontalIcon, SendIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@agrilink/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@agrilink/ui/components/dropdown-menu";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { toast } from "@agrilink/ui/components/sonner";
import {
  approveBatchAction,
  approvePurchaseAction,
  cancelPurchaseAction,
  submitBatchAction,
} from "@/app/actions/trade";
import { quoteBatchAction } from "@/app/actions/payments";
import { EnvBadge } from "../payments/payment-account-client";

export function SubmitBatchButton({ batchId, disabled }: { batchId: string; disabled?: boolean }) {
  const t = useTranslations("trade");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      disabled={disabled || pending}
      onClick={() =>
        start(async () => {
          const r = await submitBatchAction(batchId);
          if (!r.ok) return void toast.error(r.error);
          toast.success(t("submitted"));
          router.refresh();
        })
      }
    >
      {pending ? <Loader2Icon className="animate-spin" /> : <SendIcon />} {t("submit")}
    </Button>
  );
}

export function ApproveBatchButton({
  batchId,
  count,
  total,
}: {
  batchId: string;
  count: number;
  total: string;
}) {
  const t = useTranslations("trade");
  const router = useRouter();
  const tp = useTranslations("tenkipay");
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  type Quote = Extract<Awaited<ReturnType<typeof quoteBatchAction>>, { ok: true }>["data"];
  const [quote, setQuote] = useState<Quote | null>(null);
  // TenkiPay fees and balance, fetched when the dialog opens (module 04 §10).
  useEffect(() => {
    if (!open) return;
    let live = true;
    setQuote(null);
    void quoteBatchAction(batchId).then((r) => {
      if (live && r.ok) setQuote(r.data);
    });
    return () => {
      live = false;
    };
  }, [open, batchId]);
  const blocked = !!quote && quote.mode === "tenkipay" && (!quote.connected || !quote.enough);
  return (
    <>
      <Button size="lg" onClick={() => setOpen(true)} disabled={count === 0}>
        <BanknoteIcon /> {t("approve")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("approve")}</DialogTitle>
            <DialogDescription>{t("approveConfirm", { count, total })}</DialogDescription>
          </DialogHeader>
          {quote && quote.mode === "tenkipay" ? (
            <div className="space-y-2 rounded-xl border p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{tp("quoteTitle")}</span>
                <EnvBadge env={quote.environment} />
              </div>
              {!quote.connected ? (
                <p className="text-kola">{tp("notConnected")}</p>
              ) : (
                <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 tabular-nums">
                  <dt className="text-muted-foreground">{tp("quoteTotal")}</dt>
                  <dd>Le {quote.totalLe}</dd>
                  <dt className="text-muted-foreground">{tp("quoteFees")}</dt>
                  <dd>{quote.feesLe != null ? `Le ${quote.feesLe}` : tp("unknown")}</dd>
                  <dt className="text-muted-foreground">{tp("quoteBalance")}</dt>
                  <dd>{quote.balanceLe != null ? `Le ${quote.balanceLe}` : tp("unknown")}</dd>
                </dl>
              )}
              {quote.connected && !quote.enough ? (
                <p className="text-kola">{tp("quoteLow")}</p>
              ) : null}
            </div>
          ) : open && !quote ? (
            <Loader2Icon className="text-muted-foreground size-4 animate-spin" />
          ) : null}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              ✕
            </Button>
            <Button
              disabled={pending || blocked}
              onClick={() =>
                start(async () => {
                  const r = await approveBatchAction(batchId);
                  if (!r.ok) return void toast.error(r.error);
                  toast.success(t("approved", { count: r.data.approved }));
                  if (r.data.held.length) {
                    toast.warning(
                      t("held", {
                        count: r.data.held.length,
                        reasons: r.data.held
                          .map((h) => `${h.ref} (${t(`holdReason.${h.reason}`)})`)
                          .join(", "),
                      }),
                    );
                  }
                  setOpen(false);
                  router.refresh();
                })
              }
            >
              {pending ? <Loader2Icon className="animate-spin" /> : <BanknoteIcon />} {t("approve")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PurchaseRowActions({
  purchaseId,
  canApprove,
  canCancel,
}: {
  purchaseId: string;
  canApprove: boolean;
  canCancel: boolean;
}) {
  const tg = useTranslations();
  const t = useTranslations("trade");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (!canApprove && !canCancel) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={tg("common.actions")} disabled={pending}>
            {pending ? <Loader2Icon className="animate-spin" /> : <MoreHorizontalIcon />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canApprove ? (
            <DropdownMenuItem
              onSelect={() =>
                start(async () => {
                  const r = await approvePurchaseAction(purchaseId);
                  if (!r.ok) return void toast.error(r.error);
                  toast.success(t("approved", { count: 1 }));
                  router.refresh();
                })
              }
            >
              {t("approveOne")}
            </DropdownMenuItem>
          ) : null}
          {canCancel ? (
            <DropdownMenuItem variant="destructive" onSelect={() => setCancelOpen(true)}>
              {t("cancel")}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("cancel")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="cancel-reason">{t("cancelReason")}</Label>
            <Input id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <DialogFooter>
            <Button
              variant="destructive"
              disabled={pending || reason.trim().length < 3}
              onClick={() =>
                start(async () => {
                  const r = await cancelPurchaseAction(purchaseId, reason);
                  if (!r.ok) return void toast.error(r.error);
                  toast.success(t("cancelled"));
                  setCancelOpen(false);
                  router.refresh();
                })
              }
            >
              {t("cancel")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
