import type { AboutText } from "@agrilink/validation";

/** The About page until an admin writes their own. Krio is a draft. */
export const DEFAULT_ABOUT: { en: AboutText; kri: AboutText } = {
  en: {
    title: "About SaloneFarm",
    lead: "SaloneFarm helps farmers in Sierra Leone get paid safely, save at harvest and borrow against their own record.",
    vision:
      "A Sierra Leone where every farmer, in every district, can turn a good harvest into a better life.",
    mission:
      "To give farmers and their co-ops safe payments, savings at harvest and fair credit on any phone, built on records that belong to the farmer.",
    body: `## The problem
Many farmers sell for cash. There is no record of the sale, money is hard to save, and without a record no lender can say yes.

## What we do
When a co-op or buyer pays for a crop, SaloneFarm splits the payment in one go:
- the loan gets repaid
- savings grow
- the co-op gets its dues
- the farmer gets the rest on mobile money, with an SMS that shows every part

Each sale also builds the farmer's Farm Passport. The farmer decides which lender may see it.

## Who it is for
Farmers, co-ops, buyers, lenders, agro-dealers and insurers. Farmers can use any phone.

## What we never do
SaloneFarm never holds your money, and never asks for your PIN by phone, SMS or chat.`,
  },
  kri: {
    title: "Bɔt SaloneFarm",
    lead: "SaloneFarm de ɛp fama dɛn na Salone fɔ gɛt dɛn mɔni sef, sev na avɛst tɛm ɛn lɛnt wit dɛn yon rɛkɔd.",
    vision: "Wan Salone usai ɛni fama, na ɛni distrikt, kin tɔn gud avɛst to bɛtɛ layf.",
    mission:
      "Fɔ gi fama ɛn dɛn ko-op sef pemɛnt, sev na avɛst tɛm ɛn fayn lɔn pan ɛni fon, wit rɛkɔd we na di fama gɛt am.",
    body: `## Di prɔblɛm
Bɔku fama de sɛl fɔ kash. Rɛkɔd nɔ de fɔ di sɛl, i at fɔ sev, ɛn if rɛkɔd nɔ de, lɔn ɔfis nɔ go gri.

## Wetin wi de du
We ko-op ɔ baya pe fɔ krɔp, SaloneFarm de sheb di mɔni wan tɛm:
- di lɔn pe
- di sev grɔ
- di ko-op gɛt in dyuz
- di fama gɛt di rɛst na mobayl mɔni, wit SMS we sho ɔl di pat dɛn

Ɛni sɛl de bil di fama in Fam Paspɔt bak. Na di fama de disayd us lɔn ɔfis kin si am.

## Udat wi mek am fɔ
Fama, ko-op, baya, lɔn ɔfis, agro-dila ɛn inshɔrans kɔmni. Fama kin yuz ɛni fon.

## Wetin wi nɔ de ɛva du
SaloneFarm nɔ de kip yu mɔni, ɛn i nɔ de aks fɔ yu PIN na fon, SMS ɔ chat.`,
  },
};
