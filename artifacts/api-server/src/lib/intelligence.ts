/**
 * WinWi Intelligence Engine
 *
 * 3-layer AI system using Gemini 2.5 Flash:
 *  1. Real-time fraud scoring — triggered on every offer completion
 *  2. Hourly batch analysis — deep pattern detection across ALL users
 *  3. Smart decision engine — auto-act on results (monitor/limit/suspend/ban)
 */

import { ai } from "@workspace/integrations-gemini-ai";
import { db } from "@workspace/db";
import {
  userProfilesTable,
  conversionsTable,
  offerClicksTable,
  withdrawalsTable,
  fraudEventsTable,
  offersTable,
  aiBatchAnalysisTable,
} from "@workspace/db/schema";
import { eq, sql, desc, and, gte, count as countFn } from "drizzle-orm";
import { logger } from "./logger.js";

const GEMINI_MODEL = "gemini-2.5-flash";

// ─── Shared system instruction (injected into every Gemini call) ──────────────
const FRAUD_SYSTEM_INSTRUCTION = `You are an advanced fraud detection system for a reward platform.

Analyze the user data and detect:
- Bot-like behavior
- Automated scripts
- VPN/proxy abuse
- Multi-account patterns
- Abnormal completion speed
- Suspicious earning patterns

Also determine:
- Risk score (0-100)
- Trust score (0-100)
- Fraud type (if any)
- Confidence level (low, medium, high)
- Recommended action (allow, monitor, limit, suspend, ban)

Be strict. False negatives are worse than false positives.

Return JSON only.`;

// ─── Types ────────────────────────────────────────────────────────────────────

type FraudAction = "allow" | "monitor" | "limit" | "suspend" | "ban";
type ConfidenceLevel = "low" | "medium" | "high";
type FraudType =
  | "bot_behavior"
  | "vpn_proxy_abuse"
  | "multi_account"
  | "abnormal_completion_speed"
  | "suspicious_earning_pattern"
  | "click_fraud"
  | "cashout_fraud"
  | "none";

interface GeminiRiskResult {
  riskScore: number;
  trustScore: number;
  fraudType: FraudType;
  confidenceLevel: ConfidenceLevel;
  flags: string[];
  recommendation: FraudAction;
  reason: string;
}

interface BatchResult {
  userId: string;
  riskScore: number;
  trustScore: number;
  fraudFlag: boolean;
  fraudType: FraudType;
  confidenceLevel: ConfidenceLevel;
  flags: string[];
  action: FraudAction;
}

interface UserActivitySummary {
  userId: string;
  totalEarned: number;
  balance: number;
  offersCompleted: number;
  offersClicked: number;
  completionRate: number;
  avgCompletionTimeSec: number | null;
  ipChanges: number;
  uniqueDevices: number;
  withdrawalCount: number;
  totalWithdrawn: number;
  hasWithdrawnWithinDayOfFirstOffer: boolean;
  status: string;
  currentRiskScore: number;
  currentTrustScore: number;
  recentEarningsPerDay: number;
  networksUsed: number;
}

export interface RealTimeContext {
  userId: string;
  action: "offer_completed" | "withdrawal_requested" | "login";
  amount?: number;
  network?: string;
  offerName?: string;
  ip?: string;
  isProxy?: boolean;
  isVpn?: boolean;
  deviceFingerprint?: string;
  ipChanges: number;
  uniqueDevices?: number;
  offersCompleted24h: number;
  earningsToday: number;
  avgCompletionTimeSec?: number;
  currentRiskScore: number;
  accountAgeDays?: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function safeAction(val: unknown, fallback: FraudAction = "allow"): FraudAction {
  const valid: FraudAction[] = ["allow", "monitor", "limit", "suspend", "ban"];
  return valid.includes(val as FraudAction) ? (val as FraudAction) : fallback;
}

function safeConfidence(val: unknown): ConfidenceLevel {
  return ["low", "medium", "high"].includes(val as string) ? (val as ConfidenceLevel) : "low";
}

function safeFraudType(val: unknown): FraudType {
  const valid: FraudType[] = ["bot_behavior", "vpn_proxy_abuse", "multi_account", "abnormal_completion_speed", "suspicious_earning_pattern", "click_fraud", "cashout_fraud", "none"];
  return valid.includes(val as FraudType) ? (val as FraudType) : "none";
}

// ─── 1. Real-Time Fraud Scoring ───────────────────────────────────────────────

export async function realtimeFraudScore(ctx: RealTimeContext): Promise<GeminiRiskResult> {
  const userDataBlock = JSON.stringify({
    action: ctx.action,
    amount: ctx.amount,
    network: ctx.network,
    offerName: ctx.offerName,
    ipChanges_24h: ctx.ipChanges,
    uniqueDevices: ctx.uniqueDevices ?? 1,
    offersCompleted_24h: ctx.offersCompleted24h,
    earningsToday_usd: ctx.earningsToday,
    avgCompletionTime_sec: ctx.avgCompletionTimeSec ?? null,
    isProxy: ctx.isProxy ?? false,
    isVpn: ctx.isVpn ?? false,
    accountAgeDays: ctx.accountAgeDays ?? null,
    currentRiskScore: ctx.currentRiskScore,
  }, null, 2);

  const prompt = `${FRAUD_SYSTEM_INSTRUCTION}

--- Real-Time User Action ---
${userDataBlock}

CPA platform fraud thresholds (be strict):
- offersCompleted_24h > 15 → likely bot or script
- avgCompletionTime_sec < 15 → abnormal speed (human minimum ~30 sec)
- ipChanges_24h > 4 → VPN rotation or shared device abuse
- isProxy/isVpn = true → always flag, raise risk significantly
- earningsToday_usd > $30 → suspicious volume for one day
- action = withdrawal_requested within first 24h of account → cashout fraud pattern
- Multiple offers on same network in rapid succession → bot pattern

Return ONLY valid JSON (no markdown, no explanation outside JSON):
{
  "riskScore": 0-100,
  "trustScore": 0-100,
  "fraudType": "bot_behavior" | "vpn_proxy_abuse" | "multi_account" | "abnormal_completion_speed" | "suspicious_earning_pattern" | "click_fraud" | "cashout_fraud" | "none",
  "confidenceLevel": "low" | "medium" | "high",
  "flags": ["specific issue 1", "specific issue 2"],
  "recommendation": "allow" | "monitor" | "limit" | "suspend" | "ban",
  "reason": "one sentence explanation"
}`;

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: { responseMimeType: "application/json" },
    });

    const text = response.text ?? "{}";
    const parsed = JSON.parse(text) as Partial<GeminiRiskResult>;

    return {
      riskScore: Math.min(100, Math.max(0, Number(parsed.riskScore ?? 0))),
      trustScore: Math.min(100, Math.max(0, Number(parsed.trustScore ?? 50))),
      fraudType: safeFraudType(parsed.fraudType),
      confidenceLevel: safeConfidence(parsed.confidenceLevel),
      flags: Array.isArray(parsed.flags) ? parsed.flags : [],
      recommendation: safeAction(parsed.recommendation),
      reason: parsed.reason ?? "",
    };
  } catch (err) {
    logger.warn({ err }, "Gemini real-time fraud score failed — using rule-based fallback");
    const risk =
      (ctx.isProxy || ctx.isVpn) ? 85 :
      ctx.offersCompleted24h > 20 ? 80 :
      ctx.ipChanges > 5 ? 72 :
      (ctx.avgCompletionTimeSec !== undefined && ctx.avgCompletionTimeSec < 15) ? 75 :
      ctx.currentRiskScore;
    const action: FraudAction = risk >= 80 ? "suspend" : risk >= 60 ? "limit" : risk >= 40 ? "monitor" : "allow";
    return {
      riskScore: risk,
      trustScore: Math.max(0, 100 - risk),
      fraudType: ctx.isProxy || ctx.isVpn ? "vpn_proxy_abuse" : ctx.offersCompleted24h > 20 ? "bot_behavior" : "none",
      confidenceLevel: "low",
      flags: [],
      recommendation: action,
      reason: "Rule-based fallback (Gemini unavailable)",
    };
  }
}

// ─── Collect user summaries for batch ────────────────────────────────────────

async function collectUserSummaries(): Promise<UserActivitySummary[]> {
  const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const profiles = await db.select({
    userId: userProfilesTable.userId,
    balance: userProfilesTable.balance,
    totalEarned: userProfilesTable.totalEarned,
    totalWithdrawn: userProfilesTable.totalWithdrawn,
    status: userProfilesTable.status,
    riskScore: userProfilesTable.riskScore,
    trustScore: userProfilesTable.trustScore,
  }).from(userProfilesTable).where(eq(userProfilesTable.status, "active"));

  const summaries: UserActivitySummary[] = [];

  for (const profile of profiles) {
    const [convStats, clickStats, wdStats, ipStats, deviceStats, firstConvDate] = await Promise.all([
      db.select({
        cnt: countFn(),
        total: sql<string>`SUM(${conversionsTable.amount}::numeric)`,
        networksUsed: sql<string>`COUNT(DISTINCT (${conversionsTable.postbackData}->>'source'))`,
      })
        .from(conversionsTable)
        .where(and(
          eq(conversionsTable.userId, profile.userId),
          sql`${conversionsTable.status} IN ('approved','completed')`,
          gte(conversionsTable.createdAt, since7d),
        )),

      db.select({ cnt: countFn() })
        .from(offerClicksTable)
        .where(and(eq(offerClicksTable.userId, profile.userId), gte(offerClicksTable.createdAt, since7d))),

      db.select({
        cnt: countFn(),
        total: sql<string>`SUM(${withdrawalsTable.amount}::numeric)`,
        firstWdDate: sql<string>`MIN(${withdrawalsTable.createdAt})`,
      })
        .from(withdrawalsTable)
        .where(eq(withdrawalsTable.userId, profile.userId)),

      db.select({ uniqueIps: sql<string>`COUNT(DISTINCT ${offerClicksTable.ipAddress})` })
        .from(offerClicksTable)
        .where(and(eq(offerClicksTable.userId, profile.userId), gte(offerClicksTable.createdAt, since24h))),

      db.select({ uniqueDevices: sql<string>`COUNT(DISTINCT ${offerClicksTable.deviceFingerprint})` })
        .from(offerClicksTable)
        .where(and(eq(offerClicksTable.userId, profile.userId), gte(offerClicksTable.createdAt, since7d))),

      db.select({ firstDate: sql<string>`MIN(${conversionsTable.createdAt})` })
        .from(conversionsTable)
        .where(eq(conversionsTable.userId, profile.userId)),
    ]);

    const completed = Number(convStats[0]?.cnt ?? 0);
    const clicked = Number(clickStats[0]?.cnt ?? 0);
    const earned = parseFloat(convStats[0]?.total ?? "0");
    const ipChanges = Math.max(0, Number(ipStats[0]?.uniqueIps ?? 0) - 1);
    const uniqueDevices = Number(deviceStats[0]?.uniqueDevices ?? 1);

    const firstConvMs = firstConvDate[0]?.firstDate ? new Date(firstConvDate[0].firstDate).getTime() : null;
    const firstWdMs = wdStats[0]?.firstWdDate ? new Date(wdStats[0].firstWdDate).getTime() : null;
    const hasWithdrawnWithinDayOfFirstOffer = !!(firstConvMs && firstWdMs && (firstWdMs - firstConvMs) < 24 * 60 * 60 * 1000);

    summaries.push({
      userId: profile.userId,
      totalEarned: parseFloat(profile.totalEarned),
      balance: parseFloat(profile.balance),
      offersCompleted: completed,
      offersClicked: clicked,
      completionRate: clicked > 0 ? Math.round((completed / clicked) * 100) : 0,
      avgCompletionTimeSec: null,
      ipChanges,
      uniqueDevices,
      withdrawalCount: Number(wdStats[0]?.cnt ?? 0),
      totalWithdrawn: parseFloat(wdStats[0]?.total ?? "0"),
      hasWithdrawnWithinDayOfFirstOffer,
      status: profile.status,
      currentRiskScore: profile.riskScore,
      currentTrustScore: Number(profile.trustScore ?? 50),
      recentEarningsPerDay: earned / 7,
      networksUsed: Number(convStats[0]?.networksUsed ?? 0),
    });
  }

  return summaries;
}

// ─── 2. Batch Analysis ────────────────────────────────────────────────────────

async function analyzeUsersBatch(summaries: UserActivitySummary[]): Promise<{ results: BatchResult[]; aiSucceeded: boolean }> {
  const CHUNK = 15;
  const results: BatchResult[] = [];
  let aiSucceeded = false;

  for (let i = 0; i < summaries.length; i += CHUNK) {
    const chunk = summaries.slice(i, i + CHUNK);

    const userData = chunk.map(u => ({
      userId: u.userId,
      offersCompleted_7d: u.offersCompleted,
      offersClicked_7d: u.offersClicked,
      completionRate: u.completionRate + "%",
      ipChanges_24h: u.ipChanges,
      uniqueDevices_7d: u.uniqueDevices,
      earningsPerDay_usd: parseFloat(u.recentEarningsPerDay.toFixed(2)),
      totalEarned_usd: parseFloat(u.totalEarned.toFixed(2)),
      balance_usd: parseFloat(u.balance.toFixed(2)),
      withdrawals: u.withdrawalCount,
      withdrawnWithin24hOfFirstOffer: u.hasWithdrawnWithinDayOfFirstOffer,
      networksUsed: u.networksUsed,
      currentRiskScore: u.currentRiskScore,
    }));

    const prompt = `${FRAUD_SYSTEM_INSTRUCTION}

--- Batch User Analysis (7-day summary) ---
${JSON.stringify(userData, null, 2)}

CPA platform fraud patterns (be strict, false negatives are worse):
- completionRate > 85% AND offersCompleted_7d > 20 → bot or script
- ipChanges_24h > 5 → VPN rotation / multi-location abuse
- uniqueDevices_7d > 3 → multi-account or device sharing abuse
- earningsPerDay_usd > $25 → suspicious daily volume
- withdrawnWithin24hOfFirstOffer = true → cashout fraud pattern
- balance >> totalEarned - withdrawals is unexplained → data inconsistency, flag
- networksUsed = 1 AND offersCompleted_7d > 50 → single-wall bot
- completionRate < 5% AND offersClicked_7d > 100 → click injection / ad fraud

Return ONLY valid JSON array (no markdown):
[
  {
    "userId": "exact userId from input",
    "riskScore": 0-100,
    "trustScore": 0-100,
    "fraudFlag": true/false,
    "fraudType": "bot_behavior" | "vpn_proxy_abuse" | "multi_account" | "abnormal_completion_speed" | "suspicious_earning_pattern" | "click_fraud" | "cashout_fraud" | "none",
    "confidenceLevel": "low" | "medium" | "high",
    "flags": ["specific issue 1", "specific issue 2"],
    "action": "allow" | "monitor" | "limit" | "suspend" | "ban"
  }
]`;

    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: { responseMimeType: "application/json" },
      });

      const text = response.text ?? "[]";
      const parsed = JSON.parse(text) as Partial<BatchResult>[];

      for (const r of parsed) {
        results.push({
          userId: String(r.userId ?? ""),
          riskScore: Math.min(100, Math.max(0, Number(r.riskScore ?? 0))),
          trustScore: Math.min(100, Math.max(0, Number(r.trustScore ?? 50))),
          fraudFlag: Boolean(r.fraudFlag),
          fraudType: safeFraudType(r.fraudType),
          confidenceLevel: safeConfidence(r.confidenceLevel),
          flags: Array.isArray(r.flags) ? r.flags : [],
          action: safeAction(r.action),
        });
      }

      aiSucceeded = true;
      logger.info({ chunk: Math.floor(i / CHUNK) + 1, users: chunk.length }, "Batch chunk analyzed by Gemini");

      if (i + CHUNK < summaries.length) {
        await new Promise(r => setTimeout(r, 1500));
      }
    } catch (err) {
      logger.warn({ err, chunkStart: i }, "Batch chunk analysis failed — using rule-based fallback");
      for (const u of chunk) {
        const risk = u.currentRiskScore;
        results.push({
          userId: u.userId,
          riskScore: risk,
          trustScore: Math.max(0, 100 - risk),
          fraudFlag: false,
          fraudType: "none",
          confidenceLevel: "low",
          flags: [],
          action: "allow",
        });
      }
    }
  }

  return { results, aiSucceeded };
}

// ─── 3. Smart Decision Engine ─────────────────────────────────────────────────

async function applyDecisions(results: BatchResult[]): Promise<{
  monitored: number; limited: number; suspended: number; banned: number; fraudFlagged: number;
}> {
  let monitored = 0, limited = 0, suspended = 0, banned = 0, fraudFlagged = 0;

  for (const r of results) {
    if (!r.userId) continue;

    const [profileCheck] = await db.select({ isAdmin: userProfilesTable.isAdmin })
      .from(userProfilesTable).where(eq(userProfilesTable.userId, r.userId)).limit(1);
    const isAdmin = profileCheck?.isAdmin === true;

    const updates: Partial<typeof userProfilesTable.$inferInsert> = {
      riskScore: r.riskScore,
      trustScore: r.trustScore,
      fraudFlag: r.fraudFlag,
      lastAnalysisAt: new Date(),
    };

    switch (r.action) {
      case "ban":
        if (!isAdmin) {
          updates.status = "banned";
          banned++;
        } else {
          monitored++;
        }
        break;
      case "suspend":
        if (!isAdmin && r.riskScore >= 70 && r.confidenceLevel !== "low") {
          updates.status = "suspended";
          suspended++;
        } else {
          monitored++;
        }
        break;
      case "limit":
        limited++;
        break;
      case "monitor":
        monitored++;
        break;
      default:
        break;
    }

    await db.update(userProfilesTable)
      .set(updates)
      .where(eq(userProfilesTable.userId, r.userId));

    if (r.fraudFlag && r.flags.length > 0) {
      fraudFlagged++;
      for (const flag of r.flags.slice(0, 4)) {
        await db.insert(fraudEventsTable).values({
          userId: r.userId,
          type: r.fraudType !== "none" ? `ai_${r.fraudType}` : "ai_batch_detection",
          severity: r.riskScore >= 80 ? "high" : r.riskScore >= 50 ? "medium" : "low",
          details: `[${r.confidenceLevel} confidence] ${flag}`,
          resolved: false,
        }).catch(() => { });
      }
    }
  }

  return { monitored, limited, suspended, banned, fraudFlagged };
}

async function disableBadOffers(): Promise<number> {
  const candidates = await db.select({
    id: offersTable.id,
    clicks: offersTable.totalClicks,
    conversions: offersTable.totalConversions,
  })
    .from(offersTable)
    .where(and(eq(offersTable.isActive, true), sql`${offersTable.totalClicks} > 50`));

  let disabled = 0;
  for (const offer of candidates) {
    const rate = offer.clicks > 0 ? offer.conversions / offer.clicks : 1;
    if (rate < 0.01) {
      await db.update(offersTable).set({ isActive: false }).where(eq(offersTable.id, offer.id));
      disabled++;
    }
  }
  return disabled;
}

// ─── Main Batch Runner ────────────────────────────────────────────────────────

export async function runBatchAnalysis(): Promise<void> {
  const startMs = Date.now();
  logger.info("AI batch analysis started");

  try {
    const summaries = await collectUserSummaries();

    if (summaries.length === 0) {
      logger.info("No active users to analyze");
      await db.insert(aiBatchAnalysisTable).values({
        usersAnalyzed: 0, highRiskFound: 0, mediumRiskFound: 0,
        fraudFlagged: 0, offersDisabled: 0,
        summary: "No active users found.",
        durationMs: Date.now() - startMs,
      });
      return;
    }

    const { results, aiSucceeded } = await analyzeUsersBatch(summaries);

    // If Gemini wasn't available and every chunk fell back to rule-based,
    // skip writing to the DB entirely — the fallback results are all "allow"
    // with unchanged scores, so hundreds of DB writes would be wasted and
    // risk exhausting the connection pool / OOM-killing the server.
    if (!aiSucceeded) {
      logger.warn({ users: summaries.length }, "AI batch analysis skipped DB writes — Gemini not configured, all chunks used rule-based fallback");
      return;
    }

    const { monitored, limited, suspended, banned, fraudFlagged } = await applyDecisions(results);
    const offersDisabled = await disableBadOffers();

    const highRisk = results.filter(r => r.riskScore >= 70).length;
    const mediumRisk = results.filter(r => r.riskScore >= 40 && r.riskScore < 70).length;
    const durationMs = Date.now() - startMs;

    const summary = [
      `Analyzed ${summaries.length} users in ${(durationMs / 1000).toFixed(1)}s.`,
      `High risk: ${highRisk} | Medium: ${mediumRisk} | Fraud flagged: ${fraudFlagged}.`,
      `Actions — Monitor: ${monitored} | Limit: ${limited} | Suspend: ${suspended} | Ban: ${banned}.`,
      `Offers disabled (low quality): ${offersDisabled}.`,
    ].join(" ");

    await db.insert(aiBatchAnalysisTable).values({
      usersAnalyzed: summaries.length,
      highRiskFound: highRisk,
      mediumRiskFound: mediumRisk,
      fraudFlagged,
      offersDisabled,
      summary,
      durationMs,
    });

    logger.info({ summaries: summaries.length, highRisk, mediumRisk, fraudFlagged, suspended, banned, offersDisabled, durationMs }, "AI batch analysis complete");
  } catch (err) {
    logger.error({ err }, "AI batch analysis failed");
  }
}

// ─── Scheduler (hourly) ───────────────────────────────────────────────────────

let batchLastRun = 0;
const BATCH_INTERVAL_MS = 60 * 60 * 1000;

export function startBatchScheduler(): void {
  const run = async () => {
    const now = Date.now();
    if (now - batchLastRun >= BATCH_INTERVAL_MS) {
      batchLastRun = now;
      await runBatchAnalysis();
    }
  };

  setTimeout(() => run().catch(() => { }), 30_000);
  setInterval(() => run().catch(() => { }), BATCH_INTERVAL_MS);

  logger.info("AI batch scheduler started (hourly)");
}
