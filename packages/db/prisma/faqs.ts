import type { FaqCategory } from "../src/generated/prisma/enums";

/** First questions for the FAQ page. Admins change them in Admin → Website. Krio is a draft. */
export const FAQS: { category: FaqCategory; en: [string, string]; kri: [string, string] }[] = [
  {
    category: "GENERAL",
    en: [
      "What is SaloneFarm?",
      "SaloneFarm connects farmers, co-ops, buyers, lenders and input shops. When a co-op or buyer pays for a crop, SaloneFarm splits the payment: loan repayment, savings and co-op dues go where they belong, and the rest goes to the farmer's mobile money.",
    ],
    kri: [
      "Wetin na SaloneFarm?",
      "SaloneFarm de jɔyn fama, ko-op, baya, lɔn ɔfis ɛn input shɔp. We ko-op ɔ baya pe fɔ krɔp, SaloneFarm de sheb di mɔni: lɔn, sev ɛn ko-op dyuz go usai i fɔ go, ɛn di rɛst go na di fama in mobayl mɔni.",
    ],
  },
  {
    category: "GENERAL",
    en: [
      "Does SaloneFarm keep my money?",
      "No. SaloneFarm gives the payment instructions and keeps the records. The money itself moves through mobile money, and savings are held by a financial institution.",
    ],
    kri: [
      "SaloneFarm de kip mi mɔni?",
      "Nɔ. SaloneFarm de tɛl usai di mɔni fɔ go ɛn i de kip di rɛkɔd. Di mɔni sɛf de pas na mobayl mɔni, ɛn na mɔni ɔfis de kip di sev.",
    ],
  },
  {
    category: "FARMERS",
    en: [
      "How do I join as a farmer?",
      "Ask your co-op or a SaloneFarm field agent. They register you and you get a SaloneFarm ID by SMS. Keep this ID: you need it for payments, savings and loans.",
    ],
    kri: [
      "Aw a go jɔyn as fama?",
      "Aks yu ko-op ɔ SaloneFarm fil ajɛnt. Dɛn go rejista yu ɛn yu go gɛt SaloneFarm ID wit SMS. Kip dis ID: yu nid am fɔ pemɛnt, sev ɛn lɔn.",
    ],
  },
  {
    category: "FARMERS",
    en: [
      "Do I need a smartphone?",
      "No. You get an SMS for every sale and payment, on any phone. Your co-op or field agent can also help you.",
    ],
    kri: [
      "A nid smatfon?",
      "Nɔ. Yu de gɛt SMS fɔ ɛni sɛl ɛn pemɛnt, pan ɛni fon. Yu ko-op ɔ fil ajɛnt kin ɛp yu bak.",
    ],
  },
  {
    category: "PAYMENTS",
    en: [
      "How do I know I was paid the right amount?",
      "After each sale you get an SMS with the weight, the price and the total. After payment, another SMS shows how the money was split. You also see this in the app under Money.",
    ],
    kri: [
      "Aw a go no se dɛn pe mi di rayt mɔni?",
      "Afta ɛni sɛl yu de gɛt SMS wit di wet, di prays ɛn di ɔltogɛda. We dɛn pe yu, ɔda SMS de sho aw di mɔni sheb. Yu kin si am bak na di ap ɔnda Mɔni.",
    ],
  },
  {
    category: "PAYMENTS",
    en: [
      "What if the weight or the price is wrong?",
      "Answer the SMS with 2, or report it in the app under Sales. Your co-op must then look at it before you are paid.",
    ],
    kri: [
      "If di wet ɔ di prays nɔ kɔrɛkt nko?",
      "Ansa di SMS wit 2, ɔ ripɔt am na di ap ɔnda Sɛl. Yu ko-op gɛt fɔ chɛk am bifo dɛn pe yu.",
    ],
  },
  {
    category: "LOANS",
    en: [
      "How can I get a loan for seed or fertiliser?",
      "Your sales, savings and farm records build your Farm Passport score. With a good enough score you can ask for a loan in the app. If the lender agrees, you get a voucher to use at an agro-dealer.",
    ],
    kri: [
      "Aw a go gɛt lɔn fɔ sid ɔ fɛtilayza?",
      "Yu sɛl, yu sev ɛn yu fam rɛkɔd de bil yu Fam Paspɔt skɔ. If di skɔ gud, yu kin aks fɔ lɔn na di ap. If di lɔn ɔfis gri, yu go gɛt vawcha fɔ yuz na agro-dila.",
    ],
  },
  {
    category: "LOANS",
    en: [
      "Who can see my records?",
      "Your co-op sees the sales you make through it. A lender sees your Farm Passport only if you say yes with your PIN, and you can take that back at any time.",
    ],
    kri: [
      "Udat kin si mi rɛkɔd?",
      "Yu ko-op de si di sɛl we yu de mek tru dɛn. Lɔn ɔfis go si yu Fam Paspɔt if yu gri wit yu PIN nɔmɔ, ɛn yu kin tek am bak ɛni tɛm.",
    ],
  },
  {
    category: "MARKET",
    en: [
      "How do I buy in SaloneFarm Market?",
      "Put what you need in the cart and choose how to pay and how to get your goods. Before you hand over the pickup code, check that you have everything: the code confirms that you got it.",
    ],
    kri: [
      "Aw a go bay na SaloneFarm Makit?",
      "Put wetin yu nid na di kat, dɔn pik aw yu go pe ɛn aw yu go gɛt yu tin dɛn. Bifo yu gi di pikɔp kod, chɛk se yu gɛt ɔltin: di kod min se yu dɔn gɛt am.",
    ],
  },
  {
    category: "MARKET",
    en: [
      "Can I sell in SaloneFarm Market?",
      "Co-ops and verified agro-dealers can open a shop. SaloneFarm checks each shop before it can sell.",
    ],
    kri: [
      "A kin sɛl na SaloneFarm Makit?",
      "Ko-op ɛn agro-dila we wi dɔn chɛk kin opin shɔp. SaloneFarm de chɛk ɛni shɔp bifo i sɛl.",
    ],
  },
  {
    category: "SAFETY",
    en: [
      "Will SaloneFarm ever ask for my PIN or code?",
      "Never by phone, SMS or chat. Type your PIN only in the app or in the SaloneFarm phone menu. If somebody asks you for it, do not give it, and tell us.",
    ],
    kri: [
      "SaloneFarm go ɛva aks mi fɔ mi PIN ɔ kod?",
      "Nɛva, nɔto na fon, SMS ɔ chat. Put yu PIN na di ap ɔ na di SaloneFarm fon mɛnyu nɔmɔ. If ɛnibɔdi aks yu fɔ am, nɔ gi am, ɛn tɛl wi.",
    ],
  },
  {
    category: "SAFETY",
    en: [
      "My PIN is locked. What now?",
      "After too many wrong tries the PIN is locked for a while, to protect you. Wait until the time shown has passed, or send us a message.",
    ],
    kri: [
      "Mi PIN lɔk. Wetin fɔ du?",
      "Afta bɔku rɔng tray, di PIN kin lɔk fɔ smɔl tɛm, fɔ protɛkt yu. Wet te di tɛm we i sho dɔn pas, ɔ sɛn wi mɛsej.",
    ],
  },
];
