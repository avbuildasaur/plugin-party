export const PAYMENT_STATES = [
  "requested",
  "invoiced",
  "sending",
  "pending",
  "settled",
  "declined",
  "cancelled",
  "failed",
  "refunded",
  "unknown",
  "duplicate",
] as const;

export type PaymentState = (typeof PAYMENT_STATES)[number];

const EDGES: Record<PaymentState, readonly PaymentState[]> = {
  requested: ["invoiced", "declined", "cancelled"],
  invoiced: ["sending", "cancelled"],
  sending: ["pending", "unknown"],
  pending: ["settled", "failed", "refunded"],
  unknown: ["pending", "settled", "failed", "refunded"],
  declined: [],
  cancelled: [],
  failed: [],
  refunded: [],
  settled: [],
  duplicate: [],
};

export function canMove(from: PaymentState, to: PaymentState): boolean {
  return EDGES[from].includes(to);
}

/** Money that arrived is recorded even if the attempt was already closed. */
export function canSettle(from: PaymentState): boolean {
  return from === "sending" || from === "pending" || from === "unknown" || from === "cancelled" || from === "failed" || from === "invoiced";
}
