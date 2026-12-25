"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2Icon, LogOutIcon } from "lucide-react";
import { Button } from "@agrilink/ui/components/button";
import { Input } from "@agrilink/ui/components/input";
import { Label } from "@agrilink/ui/components/label";
import { toast } from "@agrilink/ui/components/sonner";
import {
  marketLogoutAction,
  saveAddressAction,
  updateMarketNameAction,
} from "@/app/actions/market";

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

/** Saved delivery address: pre-fills checkout. Empty = nothing saved. */
export function AddressForm({
  districts,
  saved,
}: {
  districts: { id: string; name: string }[];
  saved: { districtId: string; address: string } | null;
}) {
  const t = useTranslations("market");
  const [districtId, setDistrictId] = useState(saved?.districtId ?? "");
  const [address, setAddress] = useState(saved?.address ?? "");
  const [pending, start] = useTransition();
  const submit = (value: { districtId: string; address: string }) =>
    start(async () => {
      const r = await saveAddressAction(value);
      if (r.ok) toast.success(t("saved"));
      else toast.error(Object.values(r.fieldErrors ?? {})[0]?.[0] ?? r.error);
    });
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit({ districtId, address });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <div className="space-y-1.5">
          <Label htmlFor="adistrict">{t("district")}</Label>
          <select
            id="adistrict"
            className="border-input bg-card min-h-11 w-full rounded-lg border px-2"
            value={districtId}
            onChange={(e) => setDistrictId(e.target.value)}
            required
          >
            <option value="">{t("chooseDistrict")}</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="aaddress">{t("deliveryAddress")}</Label>
          <Input
            id="aaddress"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            autoComplete="street-address"
            required
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="min-h-11" disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin" /> : null}
          {t("save")}
        </Button>
        {saved ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={pending}
            onClick={() => {
              setDistrictId("");
              setAddress("");
              submit({ districtId: "", address: "" });
            }}
          >
            {t("removeAddress")}
          </Button>
        ) : null}
      </div>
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
