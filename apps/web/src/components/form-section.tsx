import { cn } from "@agrilink/ui/lib/utils";

/** A part of a long form: what it is about on the left, its fields on the right. */
export function FormSection({
  title,
  hint,
  children,
  className,
}: {
  title: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "grid gap-x-8 gap-y-4 border-b py-6 first:pt-0 last:border-b-0 last:pb-0 lg:grid-cols-[13rem_minmax(0,1fr)]",
        className,
      )}
    >
      <div>
        <h2 className="font-sans text-base font-semibold tracking-normal">{title}</h2>
        {hint ? <p className="text-muted-foreground mt-1 text-sm">{hint}</p> : null}
      </div>
      <div className="min-w-0 space-y-4">{children}</div>
    </section>
  );
}
