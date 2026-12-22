import type { Settlement } from "../domain/settlement.ts";
import type { Brain, ReplyResult, Turn } from "./brain.ts";

/** Calls the user to confirm the terms. Scripted: a yes or no should not depend on a model. */
export class ConfirmBrain implements Brain {
  readonly greeting: string;
  readonly #settlement: Settlement;
  readonly #terms: string;

  constructor(settlement: Settlement) {
    const { terms, dispute } = settlement;
    if (!terms) throw new Error("There are no terms to confirm");
    this.#settlement = settlement;
    this.#terms = `you pay ${terms.amount} instead of ${dispute.charged}${terms.reference ? `, reference ${terms.reference}` : ""}`;
    this.greeting = `Hi, this is Same Page, the AI assistant for ${dispute.userName}. I spoke to ${dispute.company}, and they agreed that ${this.#terms}. Do you confirm, yes or no?`;
  }

  async reply(history: readonly Turn[], _signal: AbortSignal, say: (text: string) => void): Promise<ReplyResult> {
    const said = history.at(-1)?.text ?? "";
    const yes = /\b(yes|yeah|yep|confirm|confirmed|agreed|correct)\b/i.test(said);
    const no = /\b(no|nope|not|don't|do not|wrong|decline)\b/i.test(said);
    if (yes === no) {
      say(`I need a clear yes or no. The terms are that ${this.#terms}. Do you confirm?`);
      return {};
    }
    this.#settlement.userAnswers(yes);
    say(
      yes
        ? "Thank you. You are both on the same page. Goodbye."
        : "Okay, I have marked it as declined. The company has not been told, so please contact them. Goodbye.",
    );
    return { endCall: true };
  }
}
