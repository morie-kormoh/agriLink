"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@agrilink/ui/components/button";

const FORM = "/agent/farmers/new";

/** Try again, and for field agents the form that works offline (it is on the phone only for them). */
export function OfflineActions() {
  const t = useTranslations("offline");
  const [agent, setAgent] = useState(false);
  useEffect(() => {
    if ("caches" in window) void caches.match(FORM).then((hit) => setAgent(!!hit));
  }, []);
  // Plain links: without a connection only a full page load reaches the saved copy.
  return (
    <>
      {agent ? (
        <>
          <p className="text-muted-foreground max-w-sm text-sm">{t("agentBody")}</p>
          <Button asChild>
            <a href={FORM}>{t("register")}</a>
          </Button>
        </>
      ) : null}
      <Button variant="outline" onClick={() => window.location.reload()}>
        {t("retry")}
      </Button>
    </>
  );
}
