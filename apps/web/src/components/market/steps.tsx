import { useTranslations } from "next-intl";
import { CheckIcon } from "lucide-react";
import { cn } from "@agrilink/ui/lib/utils";

/** Numbered progress: done steps ticked, the current one named (all named from tablets up). */
export function Steps({ steps, at, label }: { steps: string[]; at: number; label: string }) {
  return (
    <ol className="flex items-center gap-2 text-sm" aria-label={label}>
      {steps.map((s, i) => (
        <li
          key={s}
          aria-current={i === at ? "step" : undefined}
          className={cn("flex items-center gap-2", i > 0 && "flex-auto")}
        >
          {i > 0 ? (
            <span
              className={cn("h-0.5 min-w-3 flex-1", i <= at ? "bg-primary" : "bg-input")}
              aria-hidden
            />
          ) : null}
          <span
            className={cn(
              "grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold",
              i <= at ? "bg-primary text-primary-foreground" : "bg-secondary text-slate",
            )}
          >
            {i < at ? <CheckIcon className="size-4" aria-hidden /> : i + 1}
          </span>
          <span
            className={cn(
              "whitespace-nowrap",
              i === at ? "text-ink font-semibold" : "text-slate max-sm:sr-only",
            )}
          >
            {s}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Where the shopper is: cart, then details and payment, then the order. */
export function CheckoutSteps({ at }: { at: 0 | 1 | 2 }) {
  const t = useTranslations("market");
  return (
    <div className="mb-6 max-w-2xl">
      <Steps steps={[t("cart"), t("stepDetails"), t("stepDone")]} at={at} label={t("checkout")} />
    </div>
  );
}
