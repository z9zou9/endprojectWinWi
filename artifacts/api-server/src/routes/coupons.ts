import { Router, type IRouter, type Request, type Response } from "express";
import { db, couponsTable, userProfilesTable, notificationsTable, usersTable, couponRedemptionsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { logger } from "../lib/logger";
import { clientIpFrom } from "../lib/scamalytics";

const router: IRouter = Router();

type PrizeTier = { amount: number; chance: number };

function pickRandomPrize(tiers: PrizeTier[]): number {
  const total = tiers.reduce((s, t) => s + t.chance, 0);
  let rand = Math.random() * total;
  for (const tier of tiers) {
    rand -= tier.chance;
    if (rand <= 0) return tier.amount;
  }
  return tiers[tiers.length - 1].amount;
}

async function sendAdminEmailNotification(couponCode: string, amountUsd: string, userEmail: string | null) {
  try {
    const adminEmail = process.env.ADMIN_EMAIL ?? "admin@winwi.site";
    const smtpHost = process.env.SMTP_HOST;
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;

    if (!smtpHost || !smtpUser || !smtpPass) {
      logger.info({ couponCode, amountUsd, userEmail }, "Coupon redeemed (email skipped — SMTP not configured)");
      return;
    }

    const nodemailer = await import("nodemailer");
    const transporter = nodemailer.default.createTransport({
      host: smtpHost,
      port: parseInt(process.env.SMTP_PORT ?? "587"),
      secure: process.env.SMTP_SECURE === "true",
      auth: { user: smtpUser, pass: smtpPass },
    });

    await transporter.sendMail({
      from: `WinWi Platform <${smtpUser}>`,
      to: adminEmail,
      subject: `Coupon Redeemed: ${couponCode} ($${amountUsd})`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; background: #1a1a2e; color: #e0e0e0; padding: 24px; border-radius: 12px;">
          <h2 style="color: #a78bfa; margin-top: 0;">Coupon Redeemed</h2>
          <table style="width: 100%; border-collapse: collapse;">
            <tr><td style="padding: 8px 0; color: #9ca3af;">Code</td><td style="padding: 8px 0; font-weight: bold; font-family: monospace; letter-spacing: 2px;">${couponCode}</td></tr>
            <tr><td style="padding: 8px 0; color: #9ca3af;">Amount</td><td style="padding: 8px 0; color: #34d399; font-weight: bold;">$${amountUsd}</td></tr>
            <tr><td style="padding: 8px 0; color: #9ca3af;">User</td><td style="padding: 8px 0;">${userEmail ?? "Unknown"}</td></tr>
            <tr><td style="padding: 8px 0; color: #9ca3af;">Time</td><td style="padding: 8px 0;">${new Date().toUTCString()}</td></tr>
          </table>
          <p style="margin-top: 16px; font-size: 12px; color: #6b7280;">WinWi Platform Admin Notification</p>
        </div>
      `,
    });

    logger.info({ couponCode, adminEmail }, "Coupon redemption email sent");
  } catch (err) {
    logger.error({ err, couponCode }, "Failed to send coupon redemption email");
  }
}

router.post("/coupons/redeem", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const userId = req.user.id;
  const rawCode = String(req.body.code ?? "").trim().toUpperCase().replace(/\s/g, "");
  const clientIp = clientIpFrom(req);

  if (!rawCode || rawCode.length < 3 || rawCode.length > 16) {
    res.status(400).json({ error: "Invalid coupon code format" });
    return;
  }

  const [profile] = await db.select().from(userProfilesTable).where(eq(userProfilesTable.userId, userId));
  if (!profile || profile.status === "banned") {
    res.status(403).json({ error: "Account is not eligible for coupon redemption" });
    return;
  }

  const [coupon] = await db.select().from(couponsTable).where(eq(couponsTable.code, rawCode));

  if (!coupon) {
    res.status(404).json({ error: "Coupon code not found" });
    return;
  }

  const LEVEL_10_XP_USD = "0.2000";
  const isLevelBoost = coupon.couponType === "level_boost";
  const isRandomBalance = coupon.couponType === "random_balance";
  const isMultiUse = coupon.maxUses !== null && coupon.maxUses > 1;
  let randomWonAmount: number | null = null; // set inside tx for random_balance

  // ── Multi-use coupon path ──────────────────────────────────────────────────
  if (isMultiUse) {
    if (coupon.expiresAt && new Date() > coupon.expiresAt) {
      res.status(410).json({ error: "This coupon has expired" });
      return;
    }

    if (coupon.usedCount >= coupon.maxUses!) {
      res.status(409).json({ error: "This coupon has reached its maximum number of uses" });
      return;
    }

    let success = false;
    await db.transaction(async (tx) => {
      const [fresh] = await tx
        .select()
        .from(couponsTable)
        .where(eq(couponsTable.code, rawCode))
        .for("update");

      if (!fresh || (fresh.maxUses !== null && fresh.usedCount >= fresh.maxUses)) {
        throw new Error("MAX_USES_REACHED");
      }

      if (fresh.expiresAt && new Date() > fresh.expiresAt) {
        throw new Error("EXPIRED");
      }

      const [alreadyUsed] = await tx
        .select({ id: couponRedemptionsTable.id })
        .from(couponRedemptionsTable)
        .where(eq(couponRedemptionsTable.couponId, fresh.id))
        .where(eq(couponRedemptionsTable.userId, userId));

      if (alreadyUsed) {
        throw new Error("ALREADY_USED_BY_USER");
      }

      const newCount = fresh.usedCount + 1;
      const exhausted = fresh.maxUses !== null && newCount >= fresh.maxUses;
      await tx.update(couponsTable).set({
        usedCount: newCount,
        isRedeemed: exhausted,
        redeemedBy: exhausted ? userId : fresh.redeemedBy,
        redeemedAt: exhausted ? new Date() : fresh.redeemedAt,
        redeemedIp: exhausted ? clientIp : fresh.redeemedIp,
      }).where(eq(couponsTable.id, fresh.id));

      await tx.insert(couponRedemptionsTable).values({
        couponId: fresh.id,
        userId,
        redeemedIp: clientIp,
      });

      if (isLevelBoost) {
        await tx
          .update(userProfilesTable)
          .set({ totalEarned: sql`GREATEST(${userProfilesTable.totalEarned}, ${LEVEL_10_XP_USD}::numeric)` })
          .where(eq(userProfilesTable.userId, userId));
        await tx.insert(notificationsTable).values({
          userId,
          title: "👑 Level 10: Legend Unlocked!",
          message: `You used a Level Boost coupon (${rawCode}) and have been elevated to Level 10: Legend! All rewards are now unlocked.`,
          type: "reward",
        });
      } else if (isRandomBalance) {
        const tiers = fresh.prizeTiers as PrizeTier[] | null;
        if (!tiers || tiers.length === 0) throw new Error("INVALID_PRIZE_TIERS");
        randomWonAmount = pickRandomPrize(tiers);
        await tx
          .update(userProfilesTable)
          .set({
            balance: sql`${userProfilesTable.balance} + ${randomWonAmount}`,
            totalEarned: sql`${userProfilesTable.totalEarned} + ${randomWonAmount}`,
          })
          .where(eq(userProfilesTable.userId, userId));
        await tx.insert(notificationsTable).values({
          userId,
          title: "🎲 Mystery Coupon Revealed!",
          message: `You redeemed mystery coupon ${rawCode} and won $${randomWonAmount.toFixed(2)}! The prize was added to your balance.`,
          type: "reward",
        });
      } else {
        await tx
          .update(userProfilesTable)
          .set({
            balance: sql`${userProfilesTable.balance} + ${fresh.amountUsd}`,
            totalEarned: sql`${userProfilesTable.totalEarned} + ${fresh.amountUsd}`,
          })
          .where(eq(userProfilesTable.userId, userId));
        await tx.insert(notificationsTable).values({
          userId,
          title: "Coupon Redeemed",
          message: `Your coupon ${rawCode} was redeemed for $${parseFloat(fresh.amountUsd).toFixed(2)}.`,
          type: "reward",
        });
      }
      success = true;
    }).catch((err: Error) => {
      if (err.message === "MAX_USES_REACHED") {
        res.status(409).json({ error: "This coupon has reached its maximum number of uses" });
      } else if (err.message === "EXPIRED") {
        res.status(410).json({ error: "This coupon has expired" });
      } else if (err.message === "ALREADY_USED_BY_USER") {
        res.status(409).json({ error: "You have already used this coupon" });
      } else if (err.message === "INVALID_PRIZE_TIERS") {
        res.status(500).json({ error: "Coupon prize configuration is invalid. Contact support." });
      } else {
        logger.error({ err }, "Multi-use coupon redemption transaction failed");
        res.status(500).json({ error: "Redemption failed. Please try again." });
      }
      throw err;
    });

    if (!success || res.headersSent) return;

    const [user] = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, userId));
    if (isLevelBoost) {
      sendAdminEmailNotification(rawCode, "Level 10 Boost (multi-use)", user?.email ?? null);
      logger.info({ couponCode: rawCode, userId }, "Multi-use level boost coupon redeemed");
      res.json({ success: true, amount: "0.00", couponType: "level_boost", message: "👑 You've been boosted to Level 10: Legend! All rewards are now unlocked." });
    } else if (isRandomBalance) {
      const tiers = coupon.prizeTiers as PrizeTier[];
      const wonAmount = randomWonAmount !== null ? randomWonAmount.toFixed(2) : "0.00";
      sendAdminEmailNotification(rawCode, `mystery: $${wonAmount}`, user?.email ?? null);
      logger.info({ couponCode: rawCode, userId, wonAmount }, "Mystery coupon (multi-use) redeemed");
      res.json({
        success: true,
        amount: wonAmount,
        couponType: "random_balance",
        prizeTiers: tiers,
        message: `🎲 You won $${wonAmount}! The prize has been added to your balance!`,
      });
    } else {
      const amount = parseFloat(coupon.amountUsd).toFixed(2);
      sendAdminEmailNotification(rawCode, amount, user?.email ?? null);
      logger.info({ couponCode: rawCode, userId, amount }, "Multi-use coupon redeemed successfully");
      res.json({ success: true, amount, couponType: "balance", message: `$${amount} has been added to your balance!` });
    }
    return;
  }

  // ── Single-use coupon path (original logic) ────────────────────────────────
  if (coupon.isRedeemed) {
    res.status(409).json({ error: "This coupon has already been used" });
    return;
  }

  if (coupon.expiresAt && new Date() > coupon.expiresAt) {
    res.status(410).json({ error: "This coupon has expired" });
    return;
  }

  await db.transaction(async (tx) => {
    const [fresh] = await tx
      .select()
      .from(couponsTable)
      .where(eq(couponsTable.code, rawCode))
      .for("update");

    if (!fresh || fresh.isRedeemed) {
      throw new Error("ALREADY_REDEEMED");
    }

    await tx
      .update(couponsTable)
      .set({ isRedeemed: true, redeemedBy: userId, redeemedAt: new Date(), redeemedIp: clientIp, usedCount: 1 })
      .where(eq(couponsTable.id, fresh.id));

    if (fresh.couponType === "level_boost") {
      await tx
        .update(userProfilesTable)
        .set({ totalEarned: sql`GREATEST(${userProfilesTable.totalEarned}, ${LEVEL_10_XP_USD}::numeric)` })
        .where(eq(userProfilesTable.userId, userId));
      await tx.insert(notificationsTable).values({
        userId,
        title: "👑 Level 10: Legend Unlocked!",
        message: `You used a Level Boost coupon (${rawCode}) and have been elevated to Level 10: Legend! All rewards are now unlocked.`,
        type: "reward",
      });
    } else if (fresh.couponType === "random_balance") {
      const tiers = fresh.prizeTiers as PrizeTier[] | null;
      if (!tiers || tiers.length === 0) throw new Error("INVALID_PRIZE_TIERS");
      randomWonAmount = pickRandomPrize(tiers);
      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${randomWonAmount}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${randomWonAmount}`,
        })
        .where(eq(userProfilesTable.userId, userId));
      await tx.insert(notificationsTable).values({
        userId,
        title: "🎲 Mystery Coupon Revealed!",
        message: `You redeemed mystery coupon ${rawCode} and won $${randomWonAmount.toFixed(2)}! The prize was added to your balance.`,
        type: "reward",
      });
    } else {
      await tx
        .update(userProfilesTable)
        .set({
          balance: sql`${userProfilesTable.balance} + ${fresh.amountUsd}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${fresh.amountUsd}`,
        })
        .where(eq(userProfilesTable.userId, userId));
      await tx.insert(notificationsTable).values({
        userId,
        title: "Coupon Redeemed",
        message: `Your coupon ${rawCode} was redeemed for $${parseFloat(fresh.amountUsd).toFixed(2)}.`,
        type: "reward",
      });
    }
  }).catch((err: Error) => {
    if (err.message === "ALREADY_REDEEMED") {
      res.status(409).json({ error: "This coupon has already been used" });
    } else if (err.message === "INVALID_PRIZE_TIERS") {
      res.status(500).json({ error: "Coupon prize configuration is invalid. Contact support." });
    } else {
      logger.error({ err }, "Coupon redemption transaction failed");
      res.status(500).json({ error: "Redemption failed. Please try again." });
    }
    throw err;
  });

  if (res.headersSent) return;

  const [user] = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, userId));

  if (isLevelBoost) {
    sendAdminEmailNotification(rawCode, "Level 10 Boost", user?.email ?? null);
    logger.info({ couponCode: rawCode, userId }, "Level boost coupon redeemed");
    res.json({ success: true, amount: "0.00", couponType: "level_boost", message: "👑 You've been boosted to Level 10: Legend! All rewards are now unlocked." });
  } else if (isRandomBalance) {
    const tiers = coupon.prizeTiers as PrizeTier[];
    const wonAmount = randomWonAmount !== null ? randomWonAmount.toFixed(2) : "0.00";
    sendAdminEmailNotification(rawCode, `mystery: $${wonAmount}`, user?.email ?? null);
    logger.info({ couponCode: rawCode, userId, wonAmount }, "Mystery coupon (single-use) redeemed");
    res.json({
      success: true,
      amount: wonAmount,
      couponType: "random_balance",
      prizeTiers: tiers,
      message: `🎲 You won $${wonAmount}! The prize has been added to your balance!`,
    });
  } else {
    const amount = parseFloat(coupon.amountUsd).toFixed(2);
    sendAdminEmailNotification(rawCode, amount, user?.email ?? null);
    logger.info({ couponCode: rawCode, userId, amount }, "Coupon redeemed successfully");
    res.json({ success: true, amount, couponType: "balance", message: `$${amount} has been added to your balance!` });
  }
});

export default router;
