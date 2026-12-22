import {
  GoogleGenAI,
  ThinkingLevel,
  type Content,
  type FunctionDeclaration,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type Part,
} from "@google/genai";
import type { ToolResult } from "../domain/case.ts";
import type { Brain, ReplyResult, Turn } from "./brain.ts";

/** What the model is trying to do on a call, and the tools that code checks for it. */
export interface Role {
  readonly greeting: string;
  readonly tools: readonly FunctionDeclaration[];
  instructions(): string;
  /** Returns undefined for a tool it does not have. */
  run(name: string, args: Record<string, unknown>, history: readonly Turn[]): ToolResult | undefined;
}

const END_CALL: FunctionDeclaration = {
  name: "end_call",
  description: "Hang up. Use it only when you are saying goodbye.",
};

/** The one SDK call we use, so tests can replace it. */
export type Generate = (
  params: GenerateContentParameters,
) => Promise<AsyncIterable<Pick<GenerateContentResponse, "candidates">>>;

/** Tool calls need another request; this stops a loop from running up the bill. */
const MAX_ROUNDS = 4;
/** Silence on a phone line feels broken, so give up and apologise instead. */
const TIMEOUT_MS = 12_000;

export class GeminiBrain implements Brain {
  readonly #role: Role;
  readonly #generate: Generate;
  readonly #model: string;
  readonly #onTool: (name: string, result: ToolResult) => void;

  constructor(
    role: Role,
    generate: Generate,
    model: string,
    onTool: (name: string, result: ToolResult) => void = () => {},
  ) {
    this.#role = role;
    this.#generate = generate;
    this.#model = model;
    this.#onTool = onTool;
  }

  get greeting(): string {
    return this.#role.greeting;
  }

  async reply(history: readonly Turn[], signal: AbortSignal, say: (text: string) => void): Promise<ReplyResult> {
    const contents = toContents(history);
    const abortSignal = AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]);
    let speech = "";
    let endCall = false;

    for (let round = 0; round < MAX_ROUNDS; round++) {
      const stream = await this.#generate({
        model: this.#model,
        contents,
        config: {
          abortSignal,
          systemInstruction: this.#role.instructions(),
          tools: [{ functionDeclarations: [...this.#role.tools, END_CALL] }],
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          maxOutputTokens: 1024,
        },
      });

      // Parts go back unchanged: they carry signatures the model needs after a tool call.
      const parts: Part[] = [];
      for await (const chunk of stream) {
        abortSignal.throwIfAborted();
        for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
          parts.push(part);
          if (part.text && !part.thought) {
            say(part.text);
            speech += part.text;
          }
        }
      }
      abortSignal.throwIfAborted();

      const calls = parts.flatMap((part) => part.functionCall ?? []);
      // Remembered across rounds: the model may ask to hang up before it says goodbye.
      endCall ||= calls.some((call) => call.name === "end_call");
      if (speech.trim() && calls.every((call) => call.name === "end_call")) {
        // The model often says goodbye but forgets the tool, which would leave a paid call open.
        return { endCall: endCall || /\bgoodbye\b/i.test(speech) };
      }
      if (calls.length === 0) throw new Error("The model returned no speech");

      contents.push(
        { role: "model", parts },
        {
          role: "user",
          parts: calls.map((call) => {
            const result = this.#run(call.name ?? "", call.args ?? {}, history);
            this.#onTool(call.name ?? "unknown", result);
            return { functionResponse: { id: call.id, name: call.name, response: { ...result } } };
          }),
        },
      );
    }
    throw new Error("The model used too many tool calls");
  }

  #run(name: string, args: Record<string, unknown>, history: readonly Turn[]): ToolResult {
    if (name === END_CALL.name) {
      return { ok: true, message: "The call ends after your next words. Say a short goodbye now." };
    }
    return this.#role.run(name, args, history) ?? { ok: false, message: "There is no such tool." };
  }
}

export function geminiBrains(
  apiKey: string,
  model: string,
  onTool?: (name: string, result: ToolResult) => void,
): (role: Role) => GeminiBrain {
  const ai = new GoogleGenAI({ apiKey });
  return (role) => new GeminiBrain(role, (params) => ai.models.generateContentStream(params), model, onTool);
}

function toContents(history: readonly Turn[]): Content[] {
  // A conversation must open with the user, but on a call the agent speaks first.
  const contents: Content[] = [{ role: "user", parts: [{ text: "(The call connects.)" }] }];
  for (const turn of history) {
    // An agent turn is empty if the caller interrupted before hearing any of it.
    if (turn.text.trim()) {
      contents.push({ role: turn.role === "agent" ? "model" : "user", parts: [{ text: turn.text }] });
    }
  }
  return contents;
}
