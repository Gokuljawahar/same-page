export interface BudgetLimits {
  readonly maxCallSeconds: number;
  readonly maxTotalMinutes: number;
  readonly maxConcurrentCalls: number;
}

/** Protects the Twilio credit. Totals are in memory, so a restart resets them. */
export class CallBudget {
  readonly limits: BudgetLimits;
  #usedSeconds = 0;
  #active = 0;

  constructor(limits: BudgetLimits) {
    this.limits = limits;
  }

  /** Active calls count at their maximum length, so the total cannot be overshot. */
  canStart(): boolean {
    const reserved = (this.#active + 1) * this.limits.maxCallSeconds;
    return (
      this.#active < this.limits.maxConcurrentCalls &&
      this.#usedSeconds + reserved <= this.limits.maxTotalMinutes * 60
    );
  }

  /** Returns a function to call once, with the call's length, when it ends. */
  start(): (seconds: number) => void {
    if (!this.canStart()) throw new Error("Call budget reached");
    this.#active++;
    let finished = false;
    return (seconds) => {
      if (finished) return;
      finished = true;
      this.#active--;
      this.#usedSeconds += Math.ceil(seconds / 60) * 60;
    };
  }
}
