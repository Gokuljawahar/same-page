export interface Turn {
  readonly role: "caller" | "agent";
  text: string;
}

export interface ReplyResult {
  readonly endCall?: boolean;
}

/** Decides what to say next. The scripted one is free; the AI one is in gemini.ts. */
export interface Brain {
  readonly greeting: string;
  /** Calls `say` with each piece of the reply as soon as it is ready. */
  reply(history: readonly Turn[], signal: AbortSignal, say: (text: string) => void): Promise<ReplyResult>;
}
