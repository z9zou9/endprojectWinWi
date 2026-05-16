import { Router, type IRouter, type Request, type Response } from "express";
import type { AuthUser } from "@workspace/api-zod";
import { logger } from "../lib/logger";
import { pushSseEvent } from "../lib/sseManager.js";
import { getAllSettings, setCfg } from "../lib/config.js";
import {
  db,
  usersTable,
  userProfilesTable,
  offersTable,
  offerClicksTable,
  conversionsTable,
  withdrawalsTable,
  fraudEventsTable,
  adminLogsTable,
  notificationsTable,
  platformSettingsTable,
  aiBatchAnalysisTable,
  bannedWalletsTable,
  couponsTable,
  couponRedemptionsTable,
  offerwallSessionsTable,
} from "@workspace/db";
import { eq, count, desc, and, sql, or, ilike, inArray, gte, lte } from "drizzle-orm";
import { runBatchAnalysis } from "../lib/intelligence.js";
import { sendPushToAll, sendPushToUser } from "./push.js";
import { setOfferwallRatesCache } from "../lib/offerwallRates.js";
import {
  readOfferwallPartnerSettings,
  writeOfferwallPartnerSettings,
  OFFERWALL_PARTNER_IDS,
  type PartnerSettingsMap,
} from "../lib/offerwallPartnerSettings.js";

const router: IRouter = Router();

async function requireAdmin(req: Request, res: Response): Promise<AuthUser | null> {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }
  const adminUser: AuthUser = req.user;
  const [profile] = await db
    .select()
    .from(userProfilesTable)
    .where(eq(userProfilesTable.userId, adminUser.id));
  if (!profile?.isAdmin) {
    res.status(403).json({ error: "Forbidden" });
    return null;
  }
  return adminUser;
}

router.get("/admin/stats", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const [totalUsersResult] = await db.select({ value: count() }).from(usersTable);
  const [activeUsersResult] = await db
    .select({ value: count() })
    .from(userProfilesTable)
    .where(eq(userProfilesTable.status, "active"));
  const [totalOffersResult] = await db.select({ value: count() }).from(offersTable);
  const [totalConversionsResult] = await db.select({ value: count() }).from(conversionsTable).where(eq(conversionsTable.status, "completed"));
  const [pendingWithdrawalsResult] = await db.select({ value: count() }).from(withdrawalsTable).where(eq(withdrawalsTable.status, "pending"));
  const [fraudAlertsResult] = await db.select({ value: count() }).from(fraudEventsTable).where(eq(fraudEventsTable.resolved, false));

  const totalRevenueResult = await db
    .select({ total: sql`COALESCE(SUM(${conversionsTable.amount}), 0)` })
    .from(conversionsTable)
    .where(eq(conversionsTable.status, "completed"));

  const totalRevenue = parseFloat(String(totalRevenueResult[0]?.total ?? 0));

  res.json({
    totalUsers: totalUsersResult.value,
    activeUsers: activeUsersResult.value,
    totalOffers: totalOffersResult.value,
    totalConversions: totalConversionsResult.value,
    totalRevenue,
    pendingWithdrawals: pendingWithdrawalsResult.value,
    fraudAlerts: fraudAlertsResult.value,
  });
});

router.get("/admin/users", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "50"))));
  const offset = (page - 1) * limit;
  const search = req.query.search as string | undefined;
  const statusFilter = req.query.status as string | undefined;

  const whereConditions = [];
  if (search) {
    whereConditions.push(
      or(
        ilike(usersTable.email, `%${search}%`),
        ilike(usersTable.firstName, `%${search}%`),
        ilike(usersTable.lastName, `%${search}%`)
      )
    );
  }
  if (statusFilter) {
    whereConditions.push(eq(userProfilesTable.status, statusFilter as "active" | "warned" | "banned"));
  }

  const whereClause = whereConditions.length > 0 ? and(...whereConditions) : undefined;

  const [users, [{ value: total }]] = await Promise.all([
    db
      .select({
        id: usersTable.id,
        email: usersTable.email,
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
        createdAt: usersTable.createdAt,
        balance: userProfilesTable.balance,
        totalEarned: userProfilesTable.totalEarned,
        totalWithdrawn: userProfilesTable.totalWithdrawn,
        status: userProfilesTable.status,
        riskScore: userProfilesTable.riskScore,
        isAdmin: userProfilesTable.isAdmin,
      })
      .from(usersTable)
      .leftJoin(userProfilesTable, eq(usersTable.id, userProfilesTable.userId))
      .where(whereClause)
      .orderBy(desc(usersTable.createdAt))
      .limit(limit)
      .offset(offset),
    db
      .select({ value: count() })
      .from(usersTable)
      .leftJoin(userProfilesTable, eq(usersTable.id, userProfilesTable.userId))
      .where(whereClause),
  ]);

  res.json({
    items: users.map((u) => ({
      id: u.id,
      email: u.email,
      firstName: u.firstName,
      lastName: u.lastName,
      balance: parseFloat(String(u.balance ?? "0")),
      totalEarned: parseFloat(String(u.totalEarned ?? "0")),
      totalWithdrawn: parseFloat(String(u.totalWithdrawn ?? "0")),
      status: u.status ?? "active",
      riskScore: u.riskScore ?? 0,
      isAdmin: u.isAdmin ?? false,
      createdAt: u.createdAt,
    })),
    total,
    page,
    limit,
  });
});

router.put("/admin/users/:userId/status", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const userId = String(req.params.userId);
  const { status } = req.body;

  if (userId === adminUser.id && status !== "active") {
    res.status(400).json({ error: "You cannot ban or warn your own account" });
    return;
  }

  const validStatuses = ["active", "warned", "banned"];
  if (!validStatuses.includes(status)) {
    res.status(400).json({ error: "Invalid status" });
    return;
  }

  await db
    .update(userProfilesTable)
    .set({ status })
    .where(eq(userProfilesTable.userId, userId));

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "update_user_status",
    targetId: userId,
    targetType: "user",
    details: { status, note: req.body.note },
  });

  if (status === "banned") {
    await db.insert(notificationsTable).values({
      userId,
      title: "Account Suspended",
      message: "Your account has been suspended. Please contact support for assistance.",
      type: "error",
    });
  } else if (status === "warned") {
    await db.insert(notificationsTable).values({
      userId,
      title: "Account Warning",
      message: "Your account has received a warning. Please review our terms of service.",
      type: "warning",
    });
  }

  const [user] = await db.select({
    id: usersTable.id,
    email: usersTable.email,
    firstName: usersTable.firstName,
    lastName: usersTable.lastName,
    createdAt: usersTable.createdAt,
    balance: userProfilesTable.balance,
    status: userProfilesTable.status,
    riskScore: userProfilesTable.riskScore,
    isAdmin: userProfilesTable.isAdmin,
  }).from(usersTable)
    .leftJoin(userProfilesTable, eq(usersTable.id, userProfilesTable.userId))
    .where(eq(usersTable.id, userId));

  res.json({
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    balance: parseFloat(String(user.balance ?? "0")),
    status: user.status ?? "active",
    riskScore: user.riskScore ?? 0,
    isAdmin: user.isAdmin ?? false,
    createdAt: user.createdAt,
  });
});

router.post("/admin/users/:userId/adjust-balance", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const userId = String(req.params.userId);
  const { amount, note } = req.body;
  const parsedAmount = parseFloat(amount);

  if (isNaN(parsedAmount) || parsedAmount === 0) {
    res.status(400).json({ error: "Invalid amount" });
    return;
  }

  const [updated] = await db
    .update(userProfilesTable)
    .set({
      balance: sql`${userProfilesTable.balance} + ${parsedAmount}`,
      totalEarned: parsedAmount > 0
        ? sql`${userProfilesTable.totalEarned} + ${parsedAmount}`
        : userProfilesTable.totalEarned,
    })
    .where(
      parsedAmount < 0
        ? sql`${userProfilesTable.userId} = ${userId} AND CAST(${userProfilesTable.balance} AS NUMERIC) >= ${Math.abs(parsedAmount)}`
        : eq(userProfilesTable.userId, userId)
    )
    .returning();

  if (!updated) {
    res.status(400).json({ error: "User not found or insufficient balance" });
    return;
  }

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: parsedAmount > 0 ? "add_balance" : "deduct_balance",
    targetId: userId,
    targetType: "user",
    details: { amount: parsedAmount, note: note ?? null },
  });

  await db.insert(notificationsTable).values({
    userId,
    title: parsedAmount > 0 ? "Points Added" : "Points Deducted",
    message: parsedAmount > 0
      ? `An admin has added $${parsedAmount.toFixed(2)} to your account.${note ? ` Note: ${note}` : ""}`
      : `An admin has deducted $${Math.abs(parsedAmount).toFixed(2)} from your account.${note ? ` Reason: ${note}` : ""}`,
    type: parsedAmount > 0 ? "success" : "warning",
  });

  res.json({
    balance: parseFloat(String(updated.balance ?? "0")),
    totalEarned: parseFloat(String(updated.totalEarned ?? "0")),
  });
});

router.get("/admin/offers", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "50"))));
  const offset = (page - 1) * limit;

  const items = await db.select().from(offersTable).limit(limit).offset(offset).orderBy(desc(offersTable.createdAt));
  const [{ value: total }] = await db.select({ value: count() }).from(offersTable);

  res.json({
    items: items.map(formatOffer),
    total,
    page,
    limit,
  });
});

router.post("/admin/offers", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const { title, description, category, payout, imageUrl, offerUrl, difficulty, estimatedTime, isActive } = req.body;
  if (!title || !description || !category || !payout || !offerUrl) {
    res.status(400).json({ error: "Missing required fields" });
    return;
  }

  const [offer] = await db.insert(offersTable).values({
    title,
    description,
    category,
    payout: String(payout),
    imageUrl: imageUrl ?? null,
    offerUrl,
    difficulty: difficulty ?? "medium",
    estimatedTime: estimatedTime ?? null,
    isActive: isActive !== false,
  }).returning();

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "create_offer",
    targetId: String(offer.id),
    targetType: "offer",
    details: { title },
  });

  res.status(201).json(formatOffer(offer));
});

router.put("/admin/offers/:offerId", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const offerId = parseInt(String(req.params.offerId));
  const updates: Partial<typeof offersTable.$inferInsert> = {};

  if (req.body.title !== undefined) updates.title = req.body.title;
  if (req.body.description !== undefined) updates.description = req.body.description;
  if (req.body.category !== undefined) updates.category = req.body.category;
  if (req.body.payout !== undefined) updates.payout = String(req.body.payout);
  if (req.body.imageUrl !== undefined) updates.imageUrl = req.body.imageUrl;
  if (req.body.offerUrl !== undefined) updates.offerUrl = req.body.offerUrl;
  if (req.body.difficulty !== undefined) updates.difficulty = req.body.difficulty;
  if (req.body.estimatedTime !== undefined) updates.estimatedTime = req.body.estimatedTime;
  if (req.body.isActive !== undefined) updates.isActive = req.body.isActive;

  const [offer] = await db
    .update(offersTable)
    .set(updates)
    .where(eq(offersTable.id, offerId))
    .returning();

  if (!offer) {
    res.status(404).json({ error: "Offer not found" });
    return;
  }

  res.json(formatOffer(offer));
});

router.delete("/admin/offers/:offerId", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const offerId = parseInt(String(req.params.offerId));
  await db.delete(offersTable).where(eq(offersTable.id, offerId));

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "delete_offer",
    targetId: String(offerId),
    targetType: "offer",
    details: {},
  });

  res.json({ success: true });
});

router.get("/admin/withdrawals", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(1000, Math.max(1, parseInt(String(req.query.limit ?? "50"))));
  const offset = (page - 1) * limit;
  const statusFilter = req.query.status as string | undefined;

  const conditions = statusFilter ? [eq(withdrawalsTable.status, statusFilter)] : [];

  const items = await db
    .select({
      id: withdrawalsTable.id,
      userId: withdrawalsTable.userId,
      userEmail: usersTable.email,
      amount: withdrawalsTable.amount,
      method: withdrawalsTable.method,
      address: withdrawalsTable.address,
      status: withdrawalsTable.status,
      adminNote: withdrawalsTable.adminNote,
      createdAt: withdrawalsTable.createdAt,
    })
    .from(withdrawalsTable)
    .leftJoin(usersTable, eq(withdrawalsTable.userId, usersTable.id))
    .where(and(...conditions))
    .orderBy(desc(withdrawalsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ value: total }] = await db.select({ value: count() }).from(withdrawalsTable).where(and(...conditions));

  // Always compute the true pending sum across ALL rows (not just this page)
  const [{ pendingSum }] = await db
    .select({ pendingSum: sql<string>`COALESCE(SUM(${withdrawalsTable.amount}), 0)` })
    .from(withdrawalsTable)
    .where(eq(withdrawalsTable.status, "pending"));

  res.json({
    items: items.map((w) => ({
      ...w,
      amount: parseFloat(String(w.amount)),
    })),
    total,
    page,
    limit,
    totalPendingValue: parseFloat(pendingSum),
  });
});

router.put("/admin/withdrawals/:withdrawalId/status", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const withdrawalId = parseInt(String(req.params.withdrawalId));
  const { status, note } = req.body;

  const validStatuses = ["approved", "rejected"];
  if (!validStatuses.includes(status)) {
    res.status(400).json({ error: "Invalid status" });
    return;
  }

  const withdrawal = await db.transaction(async (tx) => {
    const [w] = await tx
      .update(withdrawalsTable)
      .set({ status, adminNote: note ?? null })
      .where(eq(withdrawalsTable.id, withdrawalId))
      .returning();

    if (!w) return null;

    if (status === "rejected") {
      const amount = parseFloat(String(w.amount));
      await tx.update(userProfilesTable).set({
        balance: sql`${userProfilesTable.balance} + ${amount}`,
        totalWithdrawn: sql`GREATEST(CAST(${userProfilesTable.totalWithdrawn} AS NUMERIC) - ${amount}, 0)`,
      }).where(eq(userProfilesTable.userId, w.userId));
    }

    return w;
  });

  if (!withdrawal) {
    res.status(404).json({ error: "Withdrawal not found" });
    return;
  }

  const withdrawalAmount = parseFloat(String(withdrawal.amount));

  if (status === "rejected") {
    await db.insert(notificationsTable).values({
      userId: withdrawal.userId,
      title: "Withdrawal Rejected",
      message: `Your withdrawal of $${withdrawalAmount.toFixed(2)} was rejected. ${note ? `Reason: ${note}` : ""}`,
      type: "error",
    });
    // Balance was refunded — tell the wallet widget to refresh immediately
    pushSseEvent(withdrawal.userId, "balance_updated", { delta: withdrawalAmount });
  } else if (status === "approved") {
    await db.insert(notificationsTable).values({
      userId: withdrawal.userId,
      title: "Withdrawal Approved",
      message: `Your withdrawal of $${withdrawalAmount.toFixed(2)} has been approved and is being processed.`,
      type: "success",
    });
  }

  // Notify the user's withdrawals page of the status change in real time
  pushSseEvent(withdrawal.userId, "withdrawal_updated", {
    id: withdrawal.id,
    status,
    amount: withdrawalAmount,
  });

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "update_withdrawal_status",
    targetId: String(withdrawalId),
    targetType: "withdrawal",
    details: { status, note },
  });

  res.json({
    ...withdrawal,
    amount: parseFloat(String(withdrawal.amount)),
  });
});

router.get("/admin/conversions", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "50"))));
  const offset = (page - 1) * limit;
  const statusFilter = req.query.status as string | undefined;

  const conditions = statusFilter ? [eq(conversionsTable.status, statusFilter)] : [];

  const items = await db
    .select({
      id: conversionsTable.id,
      clickId: conversionsTable.clickId,
      userId: conversionsTable.userId,
      offerId: conversionsTable.offerId,
      offerTitle: offersTable.title,
      amount: conversionsTable.amount,
      status: conversionsTable.status,
      createdAt: conversionsTable.createdAt,
    })
    .from(conversionsTable)
    .leftJoin(offersTable, eq(conversionsTable.offerId, offersTable.id))
    .where(and(...conditions))
    .orderBy(desc(conversionsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ value: total }] = await db.select({ value: count() }).from(conversionsTable).where(and(...conditions));

  res.json({
    items: items.map((c) => ({
      ...c,
      amount: parseFloat(String(c.amount)),
      offerTitle: c.offerTitle ?? "Unknown Offer",
    })),
    total,
    page,
    limit,
  });
});


// ── Manual Refund / Credit Adjustment ───────────────────────────────────────
// Find a user by email OR by wallet address (matched against any prior
// withdrawal address) and add or remove USD credits. Writes admin audit log
// and notifies the user.
router.post("/admin/manual-refund", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const lookup    = String(req.body?.lookup ?? "").trim();
  const mode      = String(req.body?.mode   ?? "");
  const amountUsd = parseFloat(String(req.body?.amountUsd ?? "0"));
  const note      = req.body?.note ? String(req.body.note) : null;

  if (!lookup) {
    res.status(400).json({ error: "Email or wallet address is required" });
    return;
  }
  if (mode !== "add" && mode !== "remove") {
    res.status(400).json({ error: "mode must be 'add' or 'remove'" });
    return;
  }
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
    res.status(400).json({ error: "Amount must be a positive number" });
    return;
  }

  // Resolve target user — try email first, then any wallet address from
  // their withdrawals history.
  let targetUser: { id: string; email: string | null } | null = null;
  if (lookup.includes("@")) {
    const [u] = await db
      .select({ id: usersTable.id, email: usersTable.email })
      .from(usersTable)
      .where(sql`LOWER(${usersTable.email}) = LOWER(${lookup})`)
      .limit(1);
    if (u) targetUser = u;
  }
  if (!targetUser) {
    const rows = await db.execute(sql`
      SELECT u.id, u.email
      FROM withdrawals w
      JOIN users u ON u.id = w.user_id
      WHERE LOWER(w.address) = LOWER(${lookup})
      LIMIT 1
    `);
    const r = rows.rows[0] as { id: string; email: string | null } | undefined;
    if (r) targetUser = r;
  }

  if (!targetUser) {
    res.status(404).json({ error: "No user found for that email or wallet address" });
    return;
  }

  const delta = mode === "add" ? amountUsd : -amountUsd;

  const [updated] = await db
    .update(userProfilesTable)
    .set({
      balance: sql`${userProfilesTable.balance} + ${delta}`,
      totalEarned: delta > 0
        ? sql`${userProfilesTable.totalEarned} + ${delta}`
        : userProfilesTable.totalEarned,
    })
    .where(
      delta < 0
        ? sql`${userProfilesTable.userId} = ${targetUser.id} AND CAST(${userProfilesTable.balance} AS NUMERIC) >= ${Math.abs(delta)}`
        : eq(userProfilesTable.userId, targetUser.id)
    )
    .returning();

  if (!updated) {
    res.status(400).json({ error: "User profile not found or insufficient balance" });
    return;
  }

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: delta > 0 ? "manual_refund_add" : "manual_refund_remove",
    targetId: targetUser.id,
    targetType: "user",
    details: { amount: delta, lookup, note },
  });

  await db.insert(notificationsTable).values({
    userId: targetUser.id,
    title: delta > 0 ? "Credits Added" : "Credits Adjusted",
    message: delta > 0
      ? `An admin has added $${amountUsd.toFixed(2)} to your account.${note ? ` Note: ${note}` : ""}`
      : `An admin has removed $${amountUsd.toFixed(2)} from your account.${note ? ` Reason: ${note}` : ""}`,
    type: delta > 0 ? "success" : "warning",
  });

  logger.info(
    { adminId: adminUser.id, targetUserId: targetUser.id, delta, lookup, note },
    "Manual refund applied",
  );

  res.json({
    user: { id: targetUser.id, email: targetUser.email },
    mode,
    amountUsd,
    newBalance: parseFloat(String(updated.balance ?? "0")),
  });
});

// ── Live Completions feed ───────────────────────────────────────────────────
// Real-time stream of every completed offer across all networks.
// Network is parsed from the conversion's clickId prefix
// (e.g. "clickwall:<userId>:<txid>") falling back to postback_data->>'source'.
router.get("/admin/live-completions", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const range = String(req.query.range ?? "all");
  const page  = Math.max(1, parseInt(String(req.query.page  ?? "1")));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "20"))));
  const offset = (page - 1) * limit;

  let since: Date | null = null;
  if (range === "today") {
    since = new Date(); since.setHours(0, 0, 0, 0);
  } else if (range === "week") {
    since = new Date(); since.setDate(since.getDate() - 7);
  } else if (range === "month") {
    since = new Date(); since.setDate(since.getDate() - 30);
  }

  const conds = [eq(conversionsTable.status, "completed")];
  if (since) conds.push(sql`${conversionsTable.createdAt} >= ${since}`);

  const items = await db
    .select({
      id:         conversionsTable.id,
      clickId:    conversionsTable.clickId,
      userId:     conversionsTable.userId,
      userEmail:  usersTable.email,
      // Prefer the internal offer title; for external offerwall conversions
      // (no internal offer row) fall back to the various offer-name keys
      // that different networks store in postback_data.
      offerTitle: sql<string>`COALESCE(
        ${offersTable.title},
        ${conversionsTable.postbackData}->>'offer_name',
        ${conversionsTable.postbackData}->>'offername',
        ${conversionsTable.postbackData}->>'OFFER_NAME',
        ${conversionsTable.postbackData}->>'offer_title',
        ${conversionsTable.postbackData}->>'name',
        'Unknown Offer'
      )`,
      postbackData: conversionsTable.postbackData,
      amount:     conversionsTable.amount,
      createdAt:  conversionsTable.createdAt,
    })
    .from(conversionsTable)
    .leftJoin(offersTable, eq(conversionsTable.offerId, offersTable.id))
    .leftJoin(usersTable,  eq(conversionsTable.userId,  usersTable.id))
    .where(and(...conds))
    .orderBy(desc(conversionsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ value: total }] = await db
    .select({ value: count() })
    .from(conversionsTable)
    .where(and(...conds));

  // Sum revenue across the entire range (not just this page) so "Revenue" tile
  // is meaningful as users paginate.
  const [{ revenue }] = await db
    .select({ revenue: sql<string>`COALESCE(SUM(${conversionsTable.amount}), 0)` })
    .from(conversionsTable)
    .where(and(...conds));

  const totalPages = Math.max(1, Math.ceil(Number(total) / limit));

  res.json({
    items: items.map((c) => {
      const prefix = (c.clickId ?? "").split(":")[0]?.toLowerCase() ?? "";
      const pdata  = (c.postbackData ?? {}) as Record<string, unknown>;
      const network =
        prefix && prefix !== c.clickId
          ? prefix
          : (typeof pdata.source === "string" ? (pdata.source as string) : "unknown");
      return {
        id:         c.id,
        offerTitle: c.offerTitle || "Unknown Offer",
        userId:     c.userId,
        userEmail:  c.userEmail ?? null,
        network,
        amount:     parseFloat(String(c.amount)),
        createdAt:  c.createdAt,
      };
    }),
    total,
    totalRevenue: parseFloat(String(revenue)),
    page,
    limit,
    totalPages,
  });
});

router.get("/admin/wallet-lookup", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const address = (req.query.address as string ?? "").trim();
  if (!address) {
    res.status(400).json({ error: "address is required" });
    return;
  }

  // 1. Find all users who have any withdrawal with this address
  const userRows = await db.execute(sql`
    SELECT DISTINCT w.user_id, u.email
    FROM withdrawals w
    LEFT JOIN users u ON u.id = w.user_id
    WHERE LOWER(w.address) = LOWER(${address})
  `);

  if (!userRows.rows.length) {
    res.json({ users: [], pendingWithdrawals: [], completedOffers: [], totalPendingPayout: 0 });
    return;
  }

  const userIds = userRows.rows.map((r: any) => r.user_id as string);
  const users   = userRows.rows.map((r: any) => ({ id: r.user_id, email: r.email }));

  // 2. Pending WITHDRAWALS (pending payouts) for these users
  const withdrawalRows = await db.execute(sql`
    SELECT
      w.id,
      w.user_id,
      u.email,
      w.amount::float   AS amount,
      w.method,
      w.created_at
    FROM withdrawals w
    LEFT JOIN users u ON u.id = w.user_id
    WHERE w.user_id = ANY(${sql.raw(`ARRAY['${userIds.join("','")}']`)})
      AND w.status = 'pending'
    ORDER BY w.amount DESC
  `);

  const totalPendingPayout = (withdrawalRows.rows as any[]).reduce((s: number, r: any) => s + Number(r.amount), 0);

  // Only show offer breakdowns when there are actually pending withdrawals
  // These are the completed conversions (credited offers) that make up the pending payout
  let offerRows: any = { rows: [] };
  if (withdrawalRows.rows.length > 0) {
    // Get the earliest pending withdrawal date to bound the conversions
    const earliestWithdrawal = (withdrawalRows.rows as any[]).reduce((min: string, r: any) =>
      !min || r.created_at < min ? r.created_at : min, "");

    offerRows = await db.execute(sql`
      SELECT
        COALESCE(
          o.title,
          c.postback_data->>'offer_name',
          c.postback_data->>'offername',
          'Unknown Offer'
        )                                               AS offer_name,
        COALESCE(c.postback_data->>'source', 'unknown') AS source,
        COUNT(*)::int                                   AS times_done,
        SUM(c.amount)::float                            AS total_amount
      FROM conversions c
      LEFT JOIN offers o ON o.id = c.offer_id
      WHERE c.user_id = ANY(${sql.raw(`ARRAY['${userIds.join("','")}']`)})
        AND c.status = 'completed'
        AND c.created_at <= ${earliestWithdrawal}::timestamptz
      GROUP BY offer_name, source
      ORDER BY total_amount DESC
    `);
  }

  const totalOffersValue = (offerRows.rows as any[]).reduce((s: number, r: any) => s + Number(r.total_amount), 0);

  res.json({
    users,
    pendingWithdrawals: withdrawalRows.rows,
    pendingOffers: offerRows.rows,
    totalPendingPayout,
    totalOffersValue,
  });
});

router.get("/admin/analytics", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const period = (req.query.period as string) ?? "30d";
  const days = period === "7d" ? 7 : period === "90d" ? 90 : 30;

  const since = new Date();
  since.setDate(since.getDate() - days);

  const [totalRevResult] = await db
    .select({ total: sql`COALESCE(SUM(${conversionsTable.amount}), 0)` })
    .from(conversionsTable)
    .where(and(eq(conversionsTable.status, "completed"), sql`${conversionsTable.createdAt} >= ${since}`));

  const [totalUsersResult] = await db.select({ value: count() }).from(usersTable);
  const [totalConversionsResult] = await db.select({ value: count() }).from(conversionsTable).where(and(eq(conversionsTable.status, "completed"), sql`${conversionsTable.createdAt} >= ${since}`));
  const [totalWithdrawalsResult] = await db
    .select({ total: sql`COALESCE(SUM(${withdrawalsTable.amount}), 0)` })
    .from(withdrawalsTable)
    .where(and(eq(withdrawalsTable.status, "approved"), sql`${withdrawalsTable.createdAt} >= ${since}`));

  const dailyRevRows = await db
    .select({
      date: sql<string>`DATE(${conversionsTable.createdAt})::text`,
      revenue: sql<string>`COALESCE(SUM(${conversionsTable.amount}), 0)`,
      conversions: sql<number>`COUNT(*)`,
    })
    .from(conversionsTable)
    .where(and(eq(conversionsTable.status, "completed"), sql`${conversionsTable.createdAt} >= ${since}`))
    .groupBy(sql`DATE(${conversionsTable.createdAt})`);

  const dailyUserRows = await db
    .select({
      date: sql<string>`DATE(${usersTable.createdAt})::text`,
      newUsers: sql<number>`COUNT(*)`,
    })
    .from(usersTable)
    .where(sql`${usersTable.createdAt} >= ${since}`)
    .groupBy(sql`DATE(${usersTable.createdAt})`);

  const revByDate = new Map(dailyRevRows.map((r) => [r.date, { revenue: parseFloat(r.revenue), conversions: Number(r.conversions) }]));
  const usersByDate = new Map(dailyUserRows.map((r) => [r.date, Number(r.newUsers)]));

  const dailyStats = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split("T")[0];
    const rev = revByDate.get(dateStr) ?? { revenue: 0, conversions: 0 };
    dailyStats.push({
      date: dateStr,
      revenue: rev.revenue,
      conversions: rev.conversions,
      newUsers: usersByDate.get(dateStr) ?? 0,
    });
  }

  res.json({
    period,
    totalRevenue: parseFloat(String(totalRevResult.total ?? 0)),
    totalUsers: totalUsersResult.value,
    totalConversions: totalConversionsResult.value,
    totalWithdrawals: parseFloat(String(totalWithdrawalsResult?.total ?? 0)),
    dailyStats,
  });
});

router.get("/admin/fraud", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "50"))));
  const offset = (page - 1) * limit;

  const items = await db
    .select({
      id: fraudEventsTable.id,
      userId: fraudEventsTable.userId,
      userEmail: usersTable.email,
      type: fraudEventsTable.type,
      severity: fraudEventsTable.severity,
      details: fraudEventsTable.details,
      resolved: fraudEventsTable.resolved,
      createdAt: fraudEventsTable.createdAt,
    })
    .from(fraudEventsTable)
    .leftJoin(usersTable, eq(fraudEventsTable.userId, usersTable.id))
    .orderBy(desc(fraudEventsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ value: total }] = await db.select({ value: count() }).from(fraudEventsTable);

  res.json({ items, total, page, limit });
});

// ── Shared Signals (multi-account detection) ─────────────────────────────────
// Returns groups of users sharing the same IP or the same withdrawal wallet.
router.get("/admin/fraud/shared-signals", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  // Users sharing the same last-seen IP (≥ 2 accounts per IP)
  const sharedIpRows = await db.execute(sql`
    SELECT up.last_ip AS ip,
           json_agg(json_build_object(
             'userId',     u.id,
             'email',      u.email,
             'firstName',  u.first_name,
             'status',     up.status,
             'riskScore',  up.risk_score,
             'fraudFlag',  up.fraud_flag
           ) ORDER BY u.created_at) AS users,
           count(*)::int AS user_count
    FROM user_profiles up
    JOIN users u ON up.user_id = u.id
    WHERE up.last_ip IS NOT NULL
    GROUP BY up.last_ip
    HAVING count(*) >= 2
    ORDER BY count(*) DESC
    LIMIT 100
  `);

  // Users sharing the same withdrawal wallet/address (≥ 2 distinct users)
  const sharedWalletRows = await db.execute(sql`
    SELECT w.address,
           w.method,
           json_agg(DISTINCT jsonb_build_object(
             'userId',    u.id,
             'email',     u.email,
             'firstName', u.first_name
           )) AS users,
           count(DISTINCT w.user_id)::int AS user_count
    FROM withdrawals w
    JOIN users u ON w.user_id = u.id
    GROUP BY w.address, w.method
    HAVING count(DISTINCT w.user_id) >= 2
    ORDER BY count(DISTINCT w.user_id) DESC
    LIMIT 100
  `);

  res.json({
    sharedIp:     sharedIpRows.rows,
    sharedWallet: sharedWalletRows.rows,
  });
});

router.get("/admin/logs", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "50"))));
  const offset = (page - 1) * limit;

  const items = await db
    .select({
      id: adminLogsTable.id,
      adminId: adminLogsTable.adminId,
      adminEmail: usersTable.email,
      action: adminLogsTable.action,
      targetId: adminLogsTable.targetId,
      targetType: adminLogsTable.targetType,
      details: adminLogsTable.details,
      createdAt: adminLogsTable.createdAt,
    })
    .from(adminLogsTable)
    .leftJoin(usersTable, eq(adminLogsTable.adminId, usersTable.id))
    .orderBy(desc(adminLogsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const [{ value: total }] = await db.select({ value: count() }).from(adminLogsTable);

  res.json({ items, total, page, limit });
});

router.get("/admin/traffic", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const daysParam = parseInt(String(req.query.days ?? "30"));
  const days = [7, 30, 90].includes(daysParam) ? daysParam : 30;

  const since = new Date();
  since.setDate(since.getDate() - days);

  const [
    totalSessionsResult,
    totalCompletedResult,
    totalPendingResult,
    dailySessionRows,
    dailyConversionRows,
    networkBreakdownRows,
  ] = await Promise.all([
    // Total offerwall opens (sessions) = "clicks"
    db.select({ value: count() })
      .from(offerwallSessionsTable)
      .where(gte(offerwallSessionsTable.createdAt, since)),

    // Total completed conversions
    db.select({ value: count() })
      .from(conversionsTable)
      .where(and(gte(conversionsTable.createdAt, since), eq(conversionsTable.status, "completed"))),

    // Total pending conversions
    db.select({ value: count() })
      .from(conversionsTable)
      .where(and(gte(conversionsTable.createdAt, since), eq(conversionsTable.status, "pending"))),

    // Daily sessions (offerwall opens = clicks)
    db.select({
      date: sql<string>`DATE(${offerwallSessionsTable.createdAt})::text`,
      clicks: sql<number>`COUNT(*)`,
    })
      .from(offerwallSessionsTable)
      .where(gte(offerwallSessionsTable.createdAt, since))
      .groupBy(sql`DATE(${offerwallSessionsTable.createdAt})`),

    // Daily conversions (completed + pending)
    db.select({
      date: sql<string>`DATE(${conversionsTable.createdAt})::text`,
      completed: sql<number>`SUM(CASE WHEN ${conversionsTable.status} = 'completed' THEN 1 ELSE 0 END)`,
      pending: sql<number>`SUM(CASE WHEN ${conversionsTable.status} = 'pending' THEN 1 ELSE 0 END)`,
    })
      .from(conversionsTable)
      .where(gte(conversionsTable.createdAt, since))
      .groupBy(sql`DATE(${conversionsTable.createdAt})`),

    // Network breakdown — conversions by source
    db.select({
      network: sql<string>`COALESCE(${conversionsTable.postbackData}->>'source', 'unknown')`,
      completed: sql<number>`SUM(CASE WHEN ${conversionsTable.status} = 'completed' THEN 1 ELSE 0 END)`,
      pending: sql<number>`SUM(CASE WHEN ${conversionsTable.status} = 'pending' THEN 1 ELSE 0 END)`,
      total: sql<number>`COUNT(*)`,
    })
      .from(conversionsTable)
      .where(gte(conversionsTable.createdAt, since))
      .groupBy(sql`COALESCE(${conversionsTable.postbackData}->>'source', 'unknown')`),
  ]);

  const totalClicks = Number(totalSessionsResult[0]?.value ?? 0);
  const totalCompleted = Number(totalCompletedResult[0]?.value ?? 0);
  const totalPending = Number(totalPendingResult[0]?.value ?? 0);

  const sessionsByDate = new Map(dailySessionRows.map((r) => [r.date, Number(r.clicks)]));
  const convByDate = new Map(dailyConversionRows.map((r) => [r.date, {
    completed: Number(r.completed),
    pending: Number(r.pending),
  }]));

  const dailyStats = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const dateStr = date.toISOString().split("T")[0]!;
    const clicks = sessionsByDate.get(dateStr) ?? 0;
    const conv = convByDate.get(dateStr) ?? { completed: 0, pending: 0 };
    const conversionRate = clicks > 0 ? ((conv.completed / clicks) * 100).toFixed(1) : "0.0";
    dailyStats.push({ date: dateStr, clicks, ...conv, conversionRate: parseFloat(conversionRate) });
  }

  const conversionRate = totalClicks > 0
    ? ((totalCompleted / totalClicks) * 100).toFixed(1)
    : "0.0";

  const networkStats = networkBreakdownRows
    .map((r) => ({
      network: r.network,
      completed: Number(r.completed),
      pending: Number(r.pending),
      total: Number(r.total),
    }))
    .sort((a, b) => b.total - a.total);

  res.json({
    totalClicks,
    totalStarted: totalPending,
    totalCompleted,
    totalPending,
    conversionRate: parseFloat(conversionRate),
    daily: dailyStats,
    networkStats,
  });
});


// ── Point Discount / Withdrawal Fee ──────────────────────────────────────────

const POINT_DISCOUNT_KEY = "point_discount_pct";

router.get("/admin/point-discount", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const [row] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, POINT_DISCOUNT_KEY));
  const discountPct = typeof row?.value === "number" ? row.value : 0;
  res.json({ discountPct });
});

router.put("/admin/point-discount", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const { discountPct } = req.body as { discountPct?: unknown };
  const n = Number(discountPct);
  if (isNaN(n) || n < 0 || n > 50) {
    res.status(400).json({ error: "discountPct must be between 0 and 50" });
    return;
  }
  await db
    .insert(platformSettingsTable)
    .values({ key: POINT_DISCOUNT_KEY, value: n })
    .onConflictDoUpdate({
      target: platformSettingsTable.key,
      set: { value: n },
    });
  await db.insert(adminLogsTable).values({
    adminId: admin.id,
    action: "update_point_discount",
    targetType: "platform_settings",
    details: { discountPct: n },
  });
  logger.info({ discountPct: n, adminId: admin.id }, "Point discount updated");
  res.json({ discountPct: n });
});

// ── Offerwall rates (admin-controlled payout percentage per network) ─────────
// Stored as a single jsonb blob under platform_settings key `offerwall_rates`.
// Shape: { [network]: number }   where number ∈ [0, 100] is the percentage
// of the gross postback payout that is credited to the user. Default = 100.
// Example: 70 → user gets $0.70 for a $1.00 postback. Applied at every credit
// point in offerwall.ts via getOfferwallRatePct().

const OFFERWALL_RATES_KEY = "offerwall_rates";
const OFFERWALL_NETWORKS = [
  "adtowall", "offery", "pixylabs", "adswedmedia", "ovnix",
  "zadfly", "taskwall", "upwall", "playtime", "clickwall",
  "pubscale", "gemiad",
  // Planned but not yet integrated — rates are stored so they take effect
  // automatically when the postback handlers are added.
  "flexwall", "mmwall", "adtogame",
] as const;

type OfferwallRatesMap = Record<string, number>;

function clampPct(n: unknown): number | null {
  const v = Number(n);
  if (!isFinite(v)) return null;
  if (v < 0 || v > 100) return null;
  return Math.round(v * 100) / 100; // keep 2 decimals
}

async function readOfferwallRates(): Promise<OfferwallRatesMap> {
  const [row] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, OFFERWALL_RATES_KEY));
  const stored = (row?.value && typeof row.value === "object" && !Array.isArray(row.value))
    ? (row.value as Record<string, unknown>)
    : {};
  // Default every known network to 100% (full payout) unless overridden.
  const result: OfferwallRatesMap = {};
  for (const net of OFFERWALL_NETWORKS) {
    const v = clampPct(stored[net]);
    result[net] = v === null ? 100 : v;
  }
  return result;
}

router.get("/admin/offerwall-rates", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const rates = await readOfferwallRates();
  res.json({ rates, networks: OFFERWALL_NETWORKS });
});

router.put("/admin/offerwall-rates", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const body = req.body as { rates?: unknown };
  if (!body.rates || typeof body.rates !== "object" || Array.isArray(body.rates)) {
    res.status(400).json({ error: "rates must be an object keyed by network" });
    return;
  }
  const incoming = body.rates as Record<string, unknown>;
  const current = await readOfferwallRates();
  for (const [net, val] of Object.entries(incoming)) {
    if (!(OFFERWALL_NETWORKS as readonly string[]).includes(net)) {
      res.status(400).json({ error: `Unknown network: ${net}` });
      return;
    }
    const pct = clampPct(val);
    if (pct === null) {
      res.status(400).json({ error: `${net}: rate must be a number between 0 and 100` });
      return;
    }
    current[net] = pct;
  }
  await db
    .insert(platformSettingsTable)
    .values({ key: OFFERWALL_RATES_KEY, value: current })
    .onConflictDoUpdate({
      target: platformSettingsTable.key,
      set: { value: current },
    });
  // Refresh in-memory cache so postbacks see the new rates immediately
  // without waiting for the next periodic reload.
  setOfferwallRatesCache(current);
  await db.insert(adminLogsTable).values({
    adminId: admin.id,
    action: "update_offerwall_rates",
    targetType: "platform_settings",
    details: { updated: Object.keys(incoming), rates: current },
  });
  logger.info({ updated: Object.keys(incoming), adminId: admin.id }, "Offerwall rates updated");
  res.json({ rates: current });
});

// ── Offerwall Deductions ──────────────────────────────────────────────────────
// Shape: { [network]: number } where number ∈ [0, 100] is the percentage of
// gross revenue that the network charges as their platform fee (their cut).
// Default = 0 (no deduction). Used in net-profit to derive the real net profit.

const OFFERWALL_DEDUCTIONS_KEY = "offerwall_deductions";

async function readOfferwallDeductions(): Promise<OfferwallRatesMap> {
  const [row] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, OFFERWALL_DEDUCTIONS_KEY));
  const stored = (row?.value && typeof row.value === "object" && !Array.isArray(row.value))
    ? (row.value as Record<string, unknown>)
    : {};
  const result: OfferwallRatesMap = {};
  for (const net of OFFERWALL_NETWORKS) {
    const v = clampPct(stored[net]);
    result[net] = v === null ? 0 : v;
  }
  return result;
}

router.get("/admin/offerwall-deductions", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const deductions = await readOfferwallDeductions();
  res.json({ deductions, networks: OFFERWALL_NETWORKS });
});

router.put("/admin/offerwall-deductions", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const body = req.body as { deductions?: unknown };
  if (!body.deductions || typeof body.deductions !== "object" || Array.isArray(body.deductions)) {
    res.status(400).json({ error: "deductions must be an object keyed by network" });
    return;
  }
  const incoming = body.deductions as Record<string, unknown>;
  const current = await readOfferwallDeductions();
  for (const [net, val] of Object.entries(incoming)) {
    if (!(OFFERWALL_NETWORKS as readonly string[]).includes(net)) {
      res.status(400).json({ error: `Unknown network: ${net}` });
      return;
    }
    const pct = clampPct(val);
    if (pct === null) {
      res.status(400).json({ error: `${net}: deduction must be a number between 0 and 100` });
      return;
    }
    current[net] = pct;
  }
  await db
    .insert(platformSettingsTable)
    .values({ key: OFFERWALL_DEDUCTIONS_KEY, value: current })
    .onConflictDoUpdate({
      target: platformSettingsTable.key,
      set: { value: current },
    });
  await db.insert(adminLogsTable).values({
    adminId: admin.id,
    action: "update_offerwall_deductions",
    targetType: "platform_settings",
    details: { updated: Object.keys(incoming), deductions: current },
  });
  logger.info({ updated: Object.keys(incoming), adminId: admin.id }, "Offerwall deductions updated");
  res.json({ deductions: current });
});

// ── Offerwall Revenue Adjustments ─────────────────────────────────────────────
// Shape: { [network]: number } where number is a USD amount added on top of
// the postback-derived gross revenue. Used to account for conversions that
// arrived before postbacks were working (e.g. blocked by IP allowlist).
// Does NOT credit user balances — purely a reporting/accounting correction.

const OFFERWALL_ADJ_KEY = "offerwall_revenue_adjustments";

type AdjMap = Record<string, number>;

async function readRevenueAdjustments(): Promise<AdjMap> {
  const [row] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, OFFERWALL_ADJ_KEY));
  const stored = (row?.value && typeof row.value === "object" && !Array.isArray(row.value))
    ? (row.value as Record<string, unknown>)
    : {};
  const result: AdjMap = {};
  for (const net of OFFERWALL_NETWORKS) {
    const v = Number(stored[net]);
    result[net] = isFinite(v) && v >= 0 ? Math.round(v * 10000) / 10000 : 0;
  }
  return result;
}

router.get("/admin/offerwall-revenue-adjustments", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const adjustments = await readRevenueAdjustments();
  res.json({ adjustments, networks: OFFERWALL_NETWORKS });
});

router.put("/admin/offerwall-revenue-adjustments", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const body = req.body as { adjustments?: unknown };
  if (!body.adjustments || typeof body.adjustments !== "object" || Array.isArray(body.adjustments)) {
    res.status(400).json({ error: "adjustments must be an object keyed by network" });
    return;
  }
  const incoming = body.adjustments as Record<string, unknown>;
  const current = await readRevenueAdjustments();
  for (const [net, val] of Object.entries(incoming)) {
    if (!(OFFERWALL_NETWORKS as readonly string[]).includes(net)) {
      res.status(400).json({ error: `Unknown network: ${net}` });
      return;
    }
    const v = Number(val);
    if (!isFinite(v) || v < 0) {
      res.status(400).json({ error: `${net}: adjustment must be a non-negative number` });
      return;
    }
    current[net] = Math.round(v * 10000) / 10000;
  }
  await db
    .insert(platformSettingsTable)
    .values({ key: OFFERWALL_ADJ_KEY, value: current })
    .onConflictDoUpdate({
      target: platformSettingsTable.key,
      set: { value: current },
    });
  await db.insert(adminLogsTable).values({
    adminId: admin.id,
    action: "update_offerwall_revenue_adjustments",
    targetType: "platform_settings",
    details: { updated: Object.keys(incoming), adjustments: current },
  });
  logger.info({ updated: Object.keys(incoming), adminId: admin.id }, "Offerwall revenue adjustments updated");
  res.json({ adjustments: current });
});

// ── Net Profit Analytics ──────────────────────────────────────────────────────
// Calculates gross revenue, user payouts, and platform profit per network
// using current configured rates to back-calculate from stored net amounts.
router.get("/admin/net-profit", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const period = String(req.query.period ?? "month");
  const nowUtc = new Date();
  let from: Date;
  let to: Date = new Date(nowUtc);

  if (period === "today") {
    from = new Date(Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), nowUtc.getUTCDate()));
    to = new Date(from.getTime() + 86400000 - 1);
  } else if (period === "week") {
    // Start of current calendar week (Monday 00:00 UTC)
    const dayOfWeek = nowUtc.getUTCDay(); // 0=Sun, 1=Mon … 6=Sat
    const daysSinceMonday = (dayOfWeek + 6) % 7;
    from = new Date(Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), nowUtc.getUTCDate() - daysSinceMonday));
  } else if (period === "month") {
    from = new Date(Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), 1));
  } else if (period === "alltime") {
    from = new Date("2020-01-01T00:00:00Z");
  } else if (period === "custom") {
    const pf = new Date(String(req.query.from ?? ""));
    const pt = new Date(String(req.query.to ?? ""));
    if (isNaN(pf.getTime()) || isNaN(pt.getTime())) {
      res.status(400).json({ error: "Invalid date range. Use ISO date strings." });
      return;
    }
    from = pf;
    to = new Date(pt.getFullYear(), pt.getMonth(), pt.getDate(), 23, 59, 59, 999);
  } else {
    from = new Date(Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), 1));
  }

  // Load current rates, deductions, and manual adjustments from DB
  const [ratesRow] = await db.select().from(platformSettingsTable).where(eq(platformSettingsTable.key, "offerwall_rates"));
  const rates: Record<string, number> = {};
  if (ratesRow?.value && typeof ratesRow.value === "object" && !Array.isArray(ratesRow.value)) {
    for (const [k, v] of Object.entries(ratesRow.value as Record<string, unknown>)) {
      const n = Number(v);
      if (isFinite(n)) rates[k] = Math.max(0, Math.min(100, n));
    }
  }
  const deductions = await readOfferwallDeductions();
  const adjustments = await readRevenueAdjustments();

  // Query conversions grouped by network source
  const convRows = await db
    .select({
      network: sql<string>`COALESCE(${conversionsTable.postbackData}->>'source', 'unknown')`,
      convCount: count(),
      totalAmount: sql<string>`COALESCE(SUM(${conversionsTable.amount}::numeric), 0)`,
    })
    .from(conversionsTable)
    .where(and(
      sql`${conversionsTable.status} IN ('completed', 'chargeback', 'reversed')`,
      gte(conversionsTable.createdAt, from),
      lte(conversionsTable.createdAt, to),
    ))
    .groupBy(sql`COALESCE(${conversionsTable.postbackData}->>'source', 'unknown')`);

  // Query withdrawals approved/paid in the period
  const [wdResult] = await db
    .select({ total: sql<string>`COALESCE(SUM(${withdrawalsTable.amount}::numeric), 0)` })
    .from(withdrawalsTable)
    .where(and(
      eq(withdrawalsTable.status, "approved"),
      gte(withdrawalsTable.createdAt, from),
      lte(withdrawalsTable.createdAt, to),
    ));

  // Build per-network profit breakdown
  const networks = convRows
    .map(row => {
      const network = row.network;
      const netEarned = parseFloat(String(row.totalAmount));
      const rate = rates[network] ?? 100;
      // grossRevenue = netEarned / (rate/100)  →  what the network paid us
      const postbackGross = rate > 0 ? (netEarned * 100) / rate : netEarned;
      // manualAdj = admin-entered USD to account for unrecorded conversions
      const manualAdj = adjustments[network] ?? 0;
      const gross = postbackGross + manualAdj;
      const profit = gross - netEarned;
      const margin = gross > 0 ? (profit / gross) * 100 : 0;
      // deduction = network platform fee (% of gross they charge us)
      const deductionPct = deductions[network] ?? 0;
      const deductionAmount = gross * (deductionPct / 100);
      const realProfit = profit - deductionAmount;
      return {
        network,
        rate,
        conversions: Number(row.convCount),
        netEarned: parseFloat(netEarned.toFixed(4)),
        grossRevenue: parseFloat(gross.toFixed(4)),
        postbackGross: parseFloat(postbackGross.toFixed(4)),
        manualAdj: parseFloat(manualAdj.toFixed(4)),
        profit: parseFloat(profit.toFixed(4)),
        margin: parseFloat(margin.toFixed(2)),
        deductionPct,
        deductionAmount: parseFloat(deductionAmount.toFixed(4)),
        realProfit: parseFloat(realProfit.toFixed(4)),
      };
    })
    .sort((a, b) => b.grossRevenue - a.grossRevenue);

  const totalNetEarned = networks.reduce((s, n) => s + n.netEarned, 0);
  const totalGross = networks.reduce((s, n) => s + n.grossRevenue, 0);
  const totalProfit = networks.reduce((s, n) => s + n.profit, 0);
  const totalDeduction = networks.reduce((s, n) => s + n.deductionAmount, 0);
  const totalRealProfit = networks.reduce((s, n) => s + n.realProfit, 0);
  const totalConversions = networks.reduce((s, n) => s + n.conversions, 0);
  const withdrawalsApproved = parseFloat(parseFloat(String(wdResult?.total ?? "0")).toFixed(4));

  res.json({
    period,
    from: from.toISOString(),
    to: to.toISOString(),
    networks,
    totals: {
      conversions: totalConversions,
      netEarned: parseFloat(totalNetEarned.toFixed(4)),
      grossRevenue: parseFloat(totalGross.toFixed(4)),
      profit: parseFloat(totalProfit.toFixed(4)),
      margin: totalGross > 0 ? parseFloat(((totalProfit / totalGross) * 100).toFixed(2)) : 0,
      totalDeduction: parseFloat(totalDeduction.toFixed(4)),
      realProfit: parseFloat(totalRealProfit.toFixed(4)),
    },
    withdrawalsApproved,
    netAfterWithdrawals: parseFloat((totalRealProfit - withdrawalsApproved).toFixed(4)),
  });
});

// ── Offerwall partner settings (visibility + sort order) ─────────────────────
// Stored as a single jsonb blob under platform_settings key
// `offerwall_partner_settings`. Shape: { [id]: { isVisible: bool, sortOrder: number } }
// Consumed by GET /offerwall/status which exposes the map under `_settings`
// for the public Offers page to filter and sort partner cards.
router.get("/admin/offerwall-partner-settings", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const settings = await readOfferwallPartnerSettings();
  res.json({ settings, partnerIds: OFFERWALL_PARTNER_IDS });
});

router.put("/admin/offerwall-partner-settings", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  const body = req.body as { settings?: unknown };
  if (!body.settings || typeof body.settings !== "object" || Array.isArray(body.settings)) {
    res.status(400).json({ error: "settings must be an object keyed by partner id" });
    return;
  }
  const incoming = body.settings as Record<string, unknown>;
  // Validate each entry's shape, but only require the fields that are present —
  // the read-then-merge pattern allows partial updates safely.
  const current = await readOfferwallPartnerSettings();
  const merged: PartnerSettingsMap = { ...current };
  for (const [id, raw] of Object.entries(incoming)) {
    if (!(OFFERWALL_PARTNER_IDS as readonly string[]).includes(id)) {
      res.status(400).json({ error: `Unknown partner id: ${id}` });
      return;
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      res.status(400).json({ error: `Invalid settings for ${id}` });
      return;
    }
    const o = raw as Record<string, unknown>;
    const next = { ...merged[id]! };
    if ("isVisible" in o) {
      if (typeof o.isVisible !== "boolean") {
        res.status(400).json({ error: `${id}: isVisible must be boolean` });
        return;
      }
      next.isVisible = o.isVisible;
    }
    if ("sortOrder" in o) {
      const so = Number(o.sortOrder);
      if (!isFinite(so)) {
        res.status(400).json({ error: `${id}: sortOrder must be a number` });
        return;
      }
      next.sortOrder = Math.round(so);
    }
    merged[id] = next;
  }
  await writeOfferwallPartnerSettings(merged);
  await db.insert(adminLogsTable).values({
    adminId: admin.id,
    action: "update_offerwall_partner_settings",
    targetType: "platform_settings",
    details: { updated: Object.keys(incoming) },
  });
  logger.info({ updated: Object.keys(incoming), adminId: admin.id }, "Offerwall partner settings updated");
  res.json({ settings: merged });
});


function formatOffer(offer: typeof offersTable.$inferSelect) {
  return {
    id: offer.id,
    title: offer.title,
    description: offer.description,
    category: offer.category,
    payout: parseFloat(String(offer.payout)),
    imageUrl: offer.imageUrl,
    offerUrl: offer.offerUrl,
    difficulty: offer.difficulty ?? "medium",
    estimatedTime: offer.estimatedTime,
    isActive: offer.isActive,
    createdAt: offer.createdAt,
  };
}

router.get("/admin/settings", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  res.json(getAllSettings());
});

router.put("/admin/settings", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const { key, value } = req.body as { key: string; value: string };
  if (!key || typeof value !== "string") {
    res.status(400).json({ error: "key and value required" });
    return;
  }
  try {
    await setCfg(key, value);
    logger.info({ key }, "Admin updated app setting");
    res.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to update";
    logger.error({ err, key }, "Failed to update setting");
    res.status(400).json({ error: message });
  }
});

// ─── AI Intelligence Admin Endpoints ─────────────────────────────────────────

router.get("/admin/ai/batch-history", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const history = await db.select()
    .from(aiBatchAnalysisTable)
    .orderBy(desc(aiBatchAnalysisTable.runAt))
    .limit(20);

  res.json({ history });
});

router.post("/admin/ai/batch-run", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  res.json({ status: "started", message: "Batch analysis running in background" });

  runBatchAnalysis()
    .then(() => logger.info({ adminId: admin.id }, "Admin-triggered batch analysis complete"))
    .catch(err => logger.error({ err }, "Admin-triggered batch analysis failed"));
});

router.get("/admin/ai/user-scores", async (req: Request, res: Response) => {
  const admin = await requireAdmin(req, res);
  if (!admin) return;

  const users = await db.select({
    userId: userProfilesTable.userId,
    riskScore: userProfilesTable.riskScore,
    trustScore: userProfilesTable.trustScore,
    fraudFlag: userProfilesTable.fraudFlag,
    status: userProfilesTable.status,
    lastAnalysisAt: userProfilesTable.lastAnalysisAt,
    totalEarned: userProfilesTable.totalEarned,
  })
    .from(userProfilesTable)
    .orderBy(desc(userProfilesTable.riskScore))
    .limit(100);

  const highRisk = users.filter(u => u.riskScore >= 70).length;
  const flagged = users.filter(u => u.fraudFlag).length;

  res.json({ total: users.length, highRisk, flagged, users });
});

// ─── Withdrawal Review Endpoint ───────────────────────────────────────────────
// Returns all DB data immediately (no AI call — fast). AI is fetched separately.
router.get("/admin/withdrawals/:withdrawalId/review", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const withdrawalId = parseInt(String(req.params.withdrawalId));
  if (isNaN(withdrawalId)) { res.status(400).json({ error: "Invalid id" }); return; }

  // 1. Core withdrawal + user data (required to derive userId for subsequent queries)
  const [row] = await db
    .select({
      id: withdrawalsTable.id,
      userId: withdrawalsTable.userId,
      userEmail: usersTable.email,
      userFirstName: usersTable.firstName,
      userLastName: usersTable.lastName,
      userCreatedAt: usersTable.createdAt,
      amount: withdrawalsTable.amount,
      method: withdrawalsTable.method,
      address: withdrawalsTable.address,
      status: withdrawalsTable.status,
      adminNote: withdrawalsTable.adminNote,
      createdAt: withdrawalsTable.createdAt,
      riskScore: userProfilesTable.riskScore,
      trustScore: userProfilesTable.trustScore,
      fraudFlag: userProfilesTable.fraudFlag,
      lastIp: userProfilesTable.lastIp,
      deviceFingerprint: userProfilesTable.deviceFingerprint,
      userStatus: userProfilesTable.status,
      totalEarned: userProfilesTable.totalEarned,
      balance: userProfilesTable.balance,
      lastAnalysisAt: userProfilesTable.lastAnalysisAt,
    })
    .from(withdrawalsTable)
    .leftJoin(usersTable, eq(withdrawalsTable.userId, usersTable.id))
    .leftJoin(userProfilesTable, eq(withdrawalsTable.userId, userProfilesTable.userId))
    .where(eq(withdrawalsTable.id, withdrawalId));

  if (!row) { res.status(404).json({ error: "Not found" }); return; }

  const userId = row.userId;
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  // 2. Run all remaining queries in parallel
  const [
    completions,
    ipHistory,
    ipChanges24hRows,
    fraudHistory,
    statsToday,
    statsTotal,
    auditLogs,
  ] = await Promise.all([
    // Recent completions
    db.select({
      id: conversionsTable.id,
      clickId: conversionsTable.clickId,
      offerId: conversionsTable.offerId,
      offerTitle: offersTable.title,
      amount: conversionsTable.amount,
      status: conversionsTable.status,
      postbackData: conversionsTable.postbackData,
      completedAt: conversionsTable.createdAt,
    })
    .from(conversionsTable)
    .leftJoin(offersTable, eq(conversionsTable.offerId, offersTable.id))
    .where(and(eq(conversionsTable.userId, userId), sql`${conversionsTable.status} IN ('approved','completed')`))
    .orderBy(desc(conversionsTable.createdAt))
    .limit(30),

    // IP history
    db.selectDistinct({ ip: offerClicksTable.ipAddress, lastSeen: sql<string>`MAX(${offerClicksTable.createdAt})` })
    .from(offerClicksTable)
    .where(eq(offerClicksTable.userId, userId))
    .groupBy(offerClicksTable.ipAddress)
    .orderBy(sql`MAX(${offerClicksTable.createdAt}) DESC`)
    .limit(20),

    // Unique IPs in 24h
    db.select({ cnt: sql<string>`COUNT(DISTINCT ${offerClicksTable.ipAddress})` })
    .from(offerClicksTable)
    .where(and(eq(offerClicksTable.userId, userId), sql`${offerClicksTable.createdAt} >= ${since24h}`)),

    // Fraud events
    db.select()
    .from(fraudEventsTable)
    .where(eq(fraudEventsTable.userId, userId))
    .orderBy(desc(fraudEventsTable.createdAt))
    .limit(20),

    // Stats today
    db.select({
      cnt: count(),
      earned: sql<string>`COALESCE(SUM(${conversionsTable.amount}::numeric), 0)`,
    })
    .from(conversionsTable)
    .where(and(eq(conversionsTable.userId, userId), sql`${conversionsTable.createdAt} >= ${since24h}`, sql`${conversionsTable.status} IN ('approved','completed')`)),

    // Total withdrawals
    db.select({ cnt: count() })
    .from(withdrawalsTable)
    .where(eq(withdrawalsTable.userId, userId)),

    // Audit logs
    db.select({
      id: adminLogsTable.id,
      adminId: adminLogsTable.adminId,
      adminEmail: usersTable.email,
      action: adminLogsTable.action,
      details: adminLogsTable.details,
      createdAt: adminLogsTable.createdAt,
    })
    .from(adminLogsTable)
    .leftJoin(usersTable, eq(adminLogsTable.adminId, usersTable.id))
    .where(and(
      eq(adminLogsTable.targetType, "withdrawal"),
      eq(adminLogsTable.targetId, String(withdrawalId)),
    ))
    .orderBy(desc(adminLogsTable.createdAt))
    .limit(20),
  ]);

  const uniqueIps24h = Math.max(0, Number(ipChanges24hRows[0]?.cnt ?? 0) - 1);

  // 3. Grab click timestamps for completions (depends on step 2 completions result)
  const clickIds = completions.map(c => c.clickId).filter(Boolean);
  const clickTimestamps: Record<string, { ipAddress: string | null; userAgent: string | null; clickedAt: Date }> = {};
  if (clickIds.length > 0) {
    const clicks = await db
      .select({
        clickId: offerClicksTable.clickId,
        ipAddress: offerClicksTable.ipAddress,
        userAgent: offerClicksTable.userAgent,
        clickedAt: offerClicksTable.createdAt,
      })
      .from(offerClicksTable)
      .where(inArray(offerClicksTable.clickId, clickIds))
      .limit(clickIds.length);
    for (const c of clicks) {
      if (c.clickId) clickTimestamps[c.clickId] = { ipAddress: c.ipAddress, userAgent: c.userAgent, clickedAt: c.clickedAt };
    }
  }

  // 4. Build enriched completions list
  const enrichedCompletions = completions.map(c => {
    const click = c.clickId ? clickTimestamps[c.clickId] : null;
    const completionTimeSec = click
      ? Math.round((new Date(c.completedAt).getTime() - new Date(click.clickedAt).getTime()) / 1000)
      : null;
    const pb = c.postbackData as Record<string, unknown> | null;
    return {
      id: c.id,
      offerName: c.offerTitle ?? (pb?.offer_name as string | null) ?? "Unknown Offer",
      network: (pb?.source as string | null) ?? (pb?.network as string | null) ?? "Unknown",
      startTime: click?.clickedAt ?? null,
      completionTime: c.completedAt,
      completionTimeSec,
      amount: parseFloat(String(c.amount)),
      status: c.status,
      ip: click?.ipAddress ?? null,
      userAgent: click?.userAgent ?? null,
    };
  });

  res.json({
    withdrawal: {
      id: row.id,
      amount: parseFloat(String(row.amount)),
      method: row.method,
      address: row.address,
      status: row.status,
      adminNote: row.adminNote,
      createdAt: row.createdAt,
    },
    user: {
      id: userId,
      email: row.userEmail,
      firstName: row.userFirstName,
      lastName: row.userLastName,
      createdAt: row.userCreatedAt,
      status: row.userStatus,
      riskScore: row.riskScore ?? 0,
      trustScore: row.trustScore ?? 50,
      fraudFlag: row.fraudFlag ?? false,
      lastIp: row.lastIp,
      totalEarned: parseFloat(String(row.totalEarned ?? 0)),
      balance: parseFloat(String(row.balance ?? 0)),
      lastAnalysisAt: row.lastAnalysisAt,
      totalWithdrawals: (statsTotal as Array<{ cnt: number }>)[0]?.cnt ?? 0,
    },
    completions: enrichedCompletions,
    ipHistory: ipHistory.map(r => ({ ip: r.ip, lastSeen: r.lastSeen })),
    uniqueIps24h,
    fraudHistory: fraudHistory.map(f => ({
      id: f.id,
      type: f.type,
      severity: f.severity,
      details: f.details,
      resolved: f.resolved,
      ipAddress: f.ipAddress,
      createdAt: f.createdAt,
    })),
    aiAnalysis: null,
    auditLogs: (auditLogs as Array<{ id: number; adminId: string; adminEmail: string | null; action: string; details: unknown; createdAt: Date }>).map(l => ({
      id: l.id,
      adminEmail: l.adminEmail ?? l.adminId,
      action: l.action,
      details: l.details,
      createdAt: l.createdAt,
    })),
  });
});

// ─── Withdrawal AI Analysis (separate — run async after modal opens) ──────────
router.post("/admin/withdrawals/:withdrawalId/analyze", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const withdrawalId = parseInt(String(req.params.withdrawalId));
  if (isNaN(withdrawalId)) { res.status(400).json({ error: "Invalid id" }); return; }

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  // Fetch only what we need for AI context
  const [[row], statsToday, ipChanges24hRows] = await Promise.all([
    db.select({
      userId: withdrawalsTable.userId,
      amount: withdrawalsTable.amount,
      userCreatedAt: usersTable.createdAt,
      riskScore: userProfilesTable.riskScore,
    })
    .from(withdrawalsTable)
    .leftJoin(usersTable, eq(withdrawalsTable.userId, usersTable.id))
    .leftJoin(userProfilesTable, eq(withdrawalsTable.userId, userProfilesTable.userId))
    .where(eq(withdrawalsTable.id, withdrawalId))
    .limit(1),

    db.select({ cnt: count(), earned: sql<string>`COALESCE(SUM(${conversionsTable.amount}::numeric), 0)` })
    .from(conversionsTable)
    .where(and(
      sql`${conversionsTable.userId} = (SELECT user_id FROM withdrawals WHERE id = ${withdrawalId})`,
      sql`${conversionsTable.createdAt} >= ${since24h}`,
      sql`${conversionsTable.status} IN ('approved','completed')`,
    )),

    db.select({ cnt: sql<string>`COUNT(DISTINCT ip_address)` })
    .from(offerClicksTable)
    .where(and(
      sql`${offerClicksTable.userId} = (SELECT user_id FROM withdrawals WHERE id = ${withdrawalId})`,
      sql`${offerClicksTable.createdAt} >= ${since24h}`,
    )),
  ]);

  if (!row) { res.status(404).json({ error: "Not found" }); return; }

  const offersCompleted24h = Number(statsToday[0]?.cnt ?? 0);
  const earningsToday = parseFloat(String(statsToday[0]?.earned ?? 0));
  const uniqueIps24h = Math.max(0, Number(ipChanges24hRows[0]?.cnt ?? 0) - 1);

  try {
    const { realtimeFraudScore } = await import("../lib/intelligence.js");
    const aiAnalysis = await realtimeFraudScore({
      userId: row.userId,
      action: "withdrawal_requested",
      amount: parseFloat(String(row.amount)),
      ipChanges: uniqueIps24h,
      offersCompleted24h,
      earningsToday,
      currentRiskScore: row.riskScore ?? 0,
      accountAgeDays: row.userCreatedAt
        ? Math.floor((Date.now() - new Date(row.userCreatedAt).getTime()) / 86400000)
        : undefined,
    });
    res.json({ aiAnalysis });
  } catch (err) {
    logger.warn({ err }, "AI analysis failed for withdrawal review");
    res.status(500).json({ error: "AI analysis failed" });
  }
});

// ─── User action from withdrawal review (suspend / ban) ───────────────────────
router.post("/admin/withdrawals/:withdrawalId/user-action", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const withdrawalId = parseInt(String(req.params.withdrawalId));
  const { action, note } = req.body as { action: "suspend" | "ban"; note?: string };

  if (!["suspend", "ban"].includes(action)) {
    res.status(400).json({ error: "Invalid action" }); return;
  }

  const [withdrawal] = await db.select().from(withdrawalsTable).where(eq(withdrawalsTable.id, withdrawalId));
  if (!withdrawal) { res.status(404).json({ error: "Not found" }); return; }

  const newStatus = action === "ban" ? "banned" : "suspended";
  await db.update(userProfilesTable)
    .set({ status: newStatus })
    .where(eq(userProfilesTable.userId, withdrawal.userId));

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: `${action}_user_from_withdrawal_review`,
    targetId: String(withdrawalId),
    targetType: "withdrawal",
    details: { userId: withdrawal.userId, action, note },
  });

  res.json({ success: true, newStatus });
});

// ─── Push Notification Broadcast ──────────────────────────────────────────────

router.post("/admin/push/broadcast", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const { title, body, url } = req.body as { title?: string; body?: string; url?: string };
  if (!title?.trim() || !body?.trim()) {
    res.status(400).json({ success: false, message: "Title and body are required" });
    return;
  }

  try {
    const result = await sendPushToAll({ title: title.trim(), body: body.trim(), url: url?.trim() });
    logger.info({ adminId: adminUser.id, sent: result.sent }, "Admin broadcast push sent");
    await db.insert(adminLogsTable).values({
      adminId: adminUser.id,
      action: "push_broadcast",
      targetType: "push",
      details: { title, body, url, sent: result.sent },
    });
    res.json({ success: true, sent: result.sent, removed: result.removed });
  } catch (err) {
    logger.error({ err }, "Failed to send broadcast push");
    res.status(500).json({ success: false, message: "Failed to send push notification" });
  }
});

router.post("/admin/push/send-to-user", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const { userId, title, body, url } = req.body as { userId?: string; title?: string; body?: string; url?: string };
  if (!userId?.trim() || !title?.trim() || !body?.trim()) {
    res.status(400).json({ success: false, message: "userId, title, and body are required" });
    return;
  }

  try {
    await sendPushToUser(userId.trim(), { title: title.trim(), body: body.trim(), url: url?.trim() });
    logger.info({ adminId: adminUser.id, targetUserId: userId }, "Admin push sent to user");
    await db.insert(adminLogsTable).values({
      adminId: adminUser.id,
      action: "push_send_to_user",
      targetId: userId,
      targetType: "push",
      details: { title, body, url },
    });
    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, "Failed to send push to user");
    res.status(500).json({ success: false, message: "Failed to send push notification" });
  }
});

// ── Banned Wallets ────────────────────────────────────────────────────────────

router.get("/admin/banned-wallets", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const rows = await db.select().from(bannedWalletsTable).orderBy(desc(bannedWalletsTable.createdAt));
  res.json({ items: rows });
});

router.post("/admin/banned-wallets", async (req: Request, res: Response) => {
  const adminUser = req.user as AuthUser;
  if (!(await requireAdmin(req, res))) return;

  const address = (req.body.address ?? "").trim();
  const reason  = (req.body.reason ?? "").trim() || null;

  if (!address) {
    res.status(400).json({ error: "address is required" });
    return;
  }

  try {
    const [row] = await db.insert(bannedWalletsTable).values({
      address,
      reason,
      bannedBy: adminUser.email ?? adminUser.id,
    }).onConflictDoNothing().returning();

    if (!row) {
      res.status(409).json({ error: "This wallet address is already banned" });
      return;
    }

    await db.insert(adminLogsTable).values({
      adminId: adminUser.id,
      action: "ban_wallet",
      targetId: address,
      targetType: "wallet",
      details: { reason },
    });

    res.json({ success: true, item: row });
  } catch (err) {
    logger.error({ err }, "Failed to ban wallet");
    res.status(500).json({ error: "Failed to ban wallet" });
  }
});

router.delete("/admin/banned-wallets/:id", async (req: Request, res: Response) => {
  const adminUser = req.user as AuthUser;
  if (!(await requireAdmin(req, res))) return;

  const id = Number(req.params.id);
  if (!id) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const [deleted] = await db.delete(bannedWalletsTable).where(eq(bannedWalletsTable.id, id)).returning();
  if (!deleted) {
    res.status(404).json({ error: "Not found" });
    return;
  }

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "unban_wallet",
    targetId: deleted.address,
    targetType: "wallet",
    details: {},
  });

  res.json({ success: true });
});

// ── Coupon Management ─────────────────────────────────────────────────────────

function generateCouponCode(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const length = Math.random() < 0.5 ? 10 : 12;
  let code = "";
  for (let i = 0; i < length; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

router.post("/admin/coupons/generate", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const quantity = Math.min(500, Math.max(1, parseInt(String(req.body.quantity ?? "1"))));
  const rawType = String(req.body.couponType ?? "balance");
  const couponType = ["balance", "level_boost", "random_balance"].includes(rawType) ? rawType : "balance";

  // Multi-use: null = single use (legacy), number = max uses
  const rawMaxUses = req.body.maxUses;
  let maxUses: number | null = null;
  if ((couponType === "level_boost" || couponType === "random_balance") && rawMaxUses !== undefined && rawMaxUses !== null) {
    const parsed = parseInt(String(rawMaxUses));
    if (!isNaN(parsed) && parsed >= 1 && parsed <= 100000) maxUses = parsed;
  }

  // Expiry: null = never, otherwise a Date
  let expiresAt: Date | null = null;
  const rawExpiry = req.body.expiresAt;
  if (rawExpiry) {
    const d = new Date(rawExpiry);
    if (!isNaN(d.getTime()) && d > new Date()) expiresAt = d;
  }

  // Prize tiers for random_balance coupons
  type PrizeTier = { amount: number; chance: number };
  let prizeTiers: PrizeTier[] | null = null;
  if (couponType === "random_balance") {
    const rawTiers = req.body.prizeTiers;
    if (!Array.isArray(rawTiers) || rawTiers.length < 2 || rawTiers.length > 10) {
      res.status(400).json({ error: "Random coupons require 2–10 prize tiers" });
      return;
    }
    prizeTiers = [];
    for (const t of rawTiers) {
      const amount = parseFloat(String(t.amount ?? "0"));
      const chance = parseFloat(String(t.chance ?? "0"));
      if (isNaN(amount) || amount <= 0 || amount > 1000) {
        res.status(400).json({ error: "Each prize amount must be $0.01–$1000" });
        return;
      }
      if (isNaN(chance) || chance <= 0 || chance > 100) {
        res.status(400).json({ error: "Each prize chance must be between 0.1–100" });
        return;
      }
      prizeTiers.push({ amount: parseFloat(amount.toFixed(4)), chance: parseFloat(chance.toFixed(2)) });
    }
    const totalChance = prizeTiers.reduce((s, t) => s + t.chance, 0);
    if (Math.abs(totalChance - 100) > 0.5) {
      res.status(400).json({ error: `Prize chances must sum to 100% (currently ${totalChance.toFixed(1)}%)` });
      return;
    }
  }

  let amountUsd: number;
  if (couponType === "level_boost" || couponType === "random_balance") {
    amountUsd = 0; // Level boost grants XP; random_balance amount determined at redemption
  } else {
    amountUsd = parseFloat(String(req.body.amountUsd ?? "0"));
    if (isNaN(amountUsd) || amountUsd <= 0 || amountUsd > 1000) {
      res.status(400).json({ error: "Amount must be between $0.01 and $1000" });
      return;
    }
  }

  // Custom code: admin can specify exact letters/numbers (e.g. "WASSIM123")
  const rawCustomCode = String(req.body.customCode ?? "").trim().toUpperCase().replace(/\s/g, "");
  const customCode = rawCustomCode.length > 0 ? rawCustomCode : null;

  if (customCode !== null) {
    if (!/^[A-Z0-9]{3,16}$/.test(customCode)) {
      res.status(400).json({ error: "Custom code must be 3–16 letters and numbers only (A–Z, 0–9)" });
      return;
    }
    if (quantity > 1) {
      res.status(400).json({ error: "When using a custom code, quantity must be 1" });
      return;
    }
  }

  const codes: string[] = [];
  const existingCodes = new Set(
    (await db.select({ code: couponsTable.code }).from(couponsTable)).map(r => r.code)
  );

  if (customCode !== null) {
    if (existingCodes.has(customCode)) {
      res.status(409).json({ error: `Code "${customCode}" already exists. Choose a different code.` });
      return;
    }
    codes.push(customCode);
  } else {
    for (let i = 0; i < quantity; i++) {
      let code: string;
      let attempts = 0;
      do {
        code = generateCouponCode();
        attempts++;
      } while (existingCodes.has(code) && attempts < 100);
      existingCodes.add(code);
      codes.push(code);
    }
  }

  const rows = codes.map(code => ({
    code,
    amountUsd: amountUsd.toFixed(4),
    couponType,
    createdBy: adminUser.id,
    maxUses,
    expiresAt,
    prizeTiers: prizeTiers ?? undefined,
  }));

  const inserted = await db.insert(couponsTable).values(rows).returning();

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "generate_coupons",
    targetType: "coupon",
    details: { quantity, amountUsd, couponType, maxUses, expiresAt },
  });

  res.json({ success: true, count: inserted.length, couponType, coupons: inserted.map(c => ({ code: c.code, amountUsd: c.amountUsd, couponType: c.couponType, maxUses: c.maxUses, expiresAt: c.expiresAt })) });
});

router.get("/admin/coupons/redemptions-by-ip", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  // Day boundaries: prefer explicit ISO `from`/`to` from the client (so the day
  // matches the admin's local timezone), then `date=YYYY-MM-DD` (treated as UTC
  // for legacy callers), then default to UTC today.
  const fromParam = String(req.query.from ?? "").trim();
  const toParam = String(req.query.to ?? "").trim();
  const dateParam = String(req.query.date ?? "").trim();
  let dayStart: Date;
  let dayEnd: Date;
  const parsedFrom = fromParam ? new Date(fromParam) : null;
  const parsedTo = toParam ? new Date(toParam) : null;
  if (
    parsedFrom && !Number.isNaN(parsedFrom.getTime()) &&
    parsedTo && !Number.isNaN(parsedTo.getTime()) &&
    parsedTo.getTime() > parsedFrom.getTime() &&
    parsedTo.getTime() - parsedFrom.getTime() <= 32 * 24 * 60 * 60 * 1000
  ) {
    dayStart = parsedFrom;
    dayEnd = parsedTo;
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    dayStart = new Date(`${dateParam}T00:00:00.000Z`);
    dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  } else {
    const now = new Date();
    dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  }

  const rows = await db
    .select({
      id: couponsTable.id,
      code: couponsTable.code,
      amountUsd: couponsTable.amountUsd,
      redeemedBy: couponsTable.redeemedBy,
      redeemedByEmail: usersTable.email,
      redeemedAt: couponsTable.redeemedAt,
      redeemedIp: couponsTable.redeemedIp,
    })
    .from(couponsTable)
    .leftJoin(usersTable, eq(usersTable.id, couponsTable.redeemedBy))
    .where(
      and(
        eq(couponsTable.isRedeemed, true),
        gte(couponsTable.redeemedAt, dayStart),
        sql`${couponsTable.redeemedAt} < ${dayEnd}`,
      ),
    )
    .orderBy(desc(couponsTable.redeemedAt));

  type CouponRow = typeof rows[number];
  type Group = {
    ip: string;
    count: number;
    totalUsd: number;
    firstRedeemedAt: string | null;
    lastRedeemedAt: string | null;
    coupons: Array<{
      id: number;
      code: string;
      amountUsd: string;
      redeemedAt: string | null;
      redeemedBy: string | null;
      redeemedByEmail: string | null;
    }>;
  };

  const groups = new Map<string, Group>();
  for (const r of rows as CouponRow[]) {
    const ip = r.redeemedIp ?? "unknown";
    let g = groups.get(ip);
    if (!g) {
      g = {
        ip,
        count: 0,
        totalUsd: 0,
        firstRedeemedAt: null,
        lastRedeemedAt: null,
        coupons: [],
      };
      groups.set(ip, g);
    }
    g.count += 1;
    g.totalUsd += Number(r.amountUsd ?? 0);
    const at = r.redeemedAt ? new Date(r.redeemedAt).toISOString() : null;
    if (at) {
      if (!g.firstRedeemedAt || at < g.firstRedeemedAt) g.firstRedeemedAt = at;
      if (!g.lastRedeemedAt || at > g.lastRedeemedAt) g.lastRedeemedAt = at;
    }
    g.coupons.push({
      id: r.id,
      code: r.code,
      amountUsd: r.amountUsd,
      redeemedAt: at,
      redeemedBy: r.redeemedBy,
      redeemedByEmail: r.redeemedByEmail,
    });
  }

  const items = Array.from(groups.values())
    .sort((a, b) => b.count - a.count || b.totalUsd - a.totalUsd)
    .map((g) => ({ ...g, totalUsd: g.totalUsd.toFixed(2) }));

  // Prefer the client's calendar date for display so non-UTC admins see the
  // same day they selected, even though the data window is in UTC.
  const responseDate = /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
    ? dateParam
    : dayStart.toISOString().slice(0, 10);

  res.json({
    items,
    date: responseDate,
    dayStart: dayStart.toISOString(),
    dayEnd: dayEnd.toISOString(),
    totalRedemptions: rows.length,
    uniqueIps: items.length,
  });
});

router.get("/admin/coupons", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit ?? "50"))));
  const offset = (page - 1) * limit;
  const filter = String(req.query.filter ?? "all");

  const baseQuery = db
    .select({
      id: couponsTable.id,
      code: couponsTable.code,
      amountUsd: couponsTable.amountUsd,
      couponType: couponsTable.couponType,
      isRedeemed: couponsTable.isRedeemed,
      redeemedBy: couponsTable.redeemedBy,
      redeemedAt: couponsTable.redeemedAt,
      redeemedIp: couponsTable.redeemedIp,
      createdAt: couponsTable.createdAt,
      redeemedByEmail: usersTable.email,
      maxUses: couponsTable.maxUses,
      usedCount: couponsTable.usedCount,
      expiresAt: couponsTable.expiresAt,
    })
    .from(couponsTable)
    .leftJoin(usersTable, eq(usersTable.id, couponsTable.redeemedBy))
    .orderBy(desc(couponsTable.createdAt))
    .limit(limit)
    .offset(offset);

  const filterCond =
    filter === "redeemed" ? eq(couponsTable.isRedeemed, true)
    : filter === "unused"   ? eq(couponsTable.isRedeemed, false)
    : undefined;

  const [items, [{ value: total }], redemptionCounts] = await Promise.all([
    filterCond ? baseQuery.where(filterCond) : baseQuery,
    db.select({ value: count() }).from(couponsTable),
    db
      .select({ userId: couponsTable.redeemedBy, total: count() })
      .from(couponsTable)
      .where(eq(couponsTable.isRedeemed, true))
      .groupBy(couponsTable.redeemedBy),
  ]);

  const userRedemptionCount: Record<string, number> = {};
  for (const r of redemptionCounts) {
    if (r.userId) userRedemptionCount[r.userId] = Number(r.total);
  }

  const enriched = items.map(item => ({
    ...item,
    userRedemptionCount: item.redeemedBy ? (userRedemptionCount[item.redeemedBy] ?? 1) : 0,
  }));

  res.json({ items: enriched, total, page, limit });
});

router.delete("/admin/coupons/:id", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [coupon] = await db.select().from(couponsTable).where(eq(couponsTable.id, id));
  if (!coupon) { res.status(404).json({ error: "Coupon not found" }); return; }
  if (coupon.isRedeemed) { res.status(409).json({ error: "Cannot delete a redeemed coupon" }); return; }

  await db.delete(couponsTable).where(eq(couponsTable.id, id));

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "delete_coupon",
    targetType: "coupon",
    targetId: coupon.code,
    details: { amountUsd: coupon.amountUsd },
  });

  res.json({ success: true });
});

router.patch("/admin/coupons/:id", async (req: Request, res: Response) => {
  const adminUser = await requireAdmin(req, res);
  if (!adminUser) return;

  const id = parseInt(req.params.id);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid id" }); return; }

  const [coupon] = await db.select().from(couponsTable).where(eq(couponsTable.id, id));
  if (!coupon) { res.status(404).json({ error: "Coupon not found" }); return; }

  const updates: Partial<typeof couponsTable.$inferInsert> = {};

  if (req.body.maxUses !== undefined) {
    if (req.body.maxUses === null) {
      updates.maxUses = null;
    } else {
      const v = parseInt(String(req.body.maxUses));
      if (isNaN(v) || v < 1 || v > 100000) { res.status(400).json({ error: "maxUses must be 1–100000" }); return; }
      updates.maxUses = v;
    }
  }

  if (req.body.expiresAt !== undefined) {
    if (req.body.expiresAt === null) {
      updates.expiresAt = null;
    } else {
      const d = new Date(req.body.expiresAt);
      if (isNaN(d.getTime())) { res.status(400).json({ error: "Invalid expiresAt date" }); return; }
      updates.expiresAt = d;
    }
  }

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "Nothing to update" });
    return;
  }

  const [updated] = await db.update(couponsTable).set(updates).where(eq(couponsTable.id, id)).returning();

  await db.insert(adminLogsTable).values({
    adminId: adminUser.id,
    action: "edit_coupon",
    targetType: "coupon",
    targetId: coupon.code,
    details: updates,
  });

  res.json({ success: true, coupon: updated });
});

export default router;
