import type { ToolResult } from "./case.ts";
import { decide } from "./mandate.ts";

/** What the user wants from a real call. */
export interface Dispute {
  readonly userName: string;
  readonly company: string;
  readonly charged: number;
  /** What the user believes they owe. */
  readonly target: number;
  /** The most they would accept. Never shown to the model or said on the call. */
  readonly maxPay: number;
  readonly reason: string;
}

export interface Terms {
  readonly amount: number;
  readonly reference?: string;
}

export function checkDispute(d: Dispute): string | undefined {
  if (!d.userName.trim() || !d.company.trim() || !d.reason.trim()) return "The name, company and reason are all needed.";
  if (![d.charged, d.target, d.maxPay].every((n) => Number.isFinite(n) && n >= 0)) return "Amounts must be numbers, zero or more.";
  if (d.target > d.maxPay || d.maxPay > d.charged) return "Amounts must go: what you owe, then your limit, then the bill.";
  return undefined;
}

/** One agreement, true only when both sides have confirmed the same terms. */
export class Settlement {
  readonly dispute: Dispute;
  #terms: Terms | undefined;
  #userAnswer: "confirmed" | "declined" | undefined;

  constructor(dispute: Dispute) {
    this.dispute = dispute;
  }

  get terms(): Terms | undefined {
    return this.#terms;
  }

  get status(): "no agreement" | "waiting for the user" | "both confirmed" | "declined by the user" {
    if (!this.#terms) return "no agreement";
    if (!this.#userAnswer) return "waiting for the user";
    return this.#userAnswer === "confirmed" ? "both confirmed" : "declined by the user";
  }

  /** Never reveals the limit, only whether this offer is inside it. */
  checkOffer(amount: unknown): ToolResult {
    if (!isAmount(amount)) return no("The offer must be a number, zero or more.");
    if (this.#overLimit(amount)) return no(`You are not authorised to accept ${amount}. Ask for a lower total.`);
    return amount <= this.dispute.target
      ? yes(`You may accept ${amount}.`)
      : yes(`You may accept ${amount}, but first ask once more for ${this.dispute.target}.`);
  }

  /** `heard` is what the other side actually heard us say just before they agreed. */
  companyConfirms(amount: unknown, reference: unknown, heard: string): ToolResult {
    if (!isAmount(amount)) return no("The amount must be a number, zero or more.");
    if (this.#overLimit(amount)) return no(`You are not authorised to agree to ${amount}. Nothing was recorded.`);
    if (!amountsIn(heard).includes(amount)) {
      return no(`They have not heard you read back ${amount}. Say the full terms in figures, then wait for a clear yes.`);
    }
    const spoken = typeof reference === "string" ? reference.trim() : "";
    this.#terms = spoken ? { amount, reference: spoken } : { amount };
    this.#userAnswer = undefined;
    return yes(`Recorded: ${amount}${spoken ? `, reference ${spoken}` : ", no reference"}.`);
  }

  userAnswers(confirmed: boolean): void {
    if (!this.#terms) throw new Error("There are no terms to confirm");
    this.#userAnswer = confirmed ? "confirmed" : "declined";
  }

  #overLimit(amount: number): boolean {
    return decide(this.dispute, amount) === "refuse";
  }
}

function amountsIn(text: string): number[] {
  return (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replaceAll(",", "")));
}

const isAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;
const yes = (message: string): ToolResult => ({ ok: true, message });
const no = (message: string): ToolResult => ({ ok: false, message });
