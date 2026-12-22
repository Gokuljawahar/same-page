import { createServer, type IncomingMessage, type Server } from "node:http";
import twilio from "twilio";
import { WebSocketServer, type WebSocket } from "ws";
import type { Brain } from "./brain/brain.ts";
import { CallBudget } from "./budget.ts";
import type { Config } from "./config.ts";
import { CallSession } from "./session.ts";
import { parseIncoming } from "./twilio/messages.ts";
import { busyTwiml, hangupTwiml, outgoingTwiml, relayTwiml } from "./twilio/twiml.ts";

const MAX_BODY = 64 * 1024;

/** Brains for calls we are placing, by a random ID that is part of the signed URL. */
export type OutgoingCalls = Map<string, Brain>;

const OUTGOING = /^\/(voice|relay)\/([0-9a-f-]{36})$/;

export function createApp(config: Config, newBrain: () => Brain, outgoing: OutgoingCalls = new Map()): Server {
  const budget = new CallBudget(config);
  const relayUrl = `${config.publicUrl.replace(/^https/, "wss")}/relay`;

  const signed = (req: IncomingMessage, url: string, params: Record<string, string>): boolean => {
    const signature = req.headers["x-twilio-signature"];
    return typeof signature === "string" && twilio.validateRequest(config.authToken, signature, url, params);
  };

  const server = createServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/health") {
      res.end("ok");
      return;
    }
    const id = outgoingId(req.url, "voice");
    if (req.method !== "POST" || (req.url !== "/voice" && !id)) {
      res.writeHead(404).end();
      return;
    }
    try {
      const body = await readBody(req);
      if (body === undefined) {
        res.writeHead(413).end();
        return;
      }
      if (!signed(req, `${config.publicUrl}${req.url}`, Object.fromEntries(new URLSearchParams(body)))) {
        res.writeHead(403).end();
        return;
      }
      res.setHeader("content-type", "text/xml");
      if (id) {
        const brain = outgoing.get(id);
        res.end(brain && budget.canStart() ? outgoingTwiml(`${relayUrl}/${id}`, brain.greeting) : hangupTwiml());
        return;
      }
      res.end(budget.canStart() ? relayTwiml(relayUrl, newBrain().greeting) : busyTwiml());
    } catch {
      if (!res.headersSent) res.writeHead(400);
      res.end();
    }
  });

  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_BODY });
  server.on("upgrade", (req, socket, head) => {
    const refuse = (status: string) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    const id = outgoingId(req.url, "relay");
    if (req.url !== "/relay" && !id) return refuse("404 Not Found");
    if (!signed(req, id ? `${relayUrl}/${id}` : relayUrl, {})) return refuse("403 Forbidden");
    if (!budget.canStart()) return refuse("403 Forbidden");
    const brain = id ? outgoing.get(id) : newBrain();
    if (!brain) return refuse("404 Not Found");
    // One connection per outgoing call, so its ID cannot be used again.
    if (id) outgoing.delete(id);
    sockets.handleUpgrade(req, socket, head, (ws) => runCall(ws, brain, budget));
  });
  server.on("close", () => sockets.close());
  return server;
}

function outgoingId(url: string | undefined, kind: "voice" | "relay"): string | undefined {
  const match = OUTGOING.exec(url ?? "");
  return match?.[1] === kind ? match[2] : undefined;
}

function runCall(ws: WebSocket, brain: Brain, budget: CallBudget): void {
  const finish = budget.start();
  const startedAt = Date.now();
  const session = new CallSession(brain, (message) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  });
  const limit = setTimeout(() => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: "end" }));
    ws.close();
  }, budget.limits.maxCallSeconds * 1000);

  ws.on("message", (data) => {
    const message = parseIncoming(data.toString());
    if (message?.type === "error") console.error("Twilio reported:", message.description);
    else if (message) void session.handle(message);
  });
  ws.on("error", (error) => console.error("Call connection error:", error.message));
  ws.on("close", () => {
    clearTimeout(limit);
    session.stop();
    finish((Date.now() - startedAt) / 1000);
  });
}

async function readBody(req: IncomingMessage): Promise<string | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) return undefined;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
