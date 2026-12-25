import Link from "next/link";
import { PackArt } from "./product-art";

/** A category with its packshot and how much is on sale. */
export function CategoryTile({
  slug,
  icon,
  label,
  note,
}: {
  slug: string;
  icon: string;
  label: string;
  note: string;
}) {
  return (
    <Link
      href={`/market/c/${slug}`}
      className="group bg-card hover:border-primary flex h-full flex-col items-center rounded-xl border p-3 text-center transition-colors"
    >
      <PackArt
        icon={icon}
        className="size-20 transition-transform group-hover:scale-105 motion-reduce:transition-none"
      />
      <span className="text-ink mt-1 leading-tight font-semibold">{label}</span>
      <span className="text-slate text-xs">{note}</span>
    </Link>
  );
}
