"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@agrilink/ui/components/button";
import { toast } from "@agrilink/ui/components/sonner";
import { setChatStatusAction } from "@/app/actions/support";

export function ChatStatusButton({ id, closed }: { id: string; closed: boolean }) {
  const t = useTranslations("support");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await setChatStatusAction(id, closed ? "OPEN" : "CLOSED");
          if (!r.ok) return void toast.error(r.error);
          router.refresh();
        })
      }
    >
      {closed ? t("reopen") : t("close")}
    </Button>
  );
}
