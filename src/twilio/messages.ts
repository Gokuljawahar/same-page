/** The Conversation Relay messages we use. Others are ignored. */
export type Incoming =
  | { type: "setup"; callSid: string }
  | { type: "prompt"; voicePrompt: string; last: boolean }
  | { type: "interrupt"; utteranceUntilInterrupt: string }
  | { type: "error"; description: string };

export type Outgoing =
  | { type: "text"; token: string; last: boolean }
  | { type: "end"; handoffData?: string };

export function parseIncoming(raw: string): Incoming | undefined {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (typeof value !== "object" || value === null) return undefined;
  const m = value as Record<string, unknown>;
  switch (m.type) {
    case "setup":
      return typeof m.callSid === "string" ? { type: "setup", callSid: m.callSid } : undefined;
    case "prompt":
      return typeof m.voicePrompt === "string"
        ? { type: "prompt", voicePrompt: m.voicePrompt, last: m.last !== false }
        : undefined;
    case "interrupt":
      return typeof m.utteranceUntilInterrupt === "string"
        ? { type: "interrupt", utteranceUntilInterrupt: m.utteranceUntilInterrupt }
        : undefined;
    case "error":
      return { type: "error", description: String(m.description ?? "unknown") };
    default:
      return undefined;
  }
}
