# Module 12 — Insurance & Crowdfunding Integrations (Phase 2)

## 1. Purpose

Extend SaloneFarm with two TOR use cases once the core is piloted:

- **Digitally enabled agri-insurance**: weather-index or area-yield micro-insurance bundled with input loans, underwritten by a **licensed insurer**.
- **Crowdfunded input finance**: individuals (including diaspora) co-fund cooperative input-loan pools through a regulated partner, repaid through the same harvest waterfall.

SaloneFarm acts as **distribution and servicing platform only**; it does not underwrite risk or hold investor funds.

## 2. Scope

**In:** insurer/product integration, enrolment (standalone or bundled), premium collection via split rule or loan add-on, trigger data intake, claims/payouts, policy SMS; crowdfunding campaigns per co-op/loan pool, pledges via partner, allocation, repayment distribution, campaign pages.
**Out:** Actuarial pricing, investor licensing (partner's responsibility).

## 3. Dependencies

04, 07, 08, 10, 11, 13. **Regulatory prerequisites:** insurer partnership agreement; crowdfunding only through a licensed/approved partner or under BSL sandbox approval.

## 4. Data model (`prisma/schema/phase2.prisma`)

```prisma
model InsuranceProduct {
  id           String  @id @default(cuid())
  insurerOrgId String
  name         String                 // "Rice Rainfall Cover 2028"
  type         String                 // WEATHER_INDEX, AREA_YIELD, CREDIT_LIFE
  cropIds      String[]
  districtIds  String[]
  premiumPct   Decimal @db.Decimal(5,2)  // of sum insured
  sumInsuredRule String               // e.g. LOAN_AMOUNT, FIXED
  triggerSpec  Json                   // thresholds per district/period
  bundleWithLoanProductIds String[]
  active       Boolean @default(true)
}

model Policy {
  id          String   @id @default(cuid())
  ref         String   @unique
  productId   String
  farmerId    String
  loanId      String?
  sumInsuredLe Decimal @db.Decimal(14,2)
  premiumLe   Decimal  @db.Decimal(14,2)
  premiumPaidLe Decimal @db.Decimal(14,2) @default(0)
  status      String   // QUOTED, ACTIVE, LAPSED, CLAIMED, EXPIRED
  coverFrom   DateTime
  coverTo     DateTime
  insurerPolicyNo String?
}

model TriggerEvent {
  id         String   @id @default(cuid())
  productId  String
  districtId String
  period     String
  source     String   // insurer feed / weather data partner
  data       Json
  triggered  Boolean
  payoutPct  Decimal? @db.Decimal(5,2)
  createdAt  DateTime @default(now())
}

model Claim {
  id        String   @id @default(cuid())
  policyId  String
  triggerEventId String?
  amountLe  Decimal  @db.Decimal(14,2)
  status    String   // PENDING, APPROVED, PAID, REJECTED
  paymentId String?
}

model Campaign {
  id           String   @id @default(cuid())
  cooperativeId String
  partnerOrgId String                 // licensed crowdfunding / finance partner
  title        String
  story        String
  targetLe     Decimal  @db.Decimal(14,2)
  raisedLe     Decimal  @db.Decimal(14,2) @default(0)
  expectedReturnPct Decimal? @db.Decimal(5,2)
  riskDisclosure String
  status       String   // DRAFT, LIVE, FUNDED, DEPLOYED, REPAYING, CLOSED
  opensAt      DateTime
  closesAt     DateTime
}

model Pledge {
  id          String  @id @default(cuid())
  campaignId  String
  backerName  String
  backerContact String
  amountLe    Decimal @db.Decimal(14,2)
  partnerRef  String?                 // funds held by partner
  status      String  // PLEDGED, CONFIRMED, REFUNDED, REPAID
}
// Built later: PledgePayback, PaybackCorrection, PledgeProblem (packages/db/prisma/schema/phase2.prisma)
```

## 5. Business rules

- Insurance enrolment needs simple disclosure (what is covered, premium, cover dates, how payout works) + farmer PIN.
- Premium collection: added to loan (financed) **or** as a `SplitRule` `INSURANCE_PREMIUM`; never deducted without consent.
- Index-trigger payouts are automatic to all active policies in the affected district/period via module 04, with SMS.
- Crowdfunding: funds collected and held by the partner; campaigns show risk disclosure; SaloneFarm shows aggregated, anonymised farmer impact only; repayments from loans in the pool distributed by the partner.

## 6. Step-by-step implementation

1. Partner discovery & agreements (insurer, crowdfunding partner) — **non-technical gate**.
2. Add schema; migrate.
3. Insurer product configuration UI (`/(admin)/insurance/products`).
4. Bundled enrolment in the loan acceptance flow (08) + standalone enrolment (app/USSD).
5. Premium handling (loan add-on or split rule) and policy SMS.
6. Trigger data ingestion endpoint/CSV upload; trigger evaluation job; claims creation; payouts via 04.
7. Insurer reporting (policies, premiums, claims) + reconciliation.
8. Campaign builder for co-ops (with partner approval), public campaign page (artifact-style landing), pledge flow redirecting to partner checkout.
9. Pledge webhooks from partner; campaign progress; deployment to loan pool (08).
10. Repayment reporting to partner.
11. Analytics additions (11): insured farmers, claims paid, crowdfunded volume.

## 7. Acceptance criteria

- No premium or pledge handled outside licensed partners.
- Payouts reach all eligible policyholders automatically after a trigger.
- Disclosures shown and accepted with PIN before enrolment.

## 8. Tests

- Unit: premium and payout calculations; trigger evaluation.
- Integration: bundled enrolment with loan; payout batch idempotency; pledge webhook handling.

## 9. Implementation notes (December 2026)

The software is built. **Going live still needs the contracts and approvals in §3**: the insurer and crowdfunding partner in the demo data are made up.

**Partners** (`/admin/partners`): an insurer or crowdfunding partner can sell or publish only after an admin records its licence as checked. Each partner has its own webhook secret, stored encrypted and shown once.

**Insurance**

- Products: `/admin/insurance`. Weather index (rain) and area yield. `CREDIT_LIFE` is not offered.
- Farmers read the terms and confirm with their PIN in the app (`/farmer/insurance`) or on USSD (Loans → Insurance). With a loan, cover is an unticked choice in the app; accepting a loan offer on USSD has no cover choice.
- Premiums come from sales (split rule `INSURANCE_PREMIUM`), are added to the loan, or are paid with a TenkiPay link. The link does not exist in mock mode. A premium not fully paid before cover starts means no cover, and what was paid goes back.
- Readings: one number per district and month, typed or uploaded as CSV at `/insurer/readings` with a preview of who gets paid, or sent by webhook. A trigger creates claims and pays them through module 04. **A wrong reading can't be undone once payouts have started.**
- Reports and CSV: `/insurer`, `/insurer/policies`, `/admin/insurance`.

**Crowdfunding**

- Co-op drafts a campaign (`/coop/campaigns`), partner and lender both approve, then it is public at `/fund`.
- The risk statement must be accepted before a pledge. The backer pays at the partner's checkout; SaloneFarm never holds the money. `/fund/checkout/[ref]` is a stand-in for the partner's page and exists only in demo mode.
- Public pages show totals, never farmers' names. Pledges and farmer repayments have their own pages, both with filters and CSV:
  - `/partner/pledges`, `/admin/pledges`, `/coop/pledges`: co-ops see amounts, not backers' names. Search by pledge code; partners and SaloneFarm admins also by the partner's payment reference. A campaign or status choice changes the table at once.
  - `/partner/repayments`, `/admin/repayments`, `/coop/repayments`, `/lender/repayments`: the lender and SaloneFarm admins see each payment with the farmer; partners and co-ops see monthly totals. Co-ops don't see totals of fewer than five farmers.
- Backers have no account. Every pledge has a code (`PLG-…`), shown before the backer goes to pay and again on `/fund/thanks/[ref]`. The partner should send the backer to that page after paying. At `/fund/check` the code and the contact together show the status, what was paid back and the campaign's progress. The code is not sent by SMS or email.
- Paybacks to backers come from the partner's system (`pledge.repaid`) or are typed in by the partner at `/partner/pledges`: for one backer, or a total shared by what each one gave. By hand the most is the pledge plus the campaign's expected return, and one payment reference counts once. Backers are paid from what farmers repay: together they can never be marked as paid more than the farmers of that campaign repaid, by hand or by webhook (409). SaloneFarm sends no money. Each payback is a `PledgePayback` row; `Pledge.repaidLe` is their sum.
- Closing a campaign while backers miss money is possible (harvests fail), but the partner sees the amount and must confirm it. After closing no payback can be recorded.

**When backer and partner disagree**

1. The backer opens `/fund/check` with the code and contact and chooses **Report a problem** (`PledgeProblem`). One open problem per pledge, three reports a day.
2. Admins and the partner's staff get a bell notification. The partner answers at `/partner/problems` with what happened and the payment reference as proof (text only, no file).
3. A wrong payback: on the pledge's page (`/partner/pledges/[ref]`) the partner asks for a correction with the right amount and a reason (`PaybackCorrection`). `0` = it never happened. Nothing changes until an admin approves it at `/admin/problems`. More money has the same limits as a new payback, less is always possible, also after the campaign is closed. The first amount, the reason and the decision are kept, and the backer sees that it was corrected.
4. An admin closes the problem with a text for the backer, who reads it at `/fund/check`. No SMS or email is sent.

Every step is in the audit log. SaloneFarm can't refund anybody: the partner holds the money.

**Webhooks**

| From    | URL                                  | Body                                                                                                                                  |
| ------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Partner | `/api/webhooks/crowdfunding/{orgId}` | `eventId`, `type` (`pledge.confirmed`, `pledge.cancelled`, `pledge.refunded`, `pledge.repaid`), `pledgeRef`, `partnerRef`, `amountLe` |
| Insurer | `/api/webhooks/insurance/{orgId}`    | `eventId`, `readings`: 1–200 rows (`packages/validation/src/phase2.ts`)                                                               |

Headers: `x-agrilink-timestamp` (Unix seconds) and `x-agrilink-signature` = hex HMAC-SHA256 of `{timestamp}.{raw body}` with the partner's secret. Old timestamps are refused, and an `eventId` that already succeeded does nothing.

**Not built:** step 11 (analytics) belongs to module 11, which has not been started.
