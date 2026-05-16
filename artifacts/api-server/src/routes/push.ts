import { Router, type Request, type Response } from "express";
import webpush from "web-push";
import { db, webPushSubscriptionsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger";

const router = Router();

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY!;
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY!;
const VAPID_SUBJECT = process.env.VAPID_SUBJECT ?? "mailto:admin@winwi.site";

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
}

router.get("/push/vapid-public-key", (_req: Request, res: Response) => {
  if (!VAPID_PUBLIC_KEY) {
    res.status(503).json({ success: false, message: "Push notifications not configured" });
    return;
  }
  res.json({ publicKey: VAPID_PUBLIC_KEY });
});

router.post("/push/subscribe", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ success: false, message: "Unauthorized" });
    return;
  }
  const { endpoint, keys } = req.body as {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  };
  if (!endpoint || !keys?.p256dh || !keys?.auth) {
    res.status(400).json({ success: false, message: "Invalid subscription object" });
    return;
  }
  try {
    await db
      .insert(webPushSubscriptionsTable)
      .values({
        userId: req.user!.id,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
        userAgent: req.headers["user-agent"] ?? null,
      })
      .onConflictDoUpdate({
        target: webPushSubscriptionsTable.endpoint,
        set: {
          userId: req.user!.id,
          p256dh: keys.p256dh,
          auth: keys.auth,
        },
      });
    logger.info({ userId: req.user!.id }, "Push subscription saved");
    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Failed to save push subscription");
    res.status(500).json({ success: false, message: "Failed to save subscription" });
  }
});

router.delete("/push/unsubscribe", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ success: false, message: "Unauthorized" });
    return;
  }
  const { endpoint } = req.body as { endpoint: string };
  if (!endpoint) {
    res.status(400).json({ success: false, message: "Missing endpoint" });
    return;
  }
  try {
    await db
      .delete(webPushSubscriptionsTable)
      .where(eq(webPushSubscriptionsTable.endpoint, endpoint));
    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Failed to delete push subscription");
    res.status(500).json({ success: false, message: "Failed to delete subscription" });
  }
});

async function dispatchPush(
  subs: { endpoint: string; p256dh: string; auth: string }[],
  payloadStr: string,
  context: string
): Promise<{ sent: number; removed: number }> {
  const results = await Promise.allSettled(
    subs.map((sub) =>
      webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payloadStr
      )
    )
  );

  const expiredEndpoints: string[] = [];
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.status === "rejected") {
      const err = r.reason as { statusCode?: number };
      if (err?.statusCode === 410 || err?.statusCode === 404) {
        expiredEndpoints.push(subs[i].endpoint);
      } else {
        logger.warn({ err, context, endpoint: subs[i]?.endpoint }, "Push send failed (transient error)");
      }
    }
  }
  if (expiredEndpoints.length > 0) {
    await Promise.allSettled(
      expiredEndpoints.map((ep) =>
        db.delete(webPushSubscriptionsTable).where(eq(webPushSubscriptionsTable.endpoint, ep))
      )
    );
    logger.info({ context, removed: expiredEndpoints.length }, "Removed expired push subscriptions");
  }

  const sent = results.filter((r) => r.status === "fulfilled").length;
  return { sent, removed: expiredEndpoints.length };
}

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; icon?: string; tag?: string; url?: string }
): Promise<void> {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return;
  try {
    const subs = await db
      .select()
      .from(webPushSubscriptionsTable)
      .where(eq(webPushSubscriptionsTable.userId, userId));

    if (subs.length === 0) return;

    const payloadStr = JSON.stringify({
      title: payload.title,
      body: payload.body,
      icon: payload.icon ?? "/logos/winwi-logo.svg",
      badge: "/favicon.svg",
      tag: payload.tag ?? "winwi-notification",
      url: payload.url ?? "/notifications",
    });

    await dispatchPush(subs, payloadStr, `user:${userId}`);
  } catch (err) {
    logger.error({ err, userId }, "sendPushToUser error");
  }
}

export async function sendPushToAll(
  payload: { title: string; body: string; icon?: string; tag?: string; url?: string }
): Promise<{ sent: number; removed: number }> {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return { sent: 0, removed: 0 };
  try {
    const subs = await db.select().from(webPushSubscriptionsTable);
    if (subs.length === 0) return { sent: 0, removed: 0 };

    const payloadStr = JSON.stringify({
      title: payload.title,
      body: payload.body,
      icon: payload.icon ?? "/logos/winwi-logo.svg",
      badge: "/favicon.svg",
      tag: payload.tag ?? "winwi-broadcast",
      url: payload.url ?? "/",
    });

    const result = await dispatchPush(subs, payloadStr, "broadcast");
    logger.info({ sent: result.sent, total: subs.length }, "Broadcast push sent");
    return result;
  } catch (err) {
    logger.error({ err }, "sendPushToAll error");
    return { sent: 0, removed: 0 };
  }
}

export default router;
