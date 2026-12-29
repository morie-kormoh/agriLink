import { IntlMessageFormat } from "intl-messageformat";
import { toGsm } from "./gsm";

/**
 * Built-in SMS templates (module 10): English and Krio side by side, in ICU MessageFormat.
 * An admin can change the wording in /admin/templates; the text here stays the fallback.
 * Krio is a DRAFT until native speakers review it. SMS are converted to plain GSM letters on sending.
 */
type TemplateLocale = "en" | "kri";
/** A value, or one value per language (for text parts such as "Savings Le 600"). */
export type TemplateVar = string | number | Record<TemplateLocale, string>;

export interface SmsTemplate {
  /** REMINDER: only 07:00–20:00 and at most one a day per phone. */
  category: "TRANSACTIONAL" | "REMINDER";
  /** Contains a one-time code: masked in the log after sending, never resent, not shown in the bell. */
  sensitive?: boolean;
  /** Page the in-app notification opens. */
  href?: string;
  body: Record<TemplateLocale, string>;
  /** Realistic long values: used for the preview and the length check in CI. */
  sample: Record<string, TemplateVar>;
}

const define = <T extends Record<string, SmsTemplate>>(t: T) => t;

export const SMS_TEMPLATES = define({
  "auth.otp": {
    category: "TRANSACTIONAL",
    sensitive: true,
    body: {
      en: "Your SaloneFarm code is {code}. It expires in 5 minutes. Never share it with anyone.",
      kri: "SaloneFarm kod: {code}. I go dɔn na 5 minit. Nɔ sheb am wit ɛnibɔdi.",
    },
    sample: { code: "482913" },
  },
  "farmer.welcome": {
    category: "TRANSACTIONAL",
    href: "/farmer",
    body: {
      en: "Welcome to SaloneFarm, {name}. Your SaloneFarm ID is {id}. Keep this ID for payments, savings and loans.",
      kri: "Wɛlkɔm na SaloneFarm, {name}. Yu SaloneFarm ID na {id}. Kip dis ID fɔ pemɛnt, sev ɛn lɔn.",
    },
    sample: { name: "Aminata Mariama Sesay", id: "AP-BOM-000123" },
  },
  "purchase.receipt": {
    category: "TRANSACTIONAL",
    href: "/farmer/sales",
    body: {
      en: "SaloneFarm: {org} bought {qty}{bags, select, 0 {} other { ({bags} bags)}} {crop}{grade, select, none {} other { grade {grade}}} @ {price} = {gross}. {deductions, select, none {} other {Deductions {deductions}. }}Net {net}. Reply 1 to confirm, 2 to report a problem. Ref {ref}",
      kri: "SaloneFarm: {org} bay {qty}{bags, select, 0 {} other { ({bags} bag)}} {crop}{grade, select, none {} other { kwaliti {grade}}} @ {price} = {gross}. {deductions, select, none {} other {Wetin kɔmɔt {deductions}. }}Nɛt {net}. Ansa 1 fɔ kɔnfɔm, 2 fɔ ripɔt prɔblɛm. Ref {ref}",
    },
    sample: {
      org: "Bombali Rice Farmers Co-op",
      qty: "1250kg",
      bags: "25",
      crop: "Palm oil",
      grade: "A",
      price: "Le 14.50",
      gross: "Le 18,125",
      deductions: "Le 125",
      net: "Le 18,000",
      ref: "PUR-000123",
    },
  },
  "payment.receipt": {
    category: "TRANSACTIONAL",
    href: "/farmer/payments",
    body: {
      en: "SaloneFarm: {org} paid {net} for {qty} {crop}. {breakdown}. Ref {ref}",
      kri: "SaloneFarm: {org} pe {net} fɔ {qty} {crop}. {breakdown}. Ref {ref}",
    },
    sample: {
      org: "Bombali Rice Farmers Co-op",
      net: "Le 18,000",
      qty: "1250kg",
      crop: "Palm oil",
      breakdown: {
        en: "Loan repayment Le 1,200, Savings Le 2,700, Co-op dues Le 360, You Le 13,740",
        kri: "Lɔn pe-bak Le 1,200, Sev Le 2,700, Ko-op dyuz Le 360, Yu Le 13,740",
      },
      ref: "PAY-000123",
    },
  },
  "savings.credit": {
    category: "TRANSACTIONAL",
    href: "/farmer/savings",
    body: {
      en: "SaloneFarm: {amount} saved to {name}. Total {total}.{unlocks, select, none {} other { Unlocks {unlocks} for planting.}}{goal, select, yes { Goal reached - well done!} other {}}",
      kri: "SaloneFarm: {amount} dɔn sev na {name}. Tɔtal {total}.{unlocks, select, none {} other { I go opin {unlocks} fɔ plantin.}}{goal, select, yes { Yu dɔn rich yu gol - wɛldɔn!} other {}}",
    },
    sample: {
      amount: "Le 2,700",
      name: "Harvest Lock",
      total: "Le 14,850",
      unlocks: "15/04/2027",
      goal: "yes",
    },
  },
  "savings.releaseSoon": {
    category: "REMINDER",
    href: "/farmer/savings",
    body: {
      en: "SaloneFarm: your savings of {amount} ({ref}) will be paid to your mobile money on {date} for planting.",
      kri: "SaloneFarm: yu sev, {amount} ({ref}), go go na yu mobayl mɔni pan {date} fɔ plantin.",
    },
    sample: { amount: "Le 14,850", ref: "SAV-000123", date: "15/04/2027" },
  },
  "consent.request": {
    category: "TRANSACTIONAL",
    href: "/farmer/passport",
    body: {
      en: "SaloneFarm: {org} wants to see {scope} to {purpose} for {months} months. Open SaloneFarm to accept or decline. Ref {ref}",
      kri: "SaloneFarm: {org} want si {scope} fɔ {purpose} fɔ {months} mɔnt. Opin SaloneFarm fɔ gri ɔ nɔ gri. Ref {ref}",
    },
    sample: {
      org: "Rokel Community Bank",
      scope: {
        en: "your SaloneFarm passport (score, sales, savings and repayments)",
        kri: "yu SaloneFarm paspɔt (skɔ, sɛl, sev ɛn pe-bak)",
      },
      purpose: "assess an input loan for the main season",
      months: "12",
      ref: "CON-000123",
    },
  },
  "voucher.issued": {
    category: "TRANSACTIONAL",
    href: "/farmer/loans",
    body: {
      en: "SaloneFarm input voucher: {code}, {amount}, valid to {date} at {dealers, select, any {registered agro-dealers} other {{dealers}}}. Show this code to the dealer. Never share the confirmation code you get by SMS with anyone else.",
      kri: "SaloneFarm input vawcha: {code}, {amount}, i gud te {date} na {dealers, select, any {agro-dila dɛn we rejista} other {{dealers}}}. Sho dis kod to di dila. Nɔ ɛva sheb di kɔnfɔm kod we yu gɛt na SMS wit ɛnibɔdi.",
    },
    sample: {
      code: "AGL-7K2M-9QXD",
      amount: "Le 3,500",
      date: "30/06/2027",
      dealers: "Makeni Agro Inputs, Port Loko Seeds",
    },
  },
  "loan.repaid": {
    category: "TRANSACTIONAL",
    href: "/farmer/loans",
    body: {
      en: "SaloneFarm: {amount} paid to your loan {ref}. Remaining {left}.{full, select, late { Loan fully repaid - thank you!} ontime { Loan fully repaid! Your new limit is {limit}.} other {}}",
      kri: "SaloneFarm: {amount} dɔn pe fɔ yu lɔn {ref}. Wetin lɛf: {left}.{full, select, late { Yu dɔn pe di lɔn ɔl - tɛnki!} ontime { Yu dɔn pe di lɔn ɔl! Yu nyu limit na {limit}.} other {}}",
    },
    sample: {
      amount: "Le 1,200",
      ref: "LN-000123",
      left: "Le 0",
      full: "ontime",
      limit: "Le 5,250",
    },
  },
  "loan.dueSoon": {
    category: "REMINDER",
    href: "/farmer/loans",
    body: {
      en: "SaloneFarm reminder: loan {ref} is due on {date}. {amount} left to repay.",
      kri: "SaloneFarm rimayn: lɔn {ref} fɔ pe pan {date}. {amount} lɛf fɔ pe.",
    },
    sample: { ref: "LN-000123", date: "31/01/2027", amount: "Le 3,850" },
  },
  "loan.late": {
    category: "REMINDER",
    href: "/farmer/loans",
    body: {
      en: "SaloneFarm: loan {ref} is {days} days past due. {amount} is still owed. Sell through SaloneFarm or pay by mobile money to repay. Call your co-op if you need help.",
      kri: "SaloneFarm: lɔn {ref} dɔn pas di dey wit {days} de. {amount} stil lɛf fɔ pe. Sɛl tru SaloneFarm ɔ pe wit mobayl mɔni. Kɔl yu ko-op if yu nid ɛp.",
    },
    sample: { ref: "LN-000123", days: "15", amount: "Le 3,850" },
  },
  "loan.stillOwed": {
    category: "REMINDER",
    href: "/farmer/loans",
    body: {
      en: "SaloneFarm reminder: loan {ref} still has {amount} to repay. Call your co-op if you need help.",
      kri: "SaloneFarm rimayn: lɔn {ref} stil gɛt {amount} fɔ pe. Kɔl yu ko-op if yu nid ɛp.",
    },
    sample: { ref: "LN-000123", amount: "Le 3,850" },
  },
  "season.summary": {
    category: "TRANSACTIONAL",
    href: "/farmer/records",
    body: {
      en: "SaloneFarm {year} {season, select, MAIN {main} other {dry}} season: {name}, you spent {spent} and sold {sold}{kg, select, 0 {} other { ({kg}kg)}}. Net {net}. Keep recording to grow your SaloneFarm score.",
      kri: "SaloneFarm {year} {season, select, MAIN {men} other {drɛy}} sizin: {name}, yu spɛn {spent} ɛn sɛl {sold}{kg, select, 0 {} other { ({kg}kg)}}. Nɛt {net}. Kip fɔ rayt fɔ mek yu SaloneFarm skɔ grɔ.",
    },
    sample: {
      year: "2026",
      season: "MAIN",
      name: "Aminata",
      spent: "Le 11,300",
      sold: "Le 28,000",
      kg: "2,250",
      net: "Le 16,700",
    },
  },
  "market.backInStock": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm Market: {title} is back in stock at {shop}, {price} per {unit}. Order: {url}",
      kri: "SaloneFarm Makit: {title} dɔn kam bak na {shop}, {price} fɔ wan {unit}. Ɔda: {url}",
    },
    sample: {
      title: "NPK 15-15-15 fertiliser",
      shop: "Makeni Agro Inputs",
      price: "Le 850",
      unit: "50 kg bag",
      url: "https://salonefarm.example/market/p/npk-15-15-15",
    },
  },
  // Accounts
  "account.invite": {
    category: "TRANSACTIONAL",
    sensitive: true,
    body: {
      en: "SaloneFarm: you've been invited to join {org}. Open {url} to accept (valid 7 days).",
      kri: "SaloneFarm: dɛn invayt yu fɔ jɔyn {org}. Opin {url} fɔ gri (i gud fɔ 7 de).",
    },
    sample: {
      org: "Bombali Rice Farmers Co-op",
      url: "https://salonefarm.example/invite/3kD9sLq0Zx8Vb2Nn5Rt7Yp1Wc4Hj6Mf0Ga9Ue2Io8",
    },
  },
  "account.pinChanged": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm: your PIN was changed. If this wasn't you, contact your cooperative or SaloneFarm support now.",
      kri: "SaloneFarm: dɛn chenj yu PIN. If nɔto yu, kɔl yu ko-op ɔ SaloneFarm sɔpɔt naw naw.",
    },
    sample: {},
  },
  "account.pinLocked": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm: your PIN is locked for 30 minutes after 3 wrong attempts. If this wasn't you, contact your cooperative.",
      kri: "SaloneFarm: yu PIN dɔn lɔk fɔ 30 minit afta 3 rɔng tray. If nɔto yu, kɔl yu ko-op.",
    },
    sample: {},
  },
  // Purchases
  "purchase.cancelled": {
    category: "TRANSACTIONAL",
    href: "/farmer/sales",
    body: {
      en: "SaloneFarm: purchase {ref} ({amount}) was cancelled. Reason: {reason}",
      kri: "SaloneFarm: dɛn kansul di bay {ref} ({amount}). Rizin: {reason}",
    },
    sample: {
      ref: "PUR-000123",
      amount: "Le 18,000",
      reason: "The weight was entered twice by mistake",
    },
  },
  "purchase.confirmed": {
    category: "TRANSACTIONAL",
    href: "/farmer/sales",
    body: {
      en: "SaloneFarm: thank you, purchase {ref} confirmed.",
      kri: "SaloneFarm: tɛnki, di bay {ref} dɔn kɔnfɔm.",
    },
    sample: { ref: "PUR-000123" },
  },
  "purchase.disputed": {
    category: "TRANSACTIONAL",
    href: "/farmer/sales",
    body: {
      en: "SaloneFarm: we received your report on {ref}. Payment is on hold until your cooperative reviews it.",
      kri: "SaloneFarm: wi gɛt yu ripɔt pan {ref}. Pemɛnt de ol te yu ko-op chɛk am.",
    },
    sample: { ref: "PUR-000123" },
  },
  "purchase.reviewed": {
    category: "TRANSACTIONAL",
    href: "/farmer/sales",
    body: {
      en: "SaloneFarm: {upheld, select, yes {your report on {ref} was accepted. The purchase was cancelled. {note}} other {your report on {ref} was reviewed: {note}. Payment will continue.}}",
      kri: "SaloneFarm: {upheld, select, yes {dɛn gri wit yu ripɔt pan {ref}. Dɛn kansul di bay. {note}} other {dɛn chɛk yu ripɔt pan {ref}: {note}. Pemɛnt go go bifo.}}",
    },
    sample: { upheld: "yes", ref: "PUR-000123", note: "We counted the bags again with the agent" },
  },
  "reply.problem": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm: {message}",
      kri: "SaloneFarm: {message}",
    },
    sample: {
      message: {
        en: "We could not find a purchase to confirm.",
        kri: "Wi nɔ fɛn di bay fɔ kɔnfɔm.",
      },
    },
  },
  // Pay links (module 04)
  "pay.link": {
    category: "TRANSACTIONAL",
    href: "/farmer/payments",
    body: {
      en: "SaloneFarm: pay {amount} for {what} with TenkiPay: {url} Ref {ref}",
      kri: "SaloneFarm: pe {amount} fɔ {what} wit TenkiPay: {url} Ref {ref}",
    },
    sample: {
      amount: "Le 1,200",
      what: {
        en: "loan LN-000123 (Rokel Community Bank)",
        kri: "lɔn LN-000123 (Rokel Community Bank)",
      },
      url: "https://checkout.tenkipay.example/s/cs_9f8e7d6c5b4a",
      ref: "COL-000123",
    },
  },
  // Savings and groups
  "savings.lockOpened": {
    category: "TRANSACTIONAL",
    href: "/farmer/savings",
    body: {
      en: "SaloneFarm: Harvest Lock opened. {pct}% of each sale will be saved with {product}{date, select, none {} other { and unlocks {date} for planting}}. Ref {ref}",
      kri: "SaloneFarm: Avɛst Lɔk dɔn opin. {pct}% pan ɛni sɛl go sev wit {product}{date, select, none {} other { ɛn i go opin {date} fɔ plantin}}. Ref {ref}",
    },
    sample: { pct: "15", product: "Harvest Lock - Rice", date: "15/04/2027", ref: "SAV-000123" },
  },
  "savings.goalOpened": {
    category: "TRANSACTIONAL",
    href: "/farmer/savings",
    body: {
      en: 'SaloneFarm: Savings goal "{goal}" ({amount}) opened. {pct}% of each sale will be saved. Ref {ref}',
      kri: 'SaloneFarm: Yu dɔn opin sev fɔ "{goal}" ({amount}). {pct}% pan ɛni sɛl go sev. Ref {ref}',
    },
    sample: {
      goal: "School fees for the children",
      amount: "Le 4,500",
      pct: "10",
      ref: "SAV-000123",
    },
  },
  "savings.released": {
    category: "TRANSACTIONAL",
    href: "/farmer/savings",
    body: {
      en: "SaloneFarm: {amount} from your {name} savings has been paid to your mobile money. Good luck with planting!",
      kri: "SaloneFarm: {amount} frɔm yu {name} sev dɔn go na yu mobayl mɔni. Gud lɔk wit di plantin!",
    },
    sample: { amount: "Le 14,850", name: { en: "Harvest Lock", kri: "Avɛst Lɔk" } },
  },
  "savings.early": {
    category: "TRANSACTIONAL",
    href: "/farmer/savings",
    body: {
      en: "SaloneFarm: early withdrawal of {amount} paid to your mobile money (fee {fee}). Savings left: {left}.",
      kri: "SaloneFarm: di mɔni we yu pul bifo tɛm, {amount}, dɔn go na yu mobayl mɔni (fi {fee}). Sev we lɛf: {left}.",
    },
    sample: { amount: "Le 2,000", fee: "Le 100", left: "Le 12,750" },
  },
  "group.payout": {
    category: "TRANSACTIONAL",
    href: "/farmer/savings",
    body: {
      en: "SaloneFarm: {group} paid you the period {period} pot of {amount}.",
      kri: "SaloneFarm: {group} pe yu di pɔt fɔ pɛriɔd {period}: {amount}.",
    },
    sample: { group: "Masongbo Women's VSLA", period: "12", amount: "Le 1,500" },
  },
  "group.statement": {
    category: "TRANSACTIONAL",
    href: "/farmer/savings",
    body: {
      en: "SaloneFarm {group}: your total savings this cycle is {amount}.",
      kri: "SaloneFarm {group}: ɔl wetin yu sev dis rawnd na {amount}.",
    },
    sample: { group: "Masongbo Women's VSLA", amount: "Le 1,300" },
  },
  // Passport
  "score.changed": {
    category: "TRANSACTIONAL",
    href: "/farmer/passport",
    body: {
      en: "SaloneFarm: your score is now {score} ({band}).{tip, select, yes { Open SaloneFarm to see how to add points.} other {}}",
      kri: "SaloneFarm: yu skɔ na {score} naw ({band}).{tip, select, yes { Opin SaloneFarm fɔ si aw fɔ ad pɔynt.} other {}}",
    },
    sample: { score: "72", band: { en: "Good", kri: "I gud" }, tip: "yes" },
  },
  "passport.viewed": {
    category: "TRANSACTIONAL",
    href: "/farmer/passport",
    body: {
      en: "SaloneFarm: {org} viewed your SaloneFarm passport (you allowed this until {date}). You can stop it anytime in SaloneFarm.",
      kri: "SaloneFarm: {org} luk yu SaloneFarm paspɔt (yu gri te {date}). Yu kin stɔp am ɛnitɛm na SaloneFarm.",
    },
    sample: { org: "Rokel Community Bank", date: "30/06/2027" },
  },
  // Loans and vouchers
  "loan.received": {
    category: "TRANSACTIONAL",
    href: "/farmer/loans",
    body: {
      en: "SaloneFarm: your application {ref} for {amount} with {lender} was received. We will SMS you when it is approved.",
      kri: "SaloneFarm: wi gɛt yu aplikeshɔn {ref} fɔ {amount} wit {lender}. Wi go SMS yu we dɛn apruv am.",
    },
    sample: { ref: "LN-000123", amount: "Le 3,500", lender: "Rokel Community Bank" },
  },
  "loan.offered": {
    category: "TRANSACTIONAL",
    href: "/farmer/loans",
    body: {
      en: "SaloneFarm: {lender} offers you an input loan of {amount}. Open SaloneFarm > Loans to read the terms and accept. Ref {ref}",
      kri: "SaloneFarm: {lender} de ɔfa yu input lɔn fɔ {amount}. Opin SaloneFarm > Lɔn fɔ rid di tɔm dɛn ɛn gri. Ref {ref}",
    },
    sample: { ref: "LN-000123", amount: "Le 3,500", lender: "Rokel Community Bank" },
  },
  "loan.declined": {
    category: "TRANSACTIONAL",
    href: "/farmer/loans",
    body: {
      en: "SaloneFarm: {lender} could not approve loan {ref}. Keep selling and saving through SaloneFarm to raise your score.",
      kri: "SaloneFarm: {lender} nɔ ebul apruv lɔn {ref}. Kip fɔ sɛl ɛn sev tru SaloneFarm fɔ mek yu skɔ go ɔp.",
    },
    sample: { ref: "LN-000123", lender: "Rokel Community Bank" },
  },
  "loan.newDueDate": {
    category: "TRANSACTIONAL",
    href: "/farmer/loans",
    body: {
      en: "SaloneFarm: {lender} offers to move the due date of loan {ref} to {date}. No extra fee. Open SaloneFarm > Loans to accept.",
      kri: "SaloneFarm: {lender} de ɔfa fɔ muf di dey fɔ pe lɔn {ref} to {date}. No ɛkstra fi. Opin SaloneFarm > Lɔn fɔ gri.",
    },
    sample: { ref: "LN-000123", lender: "Rokel Community Bank", date: "30/06/2027" },
  },
  "voucher.code": {
    category: "TRANSACTIONAL",
    sensitive: true,
    body: {
      en: "SaloneFarm: {dealer} wants to use {amount} of your voucher for {items}. If you agree, give them this code: {code}. It expires in 5 minutes.",
      kri: "SaloneFarm: {dealer} want yuz {amount} pan yu vawcha fɔ {items}. If yu gri, gi dɛn dis kod: {code}. I go dɔn na 5 minit.",
    },
    sample: {
      dealer: "Makeni Agro Inputs",
      amount: "Le 2,550",
      items: "NPK 15-15-15 50kg x2, NERICA rice seed 25kg x1",
      code: "482913",
    },
  },
  "voucher.used": {
    category: "TRANSACTIONAL",
    href: "/farmer/loans",
    body: {
      en: "SaloneFarm: you used {amount} of your input voucher at {dealer}. Left on voucher: {left}. Ref {ref}",
      kri: "SaloneFarm: yu yuz {amount} pan yu input vawcha na {dealer}. Wetin lɛf pan di vawcha: {left}. Ref {ref}",
    },
    sample: { amount: "Le 2,550", dealer: "Makeni Agro Inputs", left: "Le 950", ref: "RDM-000123" },
  },
  "voucher.expired": {
    category: "TRANSACTIONAL",
    href: "/farmer/loans",
    body: {
      en: "SaloneFarm: your input voucher {code} expired. The unused {amount} is not charged to you.",
      kri: "SaloneFarm: yu input vawcha {code} dɔn ɛkspay. Dɛn nɔ go chaj yu fɔ di {amount} we yu nɔ yuz.",
    },
    sample: { code: "AGL-7K2M-9QXD", amount: "Le 950" },
  },
  "voucher.settled": {
    category: "TRANSACTIONAL",
    href: "/dealer/settlements",
    body: {
      en: "SaloneFarm: {amount} settled to your mobile money for voucher redemption {ref}.",
      kri: "SaloneFarm: {amount} dɔn go na yu mobayl mɔni fɔ vawcha {ref}.",
    },
    sample: { amount: "Le 2,550", ref: "RDM-000123" },
  },
  // SaloneFarm Market (module 14)
  "market.pay": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm Market: pay {amount} for {ref} with TenkiPay: {url} We hold your order for {minutes} minutes.",
      kri: "SaloneFarm Makit: pe {amount} fɔ {ref} wit TenkiPay: {url} Wi go ol yu ɔda fɔ {minutes} minit.",
    },
    sample: {
      ref: "MKT-000123",
      amount: "Le 1,700",
      url: "https://checkout.tenkipay.example/s/cs_9f8e7d6c5b4a",
      minutes: "30",
    },
  },
  "market.pickupCode": {
    category: "TRANSACTIONAL",
    sensitive: true,
    body: {
      en: "SaloneFarm Market: {ref} confirmed. Your pickup code is {code}. {delivery, select, yes {Give it to the seller when your order is delivered} other {Show it at {place}}}. Never share it before you receive your goods.",
      kri: "SaloneFarm Makit: {ref} dɔn kɔnfɔm. Yu pikɔp kod na {code}. {delivery, select, yes {Gi di sɛla we yu ɔda rich} other {Sho am na {place}}}. Nɔ gi ɛnibɔdi bifo yu gɛt yu tin dɛn.",
    },
    sample: {
      ref: "MKT-000123",
      code: "482913",
      delivery: "no",
      place: "Makeni Agro Inputs, 12 Lunsar Road, Makeni",
    },
  },
  "market.newOrder": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm Market: new order {ref} from {customer}: {items}. Total {total}. Open SaloneFarm to prepare it.",
      kri: "SaloneFarm Makit: nyu ɔda {ref} frɔm {customer}: {items}. Tɔtal {total}. Opin SaloneFarm fɔ rɛdi am.",
    },
    sample: {
      ref: "MKT-000123",
      customer: "Hawa Kamara",
      items: "2 50 kg bag NPK 15-15-15 fertiliser, 1 bag NERICA rice seed",
      total: "Le 1,700",
    },
  },
  "market.soldOut": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm Market: we received {amount} for {ref}, but the goods were sold while you paid. {shop} will refund you.",
      kri: "SaloneFarm Makit: wi gɛt {amount} fɔ {ref}, bɔt dɛn sɛl di tin dɛn we yu de pe. {shop} go gi yu yu mɔni bak.",
    },
    sample: { ref: "MKT-000123", amount: "Le 1,700", shop: "Makeni Agro Inputs" },
  },
  "market.refundCustomer": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm Market: {ref} was paid after its hold expired and the stock was gone. Refund {amount} to {customer} and mark it refunded in SaloneFarm.",
      kri: "SaloneFarm Makit: dɛn pe {ref} afta di ol tɛm dɔn ɛn di stɔk nɔ de igen. Gi {customer} {amount} bak ɛn mak am na SaloneFarm.",
    },
    sample: { ref: "MKT-000123", amount: "Le 1,700", customer: "Hawa Kamara" },
  },
  "market.expired": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm Market: {ref} was cancelled because it was not paid in time. You can order again.",
      kri: "SaloneFarm Makit: {ref} kansul bikɔs yu nɔ pe na tɛm. Yu kin ɔda bak.",
    },
    sample: { ref: "MKT-000123" },
  },
  "market.ready": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm Market: {delivery, select, yes {{ref} is on its way from {place}. Give your pickup code to the seller when you receive it.} other {{ref} is ready at {place}. Bring your pickup code.}}",
      kri: "SaloneFarm Makit: {delivery, select, yes {{ref} de kam frɔm {place}. Gi di sɛla yu pikɔp kod we yu gɛt am.} other {{ref} rɛdi na {place}. Bring yu pikɔp kod.}}",
    },
    sample: {
      ref: "MKT-000123",
      delivery: "no",
      place: "Makeni Agro Inputs, 12 Lunsar Road, Makeni (Mon-Sat 8:00-17:00)",
    },
  },
  "market.completed": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm Market: {ref} completed. Thank you for buying from {shop} on SaloneFarm Market.",
      kri: "SaloneFarm Makit: {ref} dɔn. Tɛnki fɔ bay frɔm {shop} na SaloneFarm Makit.",
    },
    sample: { ref: "MKT-000123", shop: "Makeni Agro Inputs" },
  },
  "market.cancelled": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm Market: {ref} was cancelled: {reason}.{refund, select, none {} other { {shop} will refund {refund}.}}",
      kri: "SaloneFarm Makit: {ref} kansul: {reason}.{refund, select, none {} other { {shop} go gi yu {refund} bak.}}",
    },
    sample: {
      ref: "MKT-000123",
      reason: "The seller has no more stock",
      refund: "Le 1,700",
      shop: "Makeni Agro Inputs",
    },
  },
  "market.cancelledSeller": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm Market: {ref} was cancelled by the {by, select, customer {customer} other {SaloneFarm team}}: {reason}.{refund, select, none {} other { Refund {refund} to the customer.}}",
      kri: "SaloneFarm Makit: {by, select, customer {di kɔstɔma} other {SaloneFarm tim}} kansul {ref}: {reason}.{refund, select, none {} other { Gi di kɔstɔma {refund} bak.}}",
    },
    sample: {
      ref: "MKT-000123",
      by: "customer",
      reason: "I bought it somewhere else",
      refund: "Le 1,700",
    },
  },
  "market.refunded": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm Market: {shop} refunded {amount} for {ref}.",
      kri: "SaloneFarm Makit: {shop} gi yu {amount} bak fɔ {ref}.",
    },
    sample: { ref: "MKT-000123", shop: "Makeni Agro Inputs", amount: "Le 1,700" },
  },
  "market.shopApproved": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm Market: your shop {shop} is approved. Customers can now see your published products.",
      kri: "SaloneFarm Makit: dɛn dɔn apruv yu shɔp {shop}. Kɔstɔma dɛn kin si yu tin dɛn naw.",
    },
    sample: { shop: "Makeni Agro Inputs" },
  },
  // Insurance (module 12)
  "insurance.agreed": {
    category: "TRANSACTIONAL",
    href: "/farmer/insurance",
    body: {
      en: "SaloneFarm: you asked for {product}. The premium of {premium} comes from your sales before {date}, or pay it in the app. Cover starts only when it is fully paid. Ref {ref}",
      kri: "SaloneFarm: yu dɔn aks fɔ {product}. Di primiɔm, {premium}, go kɔmɔt na yu sɛl bifo {date}, ɔ pe am na di app. Di kɔva go stat we yu dɔn pe am ɔl. Ref {ref}",
    },
    sample: {
      product: "Rice Rain Cover 2027",
      premium: "Le 120",
      date: "01/05/2027",
      ref: "POL-000123",
    },
  },
  "insurance.active": {
    category: "TRANSACTIONAL",
    href: "/farmer/insurance",
    body: {
      en: "SaloneFarm: you are covered by {insurer} for {product}: up to {sum}, from {from} to {to}. If the cover pays out, the money goes to your mobile money by itself. Ref {ref}",
      kri: "SaloneFarm: {insurer} dɔn kɔva yu fɔ {product}: te rich {sum}, frɔm {from} to {to}. If di kɔva pe, di mɔni go go na yu mobayl mɔni insɛf. Ref {ref}",
    },
    sample: {
      insurer: "Salone Insurance (demo)",
      product: "Rice Rain Cover 2027",
      sum: "Le 1,500",
      from: "01/05/2027",
      to: "31/10/2027",
      ref: "POL-000123",
    },
  },
  "insurance.lapsed": {
    category: "TRANSACTIONAL",
    href: "/farmer/insurance",
    body: {
      en: "SaloneFarm: {product} ({ref}) did not start because the premium was not paid in time. You owe nothing for it.{refund, select, none {} other { {refund} will be sent back to you.}}",
      kri: "SaloneFarm: {product} ({ref}) nɔ stat bikɔs di primiɔm nɔ pe na tɛm. Yu nɔ ol natin fɔ am.{refund, select, none {} other { {refund} go kam bak to yu.}}",
    },
    sample: { product: "Rice Rain Cover 2027", ref: "POL-000123", refund: "Le 45" },
  },
  "insurance.refunded": {
    category: "TRANSACTIONAL",
    href: "/farmer/insurance",
    body: {
      en: "SaloneFarm: {amount} of your premium for {ref} was sent back to your mobile money.",
      kri: "SaloneFarm: {amount} pan yu primiɔm fɔ {ref} dɔn go bak na yu mobayl mɔni.",
    },
    sample: { amount: "Le 45", ref: "POL-000123" },
  },
  "insurance.claimPaid": {
    category: "TRANSACTIONAL",
    href: "/farmer/insurance",
    body: {
      en: "SaloneFarm: {insurer} paid you {amount} because of {cause} in {district}. You did not need to do anything. Ref {ref}",
      kri: "SaloneFarm: {insurer} pe yu {amount} bikɔs ɔf {cause} na {district}. Yu nɔ nid fɔ du natin. Ref {ref}",
    },
    sample: {
      insurer: "Salone Insurance (demo)",
      amount: "Le 750",
      cause: { en: "too little rain (62 mm, June 2027)", kri: "smɔl ren (62 mm, June 2027)" },
      district: "Western Area Rural",
      ref: "CLM-000123",
    },
  },
  "insurance.claimWaiting": {
    category: "TRANSACTIONAL",
    href: "/farmer/profile",
    body: {
      en: "SaloneFarm: your insurance has {amount} for you ({ref}), but you have no mobile money number with us. Add one in the app or ask your co-op.",
      kri: "SaloneFarm: yu inshɔrans gɛt {amount} fɔ yu ({ref}), bɔt wi nɔ gɛt yu mobayl mɔni nɔmba. Put am na di app ɔ aks yu ko-op.",
    },
    sample: { amount: "Le 750", ref: "CLM-000123" },
  },
  // Answers to USSD requests and SMS keywords (module 09)
  "support.reply": {
    category: "TRANSACTIONAL",
    href: "/messages",
    body: {
      en: "SaloneFarm answered your message. Read it here: {url}",
      kri: "SaloneFarm dɔn ansa yu mɛsej. Rid am na ya: {url}",
    },
    sample: { url: "https://salonefarm.example.com/messages" },
  },
  /** For visitors without an account. The link opens their conversation, so it is masked after sending. */
  "support.replyGuest": {
    category: "TRANSACTIONAL",
    sensitive: true,
    body: {
      en: "SaloneFarm answered your message. Read it here: {url}",
      kri: "SaloneFarm dɔn ansa yu mɛsej. Rid am na ya: {url}",
    },
    sample: {
      url: "https://salonefarm.example.com/contact/chat/cm1abcdefghijklmnopqrstuv.0123456789abcdef0123456789abcdef",
    },
  },
  /** For admins, under the bell only. */
  "support.new": {
    category: "TRANSACTIONAL",
    href: "/admin/messages",
    body: {
      en: "New message from {name}",
      kri: "Nyu mɛsej frɔm {name}",
    },
    sample: { name: "Aminata Mariama Sesay" },
  },
  /** Problems with a pledge and wrong paybacks (module 12): under the bell only, for staff. */
  "pledge.problem": {
    category: "TRANSACTIONAL",
    body: {
      en: "A backer reported a problem with pledge {ref}",
      kri: "Sɔmbɔdi ripɔt prɔblɛm pan prɔmis {ref}",
    },
    sample: { ref: "PLG-1A2B3C4D5E" },
  },
  "pledge.problemAnswered": {
    category: "TRANSACTIONAL",
    body: {
      en: "{partner} answered the problem with pledge {ref}",
      kri: "{partner} dɔn ansa di prɔblɛm pan prɔmis {ref}",
    },
    sample: { partner: "FundSalone", ref: "PLG-1A2B3C4D5E" },
  },
  "payback.correction": {
    category: "TRANSACTIONAL",
    body: {
      en: "{partner} asks to correct a payback of pledge {ref}",
      kri: "{partner} want fɔ kɔrɛkt pe-bak pan prɔmis {ref}",
    },
    sample: { partner: "FundSalone", ref: "PLG-1A2B3C4D5E" },
  },
  "payback.correctionDecided": {
    category: "TRANSACTIONAL",
    body: {
      en: "The correction for pledge {ref} was {approved, select, yes {approved} other {declined}}",
      kri: "Di kɔrɛkshɔn fɔ prɔmis {ref}: {approved, select, yes {dɛn gri} other {dɛn nɔ gri}}",
    },
    sample: { ref: "PLG-1A2B3C4D5E", approved: "yes" },
  },
  "reply.balance": {
    category: "TRANSACTIONAL",
    href: "/farmer/payments",
    body: {
      en: "SaloneFarm: {name}, you have received {total} in total. {last, select, none {No payments yet.} other {Last: {last}.}} More: dial {ussd}",
      kri: "SaloneFarm: {name}, ɔl di mɔni we yu dɔn gɛt na {total}. {last, select, none {No pemɛnt yet.} other {Las wan: {last}.}} Fɔ mɔ: dayal {ussd}",
    },
    sample: {
      name: "Aminata",
      total: "Le 48,250",
      last: "05/12 Le 13,740; 21/11 Le 8,300; 02/11 Le 6,120",
      ussd: "*789#",
    },
  },
  "reply.savings": {
    category: "TRANSACTIONAL",
    href: "/farmer/savings",
    body: {
      en: "SaloneFarm: {list, select, none {you have no savings yet. Open Harvest Lock at your co-op or in the app.} other {your savings: {list}.}} More: dial {ussd}",
      kri: "SaloneFarm: {list, select, none {yu nɔ gɛt sev yet. Opin Avɛst Lɔk na yu ko-op ɔ na di app.} other {yu sev: {list}.}} Fɔ mɔ: dayal {ussd}",
    },
    sample: { list: "Harvest Lock Le 14,850; School fees Le 2,100", ussd: "*789#" },
  },
  "reply.loan": {
    category: "TRANSACTIONAL",
    href: "/farmer/loans",
    body: {
      en: "SaloneFarm: {list, select, none {you have no open loan.} other {{list}.}} More: dial {ussd}",
      kri: "SaloneFarm: {list, select, none {yu nɔ gɛt lɔn we opin.} other {{list}.}} Fɔ mɔ: dayal {ussd}",
    },
    sample: {
      list: {
        en: "LN-000123: Le 3,850 to repay by 31/01/2027",
        kri: "LN-000123: Le 3,850 fɔ pe bifo 31/01/2027",
      },
      ussd: "*789#",
    },
  },
  "reply.score": {
    category: "TRANSACTIONAL",
    href: "/farmer/passport",
    body: {
      en: "SaloneFarm: {score, select, none {you have no score yet. Sell and save through SaloneFarm to build it.} other {your score is {score} ({band}).}} More: dial {ussd}",
      kri: "SaloneFarm: {score, select, none {yu nɔ gɛt skɔ yet. Sɛl ɛn sev tru SaloneFarm fɔ bil am.} other {yu skɔ na {score} ({band}).}} Fɔ mɔ: dayal {ussd}",
    },
    sample: { score: "72", band: { en: "Good", kri: "I gud" }, ussd: "*789#" },
  },
  "reply.help": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm: SMS BAL (payments), SAVE (savings), LOAN (loan) or SCORE (your score). Reply 1 to confirm a purchase, 2 to report a problem. Menu: dial {ussd}",
      kri: "SaloneFarm: sɛn BAL (pemɛnt), SAVE (sev), LOAN (lɔn) ɔ SCORE (yu skɔ). Ansa 1 fɔ kɔnfɔm di bay, 2 fɔ ripɔt prɔblɛm. Mɛnyu: dayal {ussd}",
    },
    sample: { ussd: "*789#" },
  },
  "reply.unknown": {
    category: "TRANSACTIONAL",
    body: {
      en: "SaloneFarm: we did not understand your message. Send HELP for the list of words, or dial {ussd}",
      kri: "SaloneFarm: wi nɔ ɔndastand yu mɛsej. Sɛn HELP fɔ si di wɔd dɛn, ɔ dayal {ussd}",
    },
    sample: { ussd: "*789#" },
  },
});

export type TemplateKey = keyof typeof SMS_TEMPLATES;
export const TEMPLATE_KEYS = Object.keys(SMS_TEMPLATES) as TemplateKey[];
export const MAX_SMS_SEGMENTS = 2;

export function getTemplate(key: TemplateKey): SmsTemplate {
  return SMS_TEMPLATES[key];
}

function tplLocale(locale: string | null | undefined): TemplateLocale {
  return locale === "kri" ? "kri" : "en";
}

/** Fill in an ICU text. Values can differ per language. Throws when the text or a value is wrong. */
export function renderBody(
  body: string,
  locale: string | null | undefined,
  vars: Record<string, TemplateVar>,
): string {
  const loc = tplLocale(locale);
  const values: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) values[k] = String(typeof v === "object" ? v[loc] : v);
  return String(new IntlMessageFormat(body, "en", undefined, { ignoreTag: true }).format(values));
}

export function renderTemplate(
  key: TemplateKey,
  locale: string | null | undefined,
  vars: Record<string, TemplateVar>,
): string {
  return renderBody(SMS_TEMPLATES[key].body[tplLocale(locale)], locale, vars);
}

type Ast = ReturnType<IntlMessageFormat["getAst"]>;

/** Names of the values a text uses, also inside select/plural parts. */
export function placeholders(body: string): string[] {
  const found = new Set<string>();
  const walk = (nodes: Ast) => {
    for (const n of nodes) {
      const node = n as { type: number; value?: unknown; options?: Record<string, { value: Ast }> };
      // 0 = plain text, 7 = "#" inside plural
      if (node.type !== 0 && node.type !== 7 && typeof node.value === "string")
        found.add(node.value);
      if (node.options) for (const o of Object.values(node.options)) walk(o.value);
    }
  };
  walk(new IntlMessageFormat(body, "en", undefined, { ignoreTag: true }).getAst());
  return [...found].sort();
}

/** Why an edited text can't be used, or null when it is fine. */
export type TemplateProblem =
  | { code: "SYNTAX" }
  | { code: "UNKNOWN_VALUE"; name: string }
  | { code: "MISSING_VALUE"; name: string }
  | { code: "TOO_LONG" };

export function checkTemplateBody(
  key: TemplateKey,
  locale: string,
  body: string,
): TemplateProblem | null {
  const tpl = SMS_TEMPLATES[key];
  let used: string[];
  let rendered: string;
  try {
    used = placeholders(body);
    const known = Object.keys(tpl.sample);
    const unknown = used.find((n) => !known.includes(n));
    if (unknown) return { code: "UNKNOWN_VALUE", name: unknown };
    rendered = renderBody(body, locale, tpl.sample);
  } catch {
    return { code: "SYNTAX" };
  }
  // Codes, references and links must stay in the message.
  for (const name of ["code", "ref", "id", "url"])
    if (name in tpl.sample && !used.includes(name)) return { code: "MISSING_VALUE", name };
  if (smsTooLong(rendered)) return { code: "TOO_LONG" };
  return null;
}

function smsTooLong(rendered: string) {
  // 2 joined parts hold 306 characters (extended characters are rare enough to ignore here).
  return toGsm(rendered).length > 306;
}
