"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { DownloadIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@agrilink/ui/components/dialog";

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}
declare global {
  interface Window {
    /** Chrome's install offer. It can come before React starts, so the root layout catches it. */
    agrilinkInstall?: InstallPrompt | null;
  }
}

const OPEN = "agrilink:install";
const standalone = "(display-mode: standalone)";
let justInstalled = false;

function subscribe(onChange: () => void) {
  const query = window.matchMedia(standalone);
  const installed = () => {
    justInstalled = true;
    window.agrilinkInstall = null;
    onChange();
  };
  query.addEventListener("change", onChange);
  window.addEventListener("appinstalled", installed);
  return () => {
    query.removeEventListener("change", onChange);
    window.removeEventListener("appinstalled", installed);
  };
}

/** False inside the installed app, and on the server so that nothing flashes. */
export function useCanInstall() {
  return useSyncExternalStore(
    subscribe,
    () =>
      !justInstalled &&
      !window.matchMedia(standalone).matches &&
      !(navigator as Navigator & { standalone?: boolean }).standalone,
    () => false,
  );
}

/** The browser's own install window where there is one, otherwise the steps to do it by hand. */
export function installApp() {
  const offer = window.agrilinkInstall;
  if (!offer) return void window.dispatchEvent(new Event(OPEN));
  window.agrilinkInstall = null; // an offer works once
  void offer.prompt().catch(() => window.dispatchEvent(new Event(OPEN)));
}

export function InstallButton(props: Omit<React.ComponentProps<typeof Button>, "onClick">) {
  const t = useTranslations("install");
  if (!useCanInstall()) return null;
  return (
    <Button type="button" variant="outline" {...props} onClick={installApp}>
      <DownloadIcon /> {t("button")}
    </Button>
  );
}

function deviceKind() {
  const ua = navigator.userAgent;
  // iPads say they are Macs, but Macs have no touch screen.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1))
    return "ios";
  return /Android/.test(ua) ? "android" : "computer";
}

/** Once in the root layout: starts the service worker and shows the steps when asked. */
export function InstallHost() {
  const t = useTranslations("install");
  const [device, setDevice] = useState<ReturnType<typeof deviceKind> | null>(null);
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch((e) => console.warn("SW registration failed", e));
    const open = () => setDevice(deviceKind());
    window.addEventListener(OPEN, open);
    return () => window.removeEventListener(OPEN, open);
  }, []);
  return (
    <Dialog open={!!device} onOpenChange={(o) => !o && setDevice(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("lead")}</DialogDescription>
        </DialogHeader>
        {device ? (
          <ol className="list-decimal space-y-3 pl-5">
            {(["1", "2", "3"] as const).map((n) => (
              <li key={n}>{t(`${device}.${n}`)}</li>
            ))}
          </ol>
        ) : null}
        <p className="text-muted-foreground text-sm">{t("already")}</p>
      </DialogContent>
    </Dialog>
  );
}
