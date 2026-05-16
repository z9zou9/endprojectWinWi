import type { Response } from "express";
import { logger } from "./logger";

interface SseClient {
  res: Response;
  userId: string;
}

const clients = new Map<string, Set<SseClient>>();

export function registerSseClient(userId: string, res: Response): () => void {
  const client: SseClient = { res, userId };

  if (!clients.has(userId)) {
    clients.set(userId, new Set());
  }
  clients.get(userId)!.add(client);

  logger.debug({ userId }, "SSE: client connected");

  return () => {
    const set = clients.get(userId);
    if (set) {
      set.delete(client);
      if (set.size === 0) clients.delete(userId);
    }
    logger.debug({ userId }, "SSE: client disconnected");
  };
}

export function pushSseEvent(userId: string, event: string, data: unknown): void {
  const set = clients.get(userId);
  if (!set || set.size === 0) return;

  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

  for (const client of set) {
    try {
      client.res.write(payload);
    } catch (err) {
      logger.warn({ err, userId }, "SSE: failed to write to client");
    }
  }
}

export function connectedUserCount(): number {
  let total = 0;
  for (const set of clients.values()) total += set.size;
  return total;
}
