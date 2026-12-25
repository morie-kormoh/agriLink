/**
 * SMS and USSD text helpers. Phones and gateways use the GSM-7 alphabet: one character outside it
 * (ɔ, ɛ, a curly quote…) turns the whole message into UCS-2, which costs more than twice as much
 * (70 instead of 160 characters per part) and may show as boxes on feature phones.
 */

const GSM_BASIC =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
/** These take two places each. */
const GSM_EXTENDED = "^{}\\[~]|€";
const BASIC = new Set(GSM_BASIC);
const EXTENDED = new Set(GSM_EXTENDED);

const REPLACE: Record<string, string> = {
  // Krio letters → the closest plain letters
  ɔ: "o",
  Ɔ: "O",
  ɛ: "e",
  Ɛ: "E",
  ŋ: "ng",
  Ŋ: "Ng",
  // Typography
  "‘": "'",
  "’": "'",
  "‚": "'",
  "“": '"',
  "”": '"',
  "„": '"',
  "–": "-",
  "—": "-",
  "−": "-",
  "…": "...",
  "•": "-",
  "·": "-",
  "×": "x",
  "→": ">",
  "\u00a0": " ",
  "\u202f": " ",
  "\t": " ",
  "`": "'",
};

/** Text that always fits the GSM-7 alphabet. */
export function toGsm(text: string): string {
  let out = "";
  for (const ch of text) {
    if (BASIC.has(ch) || EXTENDED.has(ch)) {
      out += ch;
      continue;
    }
    if (ch in REPLACE) {
      out += REPLACE[ch];
      continue;
    }
    // á → a; anything still unknown (emoji…) is dropped
    for (const part of ch.normalize("NFKD")) if (BASIC.has(part)) out += part;
  }
  return out;
}

export interface SmsSize {
  encoding: "GSM-7" | "UCS-2";
  length: number;
  segments: number;
}

/** How many SMS parts a text costs. */
export function smsSize(text: string): SmsSize {
  let length = 0;
  let gsm = true;
  for (const ch of text) {
    if (BASIC.has(ch)) length += 1;
    else if (EXTENDED.has(ch)) length += 2;
    else {
      gsm = false;
      break;
    }
  }
  if (gsm)
    return { encoding: "GSM-7", length, segments: length <= 160 ? 1 : Math.ceil(length / 153) };
  const units = text.length;
  return { encoding: "UCS-2", length: units, segments: units <= 70 ? 1 : Math.ceil(units / 67) };
}
