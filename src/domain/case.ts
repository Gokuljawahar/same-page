import { decide, type Mandate } from "./mandate.ts";

export interface ToolResult {
  readonly ok: boolean;
  readonly message: string;
}

/** The facts of one bill dispute. The model can propose changes; this code accepts or rejects them. */
export class CaseFile {
  #mandate: Mandate | undefined;
  #agreed: number | undefined;

  get mandate(): Mandate | undefined {
    return this.#mandate;
  }

  get agreed(): number | undefined {
    return this.#agreed;
  }

  open(company: unknown, charged: unknown, maxPay: unknown): ToolResult {
    if (typeof company !== "string" || !company.trim()) return no("The company name is missing.");
    if (!isAmount(charged) || !isAmount(maxPay)) return no("Both amounts must be numbers, zero or more.");
    if (maxPay > charged) return no("The limit is higher than the bill. Check both amounts with the caller.");
    this.#mandate = { company: company.trim(), charged, maxPay };
    this.#agreed = undefined;
    return { ok: true, message: `Saved. Charged ${charged}, limit ${maxPay}.` };
  }

  agree(amount: unknown): ToolResult {
    if (!this.#mandate) return no("Save the case before recording an agreement.");
    if (!isAmount(amount)) return no("The agreed amount must be a number, zero or more.");
    if (decide(this.#mandate, amount) === "refuse") {
      return no(`${amount} is above the caller's limit of ${this.#mandate.maxPay}. Nothing was recorded.`);
    }
    this.#agreed = amount;
    return { ok: true, message: `Recorded. The caller pays ${amount} instead of ${this.#mandate.charged}.` };
  }

  /** Given to the model on every turn, so it never relies on memory for the facts. */
  describe(): string {
    if (!this.#mandate) return "No case saved yet.";
    const { company, charged, maxPay } = this.#mandate;
    const agreed = this.#agreed === undefined ? "nothing yet" : String(this.#agreed);
    return `Company: ${JSON.stringify(company)}. Charged: ${charged}. Caller's limit: ${maxPay}. Agreed: ${agreed}.`;
  }
}

const isAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

const no = (message: string): ToolResult => ({ ok: false, message });
