import { randomUUID } from "node:crypto";
import type { Brain } from "../brain/brain.ts";
import type { Config } from "../config.ts";
import type { OutgoingCalls } from "../server.ts";

/** The part of the Twilio client we use, so tests can replace it. */
export interface CallsApi {
  create(options: { to: string; from: string; url: string; timeLimit: number; timeout: number }): Promise<{ sid: string }>;
  status(sid: string): Promise<string>;
}

const FINISHED = new Set(["completed", "busy", "failed", "no-answer", "canceled"]);

/** Places one call and waits for it to end. Returns Twilio's final status. */
export async function placeCall(
  to: string,
  brain: Brain,
  config: Config,
  outgoing: OutgoingCalls,
  calls: CallsApi,
  pollMs = 3000,
): Promise<string> {
  if (!/^\+[1-9]\d{7,14}$/.test(to)) throw new Error("Phone numbers must look like +14155550100");
  if (!config.allowedNumbers.includes(to)) throw new Error("That number is not in ALLOWED_NUMBERS");
  if (!config.phoneNumber) throw new Error("TWILIO_PHONE_NUMBER is missing");

  const id = randomUUID();
  outgoing.set(id, brain);
  try {
    const { sid } = await calls.create({
      to,
      from: config.phoneNumber,
      url: `${config.publicUrl}/voice/${id}`,
      // Twilio enforces this even if our server stops.
      timeLimit: config.maxCallSeconds,
      timeout: 30,
    });
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, pollMs));
      const status = await calls.status(sid);
      if (FINISHED.has(status)) return status;
    }
  } finally {
    outgoing.delete(id);
  }
}
