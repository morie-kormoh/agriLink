/**
 * USSD texts, English and Krio (Krio is a DRAFT until native speakers review it).
 * They live here and not in the web messages, so the web pages don't download them.
 * Keep them short: a screen holds 160 characters, options included.
 */
const T = {
  // Navigation
  back: ["0 Back 00 Home", "0 Go bak 00 Om"],
  more: ["98 More", "98 Mɔ"],
  badChoice: ["Not on the list. Try again.", "I nɔ de na di list. Tray bak."],
  serviceDown: [
    "SaloneFarm has a problem now. Please dial again in a few minutes.",
    "SaloneFarm gɛt prɔblɛm naw. Duya dayal bak insay smɔl minit.",
  ],
  blocked: [
    "Your SaloneFarm account is stopped. Please contact your co-op or SaloneFarm.",
    "Dɛn dɔn stɔp yu SaloneFarm akawnt. Duya tɔk to yu ko-op ɔ SaloneFarm.",
  ],
  useApp: [
    "This menu is for farmers, agents and agro-dealers. Please use the SaloneFarm website.",
    "Dis mɛnyu na fɔ fama, ejɛnt ɛn agro-dila. Duya yuz di SaloneFarm wɛbsayt.",
  ],
  resume: ["Continue where you stopped?", "Yu want go bifo usay yu stɔp?"],
  yes: ["Yes", "Yɛs"],
  no: ["No", "Nɔ"],
  badAmount: ["Type an amount in Leones, like 500.", "Rayt di mɔni na Leone, lɛk 500."],
  badNumber: ["Type a number, like 5.", "Rayt wan nɔmba, lɛk 5."],
  tooShort: ["Too short. Try again.", "I tu shɔt. Tray bak."],

  // Start
  lang: ["Welcome to SaloneFarm. Kushe!", "Wɛlkɔm na SaloneFarm. Kushɛ!"],
  langEn: ["English", "English"],
  langKri: ["Krio", "Krio"],
  langSaved: ["Language changed. Dial again.", "Langwej dɔn chenj. Dayal bak."],
  asWho: ["{name}, use SaloneFarm as:", "{name}, yuz SaloneFarm lɛk:"],
  roleFARMER: ["Farmer", "Fama"],
  roleAGRO_DEALER: ["Agro-dealer", "Agro-dila"],
  roleAGENT: ["Agent", "Ejɛnt"],

  // PIN
  pinEnter: ["Enter your SaloneFarm PIN:", "Put yu SaloneFarm PIN:"],
  pinWrong: ["Wrong PIN. {n} tries left.", "Rɔng PIN. {n} tray lɛf."],
  pinLocked: [
    "Your PIN is locked for 30 minutes after 3 wrong tries. If this wasn't you, call your co-op.",
    "Yu PIN dɔn lɔk fɔ 30 minit afta 3 rɔng tray. If nɔto yu, kɔl yu ko-op.",
  ],
  pinNew: [
    "Choose a secret PIN of 4 or 5 numbers. Never share it, also not with SaloneFarm:",
    "Pik wan sikrit PIN, 4 ɔ 5 nɔmba. Nɔ tɛl ɛnibɔdi, nɔto SaloneFarm sɛf:",
  ],
  pinRepeat: ["Type the same PIN again:", "Rayt di sem PIN bak:"],
  pinDiffers: ["The two PINs differ. Choose again.", "Di tu PIN nɔto di sem. Pik bak."],
  pinFormat: ["Your PIN has 4 or 5 numbers.", "Yu PIN gɛt 4 ɔ 5 nɔmba."],
  pinRule: [
    "Use 4 or 5 numbers that are hard to guess, not 1234.",
    "Yuz 4 ɔ 5 nɔmba we at fɔ ges, nɔto 1234.",
  ],
  pinCurrent: ["Enter your current PIN:", "Put di PIN we yu gɛt naw:"],
  pinSaved: ["Your new PIN is saved.", "Yu nyu PIN dɔn sev."],

  // Farmer home
  home: ["SaloneFarm: {name}", "SaloneFarm: {name}"],
  mMoney: ["My Money", "Mi Mɔni"],
  mSavings: ["Savings", "Sev"],
  mLoans: ["Loans, insurance", "Lɔn, inshɔrans"],
  mFarm: ["My Farm", "Mi Fam"],
  mScore: ["SaloneFarm Score", "SaloneFarm Skɔ"],
  mProfile: ["My Profile", "Mi Profayl"],
  mHelp: ["Help", "Ɛp"],

  // Money
  moneyBalance: ["Balance & payments", "Balans ɛn pemɛnt"],
  moneySales: ["My sales", "Wetin a sɛl"],
  moneySms: ["Statement by SMS", "Stetmɛnt na SMS"],
  balance: ["Received in total: {total}", "Ɔl we yu dɔn gɛt: {total}"],
  balanceLast: ["Last payments:", "Las pemɛnt dɛn:"],
  noPayments: ["No payments yet.", "No pemɛnt yet."],
  noSales: ["No sales yet.", "Yu nɔ sɛl yet."],
  notPaid: ["not paid yet", "dɛn nɔ pe yet"],
  smsSent: ["We sent it to you by SMS.", "Wi dɔn sɛn am to yu na SMS."],

  // Savings
  savBalance: ["My savings", "Mi sev"],
  savPct: ["Change save %", "Chenj sev %"],
  savGroups: ["Group savings", "Grup sev"],
  savEarly: ["Withdraw early", "Pul mɔni bifo tɛm"],
  noSavings: [
    "You have no savings yet. Ask your co-op or agent to open Harvest Lock with you.",
    "Yu nɔ gɛt sev yet. Aks yu ko-op ɔ ejɛnt fɔ opin Avɛst Lɔk wit yu.",
  ],
  savLine: ["{name}: {amount}, saves {pct}%", "{name}: {amount}, de sev {pct}%"],
  savUnlocks: ["opens {date}", "go opin {date}"],
  noGroups: ["You are not in a savings group.", "Yu nɔ de na sev grup."],
  pickAccount: ["Which savings?", "Uswan sev?"],
  pctAsk: [
    "{name} saves {pct}% of each sale. New % ({min}-{max}):",
    "{name} de sev {pct}% pan ɛni sɛl. Nyu % ({min}-{max}):",
  ],
  pctPin: ["Save {pct}% of each sale? Enter your PIN:", "Sev {pct}% pan ɛni sɛl? Put yu PIN:"],
  pctDone: ["Done. {pct}% of each sale will be saved.", "I dɔn. {pct}% pan ɛni sɛl go sev."],
  earlyNone: [
    "None of your savings can be withdrawn early.",
    "Yu nɔ gɛt sev we yu kin pul bifo tɛm.",
  ],
  earlyAsk: [
    "You can withdraw up to {max}, once per season. Amount in Le:",
    "Yu kin pul te {max}, wan tɛm fɔ wan sizin. Ɔmɔs Le:",
  ],
  earlyPin: [
    "Withdraw {amount}. Fee {fee}. You get {net}. Enter your PIN to agree:",
    "Pul {amount}. Fi {fee}. Yu go gɛt {net}. Put yu PIN fɔ gri:",
  ],
  earlyDone: [
    "Done. {net} is on its way to your mobile money. You get an SMS when it arrives.",
    "I dɔn. {net} de kam na yu mobayl mɔni. Yu go gɛt SMS we i rich.",
  ],

  // Loans
  loOffers: ["My offers", "Di ɔfa dɛn"],
  loMine: ["My loan", "Mi lɔn"],
  loRepay: ["Repay now", "Pe bak naw"],
  loVoucher: ["My voucher", "Mi vawcha"],
  noOffers: [
    "No loan offers now. Keep selling and saving to raise your score.",
    "No lɔn ɔfa naw. Kip fɔ sɛl ɛn sev fɔ mek yu skɔ go ɔp.",
  ],
  pickOffer: ["Loan offers:", "Lɔn ɔfa dɛn:"],
  accept: ["Accept", "Gri"],
  offerPin: [
    "Borrow {amount}, repay {total}. Enter your PIN to accept:",
    "Lɛnt {amount}, pe bak {total}. Put yu PIN fɔ gri:",
  ],
  offerDone: [
    "You accepted loan {ref}. When {lender} approves it, you get your voucher by SMS.",
    "Yu dɔn gri wit lɔn {ref}. We {lender} apruv am, yu go gɛt yu vawcha na SMS.",
  ],
  noLoan: ["You have no open loan.", "Yu nɔ gɛt lɔn we opin."],
  loanLine: [
    "{ref} {lender}: {left} left to repay by {due}",
    "{ref} {lender}: {left} lɛf fɔ pe bifo {due}",
  ],
  loanWaiting: ["{ref}: waiting for {lender}", "{ref}: de wet fɔ {lender}"],
  repayAsk: [
    "{ref}: {left} left. How much to repay, in Le?",
    "{ref}: {left} lɛf. Ɔmɔs Le yu want pe?",
  ],
  repayDone: [
    "We sent you an SMS with a link to pay {amount} by mobile money.",
    "Wi dɔn sɛn yu SMS wit di link fɔ pe {amount} wit mobayl mɔni.",
  ],
  noVoucher: ["You have no open voucher.", "Yu nɔ gɛt vawcha we opin."],
  voucher: [
    "Voucher {code}: {left} left, valid to {date}. Show it only to the dealer.",
    "Vawcha {code}: {left} lɛf, i gud te {date}. Sho am to di dila nɔmɔ.",
  ],
  voucherSms: ["Send it by SMS", "Sɛn am na SMS"],

  // Insurance
  loInsurance: ["Insurance", "Inshɔrans"],
  inMine: ["My insurance", "Mi inshɔrans"],
  inBuy: ["Get insurance", "Tek inshɔrans"],
  noInsurance: ["You have no insurance.", "Yu nɔ gɛt inshɔrans."],
  noCoverOffers: ["No insurance on sale for your farm now.", "No inshɔrans nɔ de fɔ yu fam naw."],
  pickCover: ["Insurance for your farm:", "Inshɔrans fɔ yu fam:"],
  coverLine: [
    "{name}: {status}. Pays up to {max}, {from}-{to}",
    "{name}: {status}. I kin pe te {max}, {from}-{to}",
  ],
  coverOwed: ["Pay {left} before {date}", "Pe {left} bifo {date}"],
  coverPin: [
    "{name}: premium {premium}. Enter your PIN to agree:",
    "{name}: primiɔm {premium}. Put yu PIN fɔ gri:",
  ],
  coverDone: [
    "Agreed. The premium comes from your sales. Cover starts when it is fully paid.",
    "Yu dɔn gri. Di primiɔm go kɔmɔt na yu sɛl. Di kɔva go stat we i dɔn pe ɔl.",
  ],

  // Farm
  faExpense: ["Add expense", "Ad wetin a spɛn"],
  faHarvest: ["Record harvest", "Rayt di avɛst"],
  faSeason: ["Season summary", "Aw di sizin go"],
  expType: ["What did you pay for?", "Wetin yu pe fɔ?"],
  expINPUT_PURCHASE: ["Seed, fertiliser", "Sid, fatilayza"],
  expLABOUR: ["Workers", "Wokman"],
  expLAND_PREP: ["Land preparation", "Klin di land"],
  expTRANSPORT: ["Transport", "Transpɔt"],
  expOTHER_COST: ["Other", "Ɔda tin"],
  expAmount: ["{type}: how much, in Le?", "{type}: ɔmɔs Le?"],
  expDone: ["Saved: {type} {amount}.", "I dɔn sev: {type} {amount}."],
  harCrop: ["Which crop?", "Uswan plant?"],
  harKg: ["{crop}: how many kg?", "{crop}: ɔmɔs kg?"],
  harDone: ["Saved: {kg} kg {crop}.", "I dɔn sev: {kg} kg {crop}."],
  season: [
    "Season {season}\nSpent {spent}\nSold {sold}\nLeft for you {net}\nHarvest {kg} kg",
    "Sizin {season}\nSpɛn {spent}\nSɛl {sold}\nLɛf fɔ yu {net}\nAvɛst {kg} kg",
  ],

  // Score
  score: [
    "Your SaloneFarm score: {score} of 100, {band}.",
    "Yu SaloneFarm skɔ: {score} pan 100, {band}.",
  ],
  scoreTip: ["Tip: {tip}", "Advays: {tip}"],
  noScore: [
    "No score yet. Sell and save through SaloneFarm to build it.",
    "No skɔ yet. Sɛl ɛn sev tru SaloneFarm fɔ bil am.",
  ],
  scRequests: ["Requests ({n})", "Dɛn aks ({n})"],
  scViewers: ["Who viewed", "Udat luk am"],
  noRequests: ["No open requests.", "Nɔbɔdi nɔ aks."],
  pickRequest: ["Who wants to see your data:", "Udat want si yu data:"],
  request: [
    "{org} wants to see {scope} for {months} months, to {purpose}.",
    "{org} want si {scope} fɔ {months} mɔnt, fɔ {purpose}.",
  ],
  allow: ["Allow", "Gri"],
  decline: ["Decline", "Nɔ gri"],
  allowPin: [
    "Allow {org} to see your data for {months} months? Enter your PIN:",
    "Gri mek {org} si yu data fɔ {months} mɔnt? Put yu PIN:",
  ],
  declinePin: ["Say no to {org}? Enter your PIN:", "Tɛl {org} nɔ? Put yu PIN:"],
  allowDone: [
    "{org} can see your data now. You can stop this in the app or at your co-op.",
    "{org} kin si yu data naw. Yu kin stɔp am na di app ɔ na yu ko-op.",
  ],
  declineDone: ["You said no. {org} can't see your data.", "Yu nɔ gri. {org} nɔ go si yu data."],
  noViewers: ["Nobody viewed your data.", "Nɔbɔdi nɔ luk yu data."],
  viewers: ["Viewed your data:", "Dɛn luk yu data:"],

  // Profile
  profile: [
    "{name}\nID {id}\nCo-op: {coop}\nWallet: {wallet}",
    "{name}\nID {id}\nKo-op: {coop}\nWɔlɛt: {wallet}",
  ],
  prPin: ["Change PIN", "Chenj PIN"],
  prLang: ["Language", "Langwej"],
  none: ["none", "nɔn"],
  help: [
    "Help: call {coop} on {phone}. SaloneFarm never asks for your PIN by phone.",
    "Ɛp: kɔl {coop} na {phone}. SaloneFarm nɔ de ɛva aks fɔ yu PIN na fon.",
  ],
  helpNone: [
    "Ask your co-op or SaloneFarm agent. SaloneFarm never asks for your PIN by phone.",
    "Aks yu ko-op ɔ SaloneFarm ejɛnt. SaloneFarm nɔ de ɛva aks fɔ yu PIN na fon.",
  ],

  // Register
  guest: ["Welcome to SaloneFarm.", "Wɛlkɔm na SaloneFarm."],
  guRegister: ["Register as a farmer", "Rejista lɛk fama"],
  guAgent: ["Find an agent", "Fɛn ejɛnt"],
  regConsent: [
    "SaloneFarm keeps your name, phone, place and farm details to serve you. Do you agree?",
    "SaloneFarm go kip yu nem, fon, say ɛn fam fɔ ɛp yu. Yu gri?",
  ],
  regConsentAgent: [
    "Has the farmer agreed that SaloneFarm keeps their name, phone, place and farm details?",
    "Di fama gri mek SaloneFarm kip in nem, fon, say ɛn fam?",
  ],
  regDeclined: ["Nothing was saved. Thank you.", "Wi nɔ sev natin. Tɛnki."],
  regPhone: ["Farmer's phone number:", "Di fama in fon nɔmba:"],
  badPhone: ["Type a Sierra Leone number, like 076123456.", "Rayt Salone nɔmba, lɛk 076123456."],
  regName: ["Full name:", "Ful nem:"],
  regGender: ["Woman or man?", "Uman ɔ man?"],
  woman: ["Woman", "Uman"],
  man: ["Man", "Man"],
  regDistrict: ["District:", "Distrikt:"],
  regChiefdom: ["Chiefdom:", "Chifdɔm:"],
  regCommunity: ["Village or town:", "Vilej ɔ tɔŋ:"],
  regCrop: ["Main crop:", "Men plant:"],
  regAcres: ["Farm size in acres:", "Ɔmɔs eka di fam big:"],
  regDone: [
    "Registered. SaloneFarm ID: {id}. Dial again to use SaloneFarm.",
    "I dɔn rejista. SaloneFarm ID: {id}. Dayal bak fɔ yuz SaloneFarm.",
  ],
  regDoneAgent: [
    "{name} is registered. SaloneFarm ID: {id}.",
    "{name} dɔn rejista. SaloneFarm ID: {id}.",
  ],
  noAgents: [
    "No agent in this district yet. Ask the nearest co-op.",
    "No ejɛnt nɔ de na dis distrikt yet. Aks di ko-op we nia yu.",
  ],
  agents: ["Agents:", "Ejɛnt dɛn:"],

  // Agro-dealer
  deRedeem: ["Redeem voucher", "Tek vawcha"],
  deToday: ["Today's vouchers", "Tide in vawcha"],
  deSettle: ["Settlement status", "Di mɔni we dɛn fɔ pe"],
  deCode: ["Voucher code:", "Vawcha kod:"],
  deItems: ["{farmer}: {left} left. What do they take?", "{farmer}: {left} lɛf. Wetin dɛn de tek?"],
  deNoItems: [
    "Nothing in your catalogue fits this voucher. Add items in the app.",
    "Natin na yu list nɔ fit dis vawcha. Ad tin dɛn na di app.",
  ],
  deQty: ["{item} {price}. How many?", "{item} {price}. Ɔmɔs?"],
  deOtp: [
    "Total {amount}. We sent the farmer a code by SMS. Type the code:",
    "Tɔtal {amount}. Wi dɔn sɛn di fama kod na SMS. Rayt di kod:",
  ],
  deDone: [
    "Done: {amount}, ref {ref}. Give the goods. Payment comes to your mobile money.",
    "I dɔn: {amount}, ref {ref}. Gi di tin dɛn. Di mɔni go kam na yu mobayl mɔni.",
  ],
  deTodayText: ["Today: {n} vouchers, {amount}.", "Tide: {n} vawcha, {amount}."],
  deSettleText: [
    "Paid to you: {paid}\nStill to come: {pending}",
    "Dɛn dɔn pe yu: {paid}\nLɛf fɔ kam: {pending}",
  ],

  // Agent
  agRegister: ["Register farmer", "Rejista fama"],
  agStatus: ["Check farmer", "Chɛk fama"],
  agStats: ["My registrations", "Di wan we a rejista"],
  agAsk: ["Farmer's phone or SaloneFarm ID:", "Di fama in fon ɔ SaloneFarm ID:"],
  agResult: [
    "{name}\n{id}\nStatus: {status}\nWallet: {wallet}",
    "{name}\n{id}\nStetɔs: {status}\nWɔlɛt: {wallet}",
  ],
  agStatsText: [
    "You registered {month} farmers this month, {total} in total.",
    "Yu rejista {month} fama dis mɔnt, {total} ɔltogɛda.",
  ],
} as const satisfies Record<string, readonly [string, string]>;

export type TextKey = keyof typeof T;
export const TEXTS = Object.fromEntries(
  Object.entries(T).map(([k, [en, kri]]) => [k, { en, kri }]),
) as Record<TextKey, { en: string; kri: string }>;
