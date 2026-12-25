type Tone = "success" | "warning" | "destructive" | "info" | "muted";

const POLICY: Record<string, Tone> = {
  QUOTED: "warning",
  ACTIVE: "success",
  CLAIMED: "info",
  LAPSED: "destructive",
};
export const policyTone = (status: string): Tone => POLICY[status] ?? "muted";

const CLAIM: Record<string, Tone> = {
  PENDING: "warning",
  APPROVED: "warning",
  PAID: "success",
  REJECTED: "destructive",
};
export const claimTone = (status: string): Tone => CLAIM[status] ?? "muted";
