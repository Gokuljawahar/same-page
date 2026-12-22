import type { Brain } from "./brain/brain.ts";
import { ConfirmBrain } from "./brain/confirm.ts";
import { NegotiatorRole } from "./brain/negotiator.ts";
import type { Role } from "./brain/gemini.ts";
import { Settlement, type Dispute } from "./domain/settlement.ts";

/** The whole flow: agree with the company, then have the user confirm the same terms. */
export async function settle(
  dispute: Dispute,
  think: (role: Role) => Brain,
  call: (who: "company" | "user", brain: Brain) => Promise<void>,
): Promise<Settlement> {
  const settlement = new Settlement(dispute);
  await call("company", think(new NegotiatorRole(settlement)));
  if (settlement.terms) await call("user", new ConfirmBrain(settlement));
  return settlement;
}

export function summary({ dispute, terms, status }: Settlement): string {
  const lines = [`Company: ${dispute.company}`, `Bill: ${dispute.charged}`];
  if (terms) lines.push(`Agreed total: ${terms.amount}`, `Reference: ${terms.reference ?? "none given"}`);
  return [...lines, `Status: ${status}`].join("\n");
}
