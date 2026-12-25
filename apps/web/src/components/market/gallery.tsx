"use client";

import { useState } from "react";
import { cn } from "@agrilink/ui/lib/utils";

/** Product photos: one large, all of them as buttons below it. */
export function Gallery({ id, count, title }: { id: string; count: number; title: string }) {
  const [at, setAt] = useState(0);
  return (
    <div className="space-y-3">
      <img
        src={`/market/img/${id}/${at}`}
        alt={title}
        className="bg-secondary aspect-square w-full rounded-2xl border object-cover"
      />
      {count > 1 ? (
        <ul className="grid grid-cols-5 gap-2">
          {Array.from({ length: count }, (_, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => setAt(i)}
                aria-label={`${title} ${i + 1}`}
                aria-pressed={i === at}
                className={cn(
                  "block w-full overflow-hidden rounded-lg border-2",
                  i === at ? "border-primary" : "hover:border-input border-transparent",
                )}
              >
                <img
                  src={`/market/img/${id}/${i}`}
                  alt=""
                  loading="lazy"
                  className="bg-secondary aspect-square w-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
