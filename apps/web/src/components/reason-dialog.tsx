"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2Icon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@agrilink/ui/components/dialog";
import { Label } from "@agrilink/ui/components/label";
import { toast } from "@agrilink/ui/components/sonner";
import { Textarea } from "@agrilink/ui/components/textarea";
import type { ActionResult } from "@/server/errors";

/** A button for a step that needs a reason: asks for it in a dialog, then does it. */
export function ReasonDialog({
  trigger,
  title,
  body,
  reasonLabel,
  confirm,
  done,
  action,
}: {
  trigger: React.ReactNode;
  title: string;
  body: string;
  reasonLabel: string;
  confirm: string;
  done: string;
  action: (reason: string) => Promise<ActionResult>;
}) {
  const t = useTranslations("common");
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await action(reason.trim());
              if (!r.ok) return void toast.error(r.error);
              toast.success(done);
              setOpen(false);
              setReason("");
              router.refresh();
            });
          }}
        >
          <DialogHeader>
            <DialogTitle className="leading-snug">{title}</DialogTitle>
            <DialogDescription>{body}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor={id}>{reasonLabel}</Label>
            <Textarea
              id={id}
              rows={3}
              required
              minLength={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                {t("back")}
              </Button>
            </DialogClose>
            <Button
              type="submit"
              variant="destructive"
              disabled={pending || reason.trim().length < 3}
            >
              {pending ? <Loader2Icon className="animate-spin" /> : null} {confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
