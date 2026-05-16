import { Router, type IRouter, type Request, type Response } from "express";
import { db, withdrawalsTable, userProfilesTable, notificationsTable, platformSettingsTable, bannedWalletsTable, fraudEventsTable } from "@workspace/db";
import { eq, count, desc, sql, and, gte } from "drizzle-orm";
import { checkIp, clientIpFrom, shouldBlock } from "../lib/scamalytics";
import { logger } from "../lib/logger";

const router: IRouter = Router();
const MAX_WITHDRAWAL = 500;
const DAILY_LIMIT = 500;

const METHOD_MINIMUMS: Record<string, number> = {
  paypal: 20,
  crypto_usdt_trc20: 1,
  crypto_usdt_bep20: 5,
  binance: 0.10,
  cwallet: 0.10,
  visa_gift_card: 1,
  vodafone_cash: 0.30,
};

async function getWithdrawalFeePct(): Promise<number> {
  const [row] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, "point_discount_pct"));
  return typeof row?.value === "number" ? Math.max(0, Math.min(50, row.value)) : 0;
}

router.get("/withdrawals/fee", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const feePct = await getWithdrawalFeePct();
  res.json({ feePct });
});

router.get("/withdrawals", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const userId = req.user.id;

  const [items, [{ value: total }]] = await Promise.all([
    db.select().from(withdrawalsTable).where(eq(withdrawalsTable.userId, userId)).orderBy(desc(withdrawalsTable.createdAt)),
    db.select({ value: count() }).from(withdrawalsTable).where(eq(withdrawalsTable.userId, userId)),
  ]);

  res.json({ items: items.map(formatWithdrawal), total });
});

router.post("/withdrawals", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const userId = req.user.id;
  const { amount, method, address } = req.body;

  if (!amount || !method || !address) {
    res.status(400).json({ error: "Amount, method, and address are required" });
    return;
  }

  const parsedAmount = parseFloat(amount);
  if (parsedAmount > MAX_WITHDRAWAL) {
    res.status(400).json({ error: `Maximum withdrawal per request is $${MAX_WITHDRAWAL}` });
    return;
  }

  const cleanAddress = String(address).trim().slice(0, 512);
  if (!cleanAddress) {
    res.status(400).json({ error: "Invalid withdrawal address" });
    return;
  }

  try {
    const [bannedEntry] = await db
      .select()
      .from(bannedWalletsTable)
      .where(sql`LOWER(${bannedWalletsTable.address}) = LOWER(${cleanAddress})`)
      .limit(1);

    if (bannedEntry) {
      res.status(403).json({ error: "This wallet address has been blocked from receiving withdrawals. Please contact support." });
      return;
    }
  } catch {
  }

  const validMethods = Object.keys(METHOD_MINIMUMS);
  if (!validMethods.includes(method)) {
    res.status(400).json({ error: "Invalid withdrawal method" });
    return;
  }

  const methodMin = METHOD_MINIMUMS[method]!;
  if (isNaN(parsedAmount) || parsedAmount < methodMin) {
    res.status(400).json({ error: `Minimum withdrawal for this method is $${methodMin.toFixed(2)}` });
    return;
  }

  // Re-screen the IP at withdrawal time. We don't refuse the withdrawal
  // outright — instead, very-high-risk requests are submitted but flagged
  // for admin review (still status "pending"; we just record a fraud event
  // and notify the user so they know their payout will take longer). This
  // catches users who pass signup screening from one network and then try
  // to cash out via a known proxy / VPN / TOR exit.
  const withdrawalIp = clientIpFrom(req);
  const ipCheck = await checkIp(withdrawalIp);
  const flagForReview = shouldBlock(ipCheck);
  if (flagForReview) {
    logger.warn(
      { userId, ip: withdrawalIp, score: ipCheck.score, risk: ipCheck.risk, flags: ipCheck.flags },
      "Withdrawal flagged for review by Scamalytics",
    );
  }

  if (ipCheck.source === "api" || ipCheck.source === "cache") {
    await db
      .update(userProfilesTable)
      .set({
        scamalyticsScore: ipCheck.score ?? undefined,
        scamalyticsRisk: ipCheck.risk === "unknown" ? undefined : ipCheck.risk,
        scamalyticsFlags: ipCheck.flags,
        scamalyticsCheckedAt: new Date(),
      })
      .where(eq(userProfilesTable.userId, userId));
  }

  // Read current platform withdrawal fee
  const feePct = await getWithdrawalFeePct();
  const netAmount = parseFloat((parsedAmount * (1 - feePct / 100)).toFixed(2));

  let withdrawal: typeof withdrawalsTable.$inferSelect;
  try {
    withdrawal = await db.transaction(async (tx) => {
      // Daily limit check INSIDE the transaction to prevent race conditions
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const [todayRow] = await tx
        .select({ total: sql<number>`COALESCE(SUM(CAST(${withdrawalsTable.amount} AS NUMERIC)), 0)` })
        .from(withdrawalsTable)
        .where(and(
          eq(withdrawalsTable.userId, userId),
          gte(withdrawalsTable.createdAt, startOfDay),
        ));
      const todayTotal = parseFloat(String(todayRow?.total ?? 0));
      if (todayTotal + parsedAmount > DAILY_LIMIT) {
        const remaining = Math.max(0, DAILY_LIMIT - todayTotal).toFixed(2);
        throw Object.assign(new Error("DAILY_LIMIT"), { remaining });
      }

      const [updated] = await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} - ${parsedAmount}`,
          totalWithdrawn: sql`${userProfilesTable.totalWithdrawn} + ${parsedAmount}`,
        })
        .where(
          sql`${userProfilesTable.userId} = ${userId} AND CAST(${userProfilesTable.balance} AS NUMERIC) >= ${parsedAmount}`
        )
        .returning();

      if (!updated) {
        throw new Error("INSUFFICIENT_BALANCE");
      }

      const [w] = await tx
        .insert(withdrawalsTable)
        .values({ userId, amount: String(netAmount), method, address: cleanAddress, status: "pending" })
        .returning();

      return w!;
    });
  } catch (err) {
    if (err instanceof Error && err.message === "INSUFFICIENT_BALANCE") {
      res.status(400).json({ error: "Insufficient balance" });
    } else if (err instanceof Error && err.message === "DAILY_LIMIT") {
      const remaining = (err as Error & { remaining?: string }).remaining ?? "0.00";
      res.status(429).json({ error: `Daily withdrawal limit of $${DAILY_LIMIT} reached. Remaining today: $${remaining}` });
    } else {
      res.status(500).json({ error: "Withdrawal failed" });
    }
    return;
  }

  const feeNote = feePct > 0
    ? ` (${feePct}% platform fee applied — you will receive $${netAmount.toFixed(2)})`
    : "";
  const reviewNote = flagForReview
    ? " Your request needs an additional manual review and may take longer than usual."
    : "";
  await db.insert(notificationsTable).values({
    userId,
    title: "Withdrawal Request Submitted",
    message: `Your withdrawal of $${parsedAmount.toFixed(2)} via ${method.replace(/_/g, " ")} is pending approval.${feeNote}${reviewNote}`,
    type: flagForReview ? "warning" : "info",
  });

  if (flagForReview) {
    await db.insert(fraudEventsTable).values({
      userId,
      type: "scamalytics_withdrawal",
      severity: "high",
      details: `Withdrawal #${withdrawal.id} ($${parsedAmount.toFixed(2)}) from IP ${withdrawalIp} scored ${ipCheck.score ?? "?"} (${ipCheck.risk}) — flags: ${JSON.stringify(ipCheck.flags)}`,
      ipAddress: withdrawalIp,
    });
  }

  res.status(201).json(formatWithdrawal(withdrawal));
});

function formatWithdrawal(w: typeof withdrawalsTable.$inferSelect) {
  return {
    id: w.id,
    userId: w.userId,
    amount: parseFloat(String(w.amount)),
    method: w.method,
    address: w.address,
    status: w.status,
    adminNote: w.adminNote,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
  };
}

export default router;
