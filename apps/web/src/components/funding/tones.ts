type Tone = "success" | "warning" | "destructive" | "info" | "muted";

const CAMPAIGN: Record<string, Tone> = {
  SUBMITTED: "warning",
  LIVE: "success",
  FUNDED: "success",
  UNFUNDED: "destructive",
  DEPLOYED: "info",
  REPAYING: "info",
};
export const campaignTone = (status: string): Tone => CAMPAIGN[status] ?? "muted";

const PLEDGE: Record<string, Tone> = {
  PLEDGED: "warning",
  CONFIRMED: "success",
  REPAID: "info",
};
export const pledgeTone = (status: string): Tone => PLEDGE[status] ?? "muted";

const PROBLEM: Record<string, Tone> = {
  OPEN: "destructive",
  ANSWERED: "warning",
  SOLVED: "success",
};
export const problemTone = (status: string): Tone => PROBLEM[status] ?? "muted";

const CORRECTION: Record<string, Tone> = { WAITING: "warning", APPROVED: "success" };
export const correctionTone = (status: string): Tone => CORRECTION[status] ?? "muted";
