"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

const ARROW =
  "bg-card text-ink hover:bg-secondary grid size-10 place-items-center rounded-full border disabled:opacity-35";

/** Sideways list with arrows, which show only when there is more than fits. */
export function ScrollRow({
  heading,
  link,
  prev,
  next,
  children,
}: {
  heading: React.ReactNode;
  link: React.ReactNode;
  prev: string;
  next: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const start = el.scrollLeft <= 2;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
    setAt((a) => (a.start === start && a.end === end ? a : { start, end }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const size = new ResizeObserver(measure);
    size.observe(el);
    return () => size.disconnect();
  }, [measure]);

  const go = (dir: 1 | -1) =>
    ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: "smooth" });

  return (
    <>
      <div className="mb-3 flex items-end justify-between gap-4">
        <div className="min-w-0">{heading}</div>
        <div className="flex shrink-0 items-center gap-3">
          {link}
          {at.start && at.end ? null : (
            <div className="hidden gap-1.5 lg:flex">
              <button
                type="button"
                className={ARROW}
                onClick={() => go(-1)}
                disabled={at.start}
                aria-label={prev}
              >
                <ChevronLeftIcon className="size-5" />
              </button>
              <button
                type="button"
                className={ARROW}
                onClick={() => go(1)}
                disabled={at.end}
                aria-label={next}
              >
                <ChevronRightIcon className="size-5" />
              </button>
            </div>
          )}
        </div>
      </div>
      <ul
        ref={ref}
        onScroll={measure}
        className="-mx-4 flex snap-x scroll-px-4 [scrollbar-width:none] gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:scroll-px-0 lg:gap-4 lg:px-0"
      >
        {children}
      </ul>
    </>
  );
}
