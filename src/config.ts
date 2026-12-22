export interface Config {
  readonly authToken: string;
  readonly publicUrl: string;
  readonly port: number;
  /** Without a key, calls use the scripted brain. */
  readonly geminiApiKey?: string;
  readonly geminiModel: string;
  readonly maxCallSeconds: number;
  readonly maxTotalMinutes: number;
  readonly maxConcurrentCalls: number;
}

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const authToken = env.TWILIO_AUTH_TOKEN;
  if (!authToken) throw new Error("TWILIO_AUTH_TOKEN is missing. See .env.example.");
  const publicUrl = env.PUBLIC_URL?.replace(/\/+$/, "");
  if (!publicUrl?.startsWith("https://")) throw new Error("PUBLIC_URL must start with https://");
  const positive = (name: string, fallback: number): number => {
    const value = Number(env[name] || fallback);
    if (!Number.isInteger(value) || value <= 0) throw new Error(`${name} must be a positive whole number`);
    return value;
  };
  return {
    authToken,
    publicUrl,
    port: positive("PORT", 3000),
    geminiApiKey: env.GEMINI_API_KEY || undefined,
    geminiModel: env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
    maxCallSeconds: positive("MAX_CALL_SECONDS", 240),
    maxTotalMinutes: positive("MAX_TOTAL_MINUTES", 60),
    maxConcurrentCalls: positive("MAX_CONCURRENT_CALLS", 1),
  };
}
