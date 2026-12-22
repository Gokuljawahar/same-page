/** What the user has authorised. Checked in code, never left to the model. */
export interface Mandate {
  readonly company: string;
  readonly charged: number;
  /** The most the user is willing to pay. */
  readonly maxPay: number;
}

export type Decision = "accept" | "refuse";

export function decide(mandate: Mandate, offeredAmount: number): Decision {
  if (!Number.isFinite(offeredAmount) || offeredAmount < 0) return "refuse";
  return offeredAmount <= mandate.maxPay ? "accept" : "refuse";
}

/** First amount in a transcript, such as "it was 1,200.50 rupees". */
export function parseAmount(text: string): number | undefined {
  const match = /\d[\d,]*(?:\.\d+)?/.exec(text);
  return match ? Number(match[0].replaceAll(",", "")) : undefined;
}
