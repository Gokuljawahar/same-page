import type { Brain, Turn } from "./brain/brain.ts";
import type { Incoming, Outgoing } from "./twilio/messages.ts";

/** One phone call. Knows nothing about sockets, so the simulator runs the same code. */
export class CallSession {
  readonly history: Turn[] = [];
  readonly #brain: Brain;
  readonly #send: (message: Outgoing) => void;
  #pending: AbortController | undefined;

  constructor(brain: Brain, send: (message: Outgoing) => void) {
    this.#brain = brain;
    this.#send = send;
    this.history.push({ role: "agent", text: brain.greeting });
  }

  async handle(message: Incoming): Promise<void> {
    if (message.type === "interrupt") {
      this.stop();
      // Remember only what the caller actually heard.
      const last = this.history.at(-1);
      if (last?.role === "agent") last.text = message.utteranceUntilInterrupt;
      return;
    }
    if (message.type !== "prompt" || !message.last) return;

    this.stop();
    const pending = new AbortController();
    this.#pending = pending;
    this.history.push({ role: "caller", text: message.voicePrompt });
    try {
      const reply = await this.#brain.reply(this.history, pending.signal);
      if (pending.signal.aborted) return;
      this.history.push({ role: "agent", text: reply.text });
      this.#send({ type: "text", token: reply.text, last: true });
      if (reply.endCall) this.#send({ type: "end" });
    } catch (error) {
      if (pending.signal.aborted) return;
      console.error("Reply failed:", error instanceof Error ? error.message : "unknown error");
      this.#send({ type: "text", token: "Sorry, I had a problem. Could you say that again?", last: true });
    }
  }

  stop(): void {
    this.#pending?.abort();
    this.#pending = undefined;
  }
}
