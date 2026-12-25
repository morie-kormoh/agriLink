/** Krio words for the payment breakdown inside the receipt (DRAFT, for native-speaker review). */
const SPLIT_LABELS: [RegExp, string][] = [
  [/\bLoan repayment\b/g, "Lɔn pe-bak"],
  [/\bInsurance premium\b/g, "Inshɔrans"],
  [/\bCo-op dues\b/g, "Ko-op dyuz"],
  [/\bSavings\b/g, "Sev"],
  [/\bAgro-dealer settlement\b/g, "Dila pemɛnt"],
  [/\bTo farmer's wallet\b/g, "Fɔ di fama"],
  [/(^|, )You (Le )/g, "$1Yu $2"],
];

/** "Savings Le 600, You Le 3,320" in Krio (for the payment receipt template). */
export function translateSplits(text: string): string {
  return SPLIT_LABELS.reduce((out, [pattern, label]) => out.replace(pattern, label), text);
}
