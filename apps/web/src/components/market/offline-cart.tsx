"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { WifiOffIcon } from "lucide-react";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Keeps the last copy of the cart page on the phone, and says so when it is opened offline. */
export function OfflineCart({ version }: { version: string }) {
  const t = useTranslations("market");
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );

  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    if (!navigator.onLine) return;
    navigator.serviceWorker.ready
      .then((r) => r.active?.postMessage("keep-cart"))
      .catch((e) => console.warn("Offline cart not available", e));
  }, [version]);

  if (online) return null;
  return (
    <p className="bg-gold/15 text-ink flex items-start gap-2 rounded-xl p-4" role="status">
      <WifiOffIcon className="mt-0.5 size-5 shrink-0" aria-hidden /> {t("offlineCart")}
    </p>
  );
}
