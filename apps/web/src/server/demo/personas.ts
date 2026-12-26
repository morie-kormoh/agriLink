import type { Role } from "@agrilink/db/enums";

/** The people in the demo story (docs/mvp/demo-script.md). Only these can use one-click sign-in. */
export interface Persona {
  key: string;
  phone: string;
  role: Role;
  name: string;
  description: string;
}

export const PERSONAS: Persona[] = [
  {
    key: "coop-staff",
    phone: "+23276000004",
    role: "COOP_STAFF",
    name: "Co-op staff",
    description: "Weighs and records the harvest",
  },
  {
    key: "coop-manager",
    phone: "+23276000002",
    role: "COOP_ADMIN",
    name: "Co-op manager",
    description: "Approves payments",
  },
  {
    key: "farmer",
    phone: "+23277100001",
    role: "FARMER",
    name: "Aminata Sesay",
    description: "Rice farmer, Bombali · PIN 2580",
  },
  {
    key: "lender",
    phone: "+23276000030",
    role: "LENDER_ADMIN",
    name: "Rokel Community Bank",
    description: "Approves input loans",
  },
  {
    key: "dealer",
    phone: "+23276000040",
    role: "AGRO_DEALER",
    name: "Makeni Agro Inputs",
    description: "Redeems vouchers, sells in the market",
  },
  {
    key: "customer",
    phone: "+23276000060",
    role: "CUSTOMER",
    name: "Hawa Conteh",
    description: "Buys in SaloneFarm Market",
  },
  {
    key: "insurer",
    phone: "+23276000070",
    role: "INSURER",
    name: "Salone Demo Insurance",
    description: "Pays farmers when rain fails",
  },
  {
    key: "partner",
    phone: "+23276000071",
    role: "FUNDING_PARTNER",
    name: "FundSalone (demo)",
    description: "Holds backers' money",
  },
  {
    key: "programme",
    phone: "+23276000050",
    role: "PROGRAMME_OFFICER",
    name: "Agriculture Office",
    description: "Sees totals for the whole programme",
  },
  {
    key: "admin",
    phone: "+23276000001",
    role: "SUPER_ADMIN",
    name: "Platform admin",
    description: "Manages users, messages and the website",
  },
];

export const DEMO_FARMER_PIN = "2580";
export const personaByKey = (key: string) => PERSONAS.find((p) => p.key === key) ?? null;
