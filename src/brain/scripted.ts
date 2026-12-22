import { decide, parseAmount, type Mandate } from "../domain/mandate.ts";
import type { Brain, ReplyResult, Turn } from "./brain.ts";

interface Line extends ReplyResult {
  readonly text: string;
}

type Step = "company" | "charged" | "maxPay" | "offer" | "confirm" | "done";

/** Fixed bill-dispute practice call: tests the whole pipeline at no AI cost. */
export class ScriptedBrain implements Brain {
  readonly greeting =
    "Hi, this is Same Page, an AI that helps you practise difficult calls. Which company sent you the wrong bill?";
  #step: Step = "company";
  #company = "";
  #charged = 0;
  #mandate: Mandate | undefined;
  #agreed: number | undefined;

  async reply(history: readonly Turn[], _signal: AbortSignal, say: (text: string) => void): Promise<ReplyResult> {
    const { text, endCall } = this.#next(history);
    say(text);
    return { endCall };
  }

  #next(history: readonly Turn[]): Line {
    const said = history.at(-1)?.text.trim() ?? "";
    const amount = parseAmount(said);
    switch (this.#step) {
      case "company":
        if (!said) return { text: "Sorry, which company was it?" };
        this.#company = said.replace(/[.!?]+$/, "");
        this.#step = "charged";
        return { text: "Got it. How much did they charge you?" };
      case "charged":
        if (amount === undefined) return { text: "Sorry, I didn't catch the amount. How much was it?" };
        this.#charged = amount;
        this.#step = "maxPay";
        return { text: "And what is the most you would accept paying?" };
      case "maxPay":
        if (amount === undefined) return { text: "Sorry, what is the most you would pay?" };
        this.#mandate = { company: this.#company, charged: this.#charged, maxPay: amount };
        this.#step = "offer";
        return {
          text: `Okay, I'll play ${this.#company}. Hello, billing department. I see a charge of ${this.#charged}, and it looks correct to me. What amount are you asking for?`,
        };
      case "offer": {
        if (amount === undefined) return { text: "I need a figure to work with. What amount are you asking for?" };
        if (!this.#mandate || decide(this.#mandate, amount) === "refuse") {
          return { text: "Let me pause the practice. That is above the limit you set. Try a lower figure." };
        }
        this.#agreed = amount;
        this.#step = "confirm";
        return { text: `Fine, we can do ${amount}. So we are on the same page: you pay ${amount}, and the rest is removed. Is that right?` };
      }
      case "confirm":
        if (/\b(no|not|wrong|incorrect)\b/i.test(said)) {
          this.#agreed = undefined;
          this.#step = "offer";
          return { text: "Okay, let's correct it. What amount should it be?" };
        }
        if (!/\b(yes|yeah|yep|right|correct|agreed)\b/i.test(said)) {
          return { text: "I need a clear yes or no. Is that right?" };
        }
        this.#step = "done";
        return {
          text: `Practice over. You settled on ${this.#agreed} instead of ${this.#charged}, within your limit. On the real call, ask for a reference number too. Goodbye.`,
          endCall: true,
        };
      case "done":
        return { text: "Goodbye.", endCall: true };
    }
  }
}
