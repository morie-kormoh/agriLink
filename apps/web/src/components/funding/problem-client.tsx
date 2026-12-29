"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckIcon, Loader2Icon } from "lucide-react";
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
import { toast } from "@agrilink/ui/components/sonner";
import { Textarea } from "@agrilink/ui/components/textarea";
import {
  answerProblemAction,
  askCorrectionAction,
  decideCorrectionAction,
  solveProblemAction,
} from "@/app/actions/partners";
import { problem } from "@/lib/problem";

type Result = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string[]> };

/** A button that opens a short form. The form stays open with the reason when it does not work. */
function FormDialog({
  trigger,
  title,
  body,
  submit,
  done,
  action,
  children,
}: {
  trigger: React.ReactNode;
  title: string;
  body: string;
  submit: string;
  done: string;
  action: (data: Record<string, string>) => Promise<Result>;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setError(null);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<
              string,
              string
            >;
            start(async () => {
              const r = await action(data);
              if (!r.ok) return setError(problem(r));
              toast.success(done);
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{body}</DialogDescription>
          </DialogHeader>
          {children}
          {error ? (
            <p role="alert" className="text-kola text-sm">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2Icon className="animate-spin" /> : null} {submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Text({ label, ...props }: { label: string } & React.ComponentProps<typeof Textarea>) {
  const id = useId();
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} rows={3} {...props} />
    </div>
  );
}
function Line({ label, ...props }: { label: string } & React.ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...props} />
    </div>
  );
}

/** Partner: what happened, with the payment reference as proof. */
export function AnswerProblem({
  id,
  answer,
  reference,
}: {
  id: string;
  answer: string | null;
  reference: string | null;
}) {
  const t = useTranslations("problems");
  return (
    <FormDialog
      trigger={
        <Button size="sm" variant={answer ? "outline" : "default"}>
          {t(answer ? "changeAnswer" : "answer")}
        </Button>
      }
      title={t("answer")}
      body={t("answerBody")}
      submit={t("sendAnswer")}
      done={t("answerSent")}
      action={(d) => answerProblemAction(id, { answer: d.answer ?? "", reference: d.reference })}
    >
      <Text
        label={t("whatHappened")}
        name="answer"
        required
        minLength={5}
        maxLength={1000}
        defaultValue={answer ?? ""}
      />
      <Line label={t("proof")} name="reference" maxLength={80} defaultValue={reference ?? ""} />
    </FormDialog>
  );
}

/** SaloneFarm: close it. The backer reads this text. */
export function SolveProblem({ id }: { id: string }) {
  const t = useTranslations("problems");
  return (
    <FormDialog
      trigger={
        <Button size="sm">
          <CheckIcon /> {t("solve")}
        </Button>
      }
      title={t("solve")}
      body={t("solveBody")}
      submit={t("solve")}
      done={t("solved")}
      action={(d) => solveProblemAction(id, { resolution: d.resolution ?? "" })}
    >
      <Text label={t("resolution")} name="resolution" required minLength={5} maxLength={1000} />
    </FormDialog>
  );
}

export function AskCorrection({ id, amount }: { id: string; amount: string }) {
  const t = useTranslations("problems");
  return (
    <FormDialog
      trigger={
        <Button size="sm" variant="outline">
          {t("ask")}
        </Button>
      }
      title={t("ask")}
      body={t("askBody", { amount })}
      submit={t("sendAsk")}
      done={t("asked")}
      action={(d) =>
        askCorrectionAction(id, { amountLe: d.amountLe ?? "", reason: d.reason ?? "" })
      }
    >
      <Line label={t("rightAmount")} name="amountLe" required inputMode="decimal" />
      <Text label={t("why")} name="reason" required minLength={5} maxLength={300} />
    </FormDialog>
  );
}

export function DecideCorrection({ id }: { id: string }) {
  const t = useTranslations("problems");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(t("approveConfirm"))) return;
          start(async () => {
            const r = await decideCorrectionAction(id, { approve: true });
            if (!r.ok) return void toast.error(problem(r));
            toast.success(t("corrected"));
            router.refresh();
          });
        }}
      >
        {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} {t("approve")}
      </Button>
      <FormDialog
        trigger={
          <Button size="sm" variant="outline">
            {t("decline")}
          </Button>
        }
        title={t("decline")}
        body={t("declineBody")}
        submit={t("decline")}
        done={t("declined")}
        action={(d) => decideCorrectionAction(id, { approve: false, note: d.note })}
      >
        <Text label={t("why")} name="note" required minLength={5} maxLength={300} />
      </FormDialog>
    </div>
  );
}
