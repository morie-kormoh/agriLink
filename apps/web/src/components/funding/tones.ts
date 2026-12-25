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
