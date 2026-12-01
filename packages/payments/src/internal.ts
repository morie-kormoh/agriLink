import type { DisburseRequest, PaymentAdapter, ProviderResult } from "./adapter";

/**
 * No money moves: used for amounts that stay where they are, e.g. co-op dues when the co-op itself is
 * the payer. The split still gets a ledger journal, so statements and dues reports stay complete.
 */
export class InternalAdapter implements PaymentAdapter {
  readonly code = "INTERNAL" as const;

  async lookupAccountName() {
    return null;
  }

  async disburse(req: DisburseRequest): Promise<ProviderResult> {
    return {
      status: "SUCCESS",
      providerRef: `INT-${req.idempotencyKey}`,
      providerStatus: "RETAINED",
    };
  }

  async getStatus(ref: { idempotencyKey: string }): Promise<ProviderResult> {
    return {
      status: "SUCCESS",
      providerRef: `INT-${ref.idempotencyKey}`,
      providerStatus: "RETAINED",
    };
  }

  verifyCallback() {
    return false;
  }

  parseCallback() {
    return null;
  }
}
