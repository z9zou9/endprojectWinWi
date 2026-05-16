import { Router, type IRouter, type Request, type Response } from "express";
import { db, notificationsTable } from "@workspace/db";
import { eq, and, count, desc } from "drizzle-orm";
import { registerSseClient, pushSseEvent } from "../lib/sseManager";

export { pushSseEvent };

const router: IRouter = Router();

router.get("/notifications/stream", (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const userId = req.user.id;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  res.write("event: connected\ndata: {}\n\n");

  const heartbeat = setInterval(() => {
    try {
      res.write(": heartbeat\n\n");
    } catch {
      clearInterval(heartbeat);
    }
  }, 25_000);

  const unregister = registerSseClient(userId, res);

  const cleanup = () => {
    clearInterval(heartbeat);
    unregister();
    if (!res.writableEnded) res.end();
  };

  req.on("close", cleanup);
  req.on("aborted", cleanup);
});

router.get("/notifications", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const userId = req.user.id;
  const unreadOnly = req.query.unread === "true";

  const conditions = [eq(notificationsTable.userId, userId)];
  if (unreadOnly) {
    conditions.push(eq(notificationsTable.isRead, false));
  }

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "30"))));
  const offset = (page - 1) * limit;

  const [items, [{ value: total }], [{ value: unreadCount }]] = await Promise.all([
    db.select().from(notificationsTable).where(and(...conditions)).orderBy(desc(notificationsTable.createdAt)).limit(limit).offset(offset),
    db.select({ value: count() }).from(notificationsTable).where(and(...conditions)),
    db.select({ value: count() }).from(notificationsTable).where(and(eq(notificationsTable.userId, userId), eq(notificationsTable.isRead, false))),
  ]);

  res.json({ items, total, page, limit, unreadCount });
});

router.put("/notifications/read-all", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const userId = req.user.id;

  await db
    .update(notificationsTable)
    .set({ isRead: true })
    .where(eq(notificationsTable.userId, userId));

  res.json({ success: true });
});

router.put("/notifications/:notificationId/read", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const userId = req.user.id;
  const notificationId = parseInt(String(req.params.notificationId));

  const [updated] = await db
    .update(notificationsTable)
    .set({ isRead: true })
    .where(and(eq(notificationsTable.id, notificationId), eq(notificationsTable.userId, userId)))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Notification not found" });
    return;
  }

  res.json(updated);
});

export default router;
