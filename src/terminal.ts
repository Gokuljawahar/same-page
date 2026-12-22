import { createInterface } from "node:readline";
import { parseAmount } from "./domain/mandate.ts";
import type { Dispute } from "./domain/settlement.ts";

/** Asks for one line at a time. Returns undefined when the input ends. */
export type Ask = (question: string) => Promise<string | undefined>;

export function openTerminal(): { ask: Ask; close: () => void } {
  const input = createInterface({ input: process.stdin });
  const lines = input[Symbol.asyncIterator]();
  return {
    ask: async (question) => {
      process.stdout.write(question);
      const { value, done } = await lines.next();
      return done ? undefined : value;
    },
    close: () => input.close(),
  };
}

export async function askDispute(ask: Ask): Promise<Dispute> {
  const text = async (question: string) => (await ask(question))?.trim() ?? "";
  const amount = async (question: string) => parseAmount(await text(question)) ?? NaN;
  return {
    userName: await text("Your name: "),
    company: await text("Company: "),
    charged: await amount("Amount on the bill: "),
    target: await amount("What you believe you owe: "),
    maxPay: await amount("The most you would accept (kept secret): "),
    reason: await text("What is wrong with the bill: "),
  };
}
