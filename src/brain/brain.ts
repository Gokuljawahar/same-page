export interface Turn {
  readonly role: "caller" | "agent";
  text: string;
}

export interface Reply {
  readonly text: string;
  readonly endCall?: boolean;
}

/** Decides what to say next. The scripted one is free; an AI one plugs in here. */
export interface Brain {
  readonly greeting: string;
  reply(history: readonly Turn[], signal: AbortSignal): Promise<Reply>;
}
