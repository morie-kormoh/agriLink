"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2Icon, LogOutIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { toast } from "@agrilink/ui/components/sonner";
import { marketLogoutAction, updateMarketNameAction } from "@/app/actions/market";

export function AccountForm({ name }: { name: string }) {
  const t = useTranslations("market");
  const [value, setValue] = useState(name);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await updateMarketNameAction({ name: value });
          if (r.ok) toast.success(t("saved"));
          else toast.error(r.error);
        });
      }}
    >
      <div className="min-w-56 flex-1 space-y-1.5">
        <Label htmlFor="aname">{t("yourName")}</Label>
        <Input
          id="aname"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="name"
        />
      </div>
      <Button type="submit" className="min-h-11" disabled={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : null}
        {t("save")}
      </Button>
    </form>
  );
}

export function SignOutButton() {
  const t = useTranslations("market");
  return (
    <Button variant="outline" className="min-h-11" onClick={() => void marketLogoutAction()}>
      <LogOutIcon /> {t("signOut")}
    </Button>
  );
}
