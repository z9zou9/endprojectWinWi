import { pgTable, serial, varchar, text, numeric, integer, boolean, timestamp, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./auth";

export const userProfilesTable = pgTable("user_profiles", {
  userId: varchar("user_id").primaryKey().references(() => usersTable.id, { onDelete: "cascade" }),
  balance: numeric("balance", { precision: 14, scale: 4 }).notNull().default("0"),
  pendingBalance: numeric("pending_balance", { precision: 14, scale: 4 }).notNull().default("0"),
  totalEarned: numeric("total_earned", { precision: 14, scale: 4 }).notNull().default("0"),
  totalWithdrawn: numeric("total_withdrawn", { precision: 14, scale: 4 }).notNull().default("0"),
  status: varchar("status", { length: 20 }).notNull().default("active"),
  riskScore: integer("risk_score").notNull().default(0),
  trustScore: integer("trust_score").notNull().default(50),
  fraudFlag: boolean("fraud_flag").notNull().default(false),
  lastAnalysisAt: timestamp("last_analysis_at", { withTimezone: true }),
  isAdmin: boolean("is_admin").notNull().default(false),
  lastIp: varchar("last_ip", { length: 45 }),
  scamalyticsScore: integer("scamalytics_score"),
  scamalyticsRisk: varchar("scamalytics_risk", { length: 20 }),
  scamalyticsFlags: jsonb("scamalytics_flags"),
  scamalyticsCheckedAt: timestamp("scamalytics_checked_at", { withTimezone: true }),
  deviceFingerprint: varchar("device_fingerprint", { length: 255 }),
  clanId: integer("clan_id").references(() => clansTable.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type UserProfile = typeof userProfilesTable.$inferSelect;
export type InsertUserProfile = typeof userProfilesTable.$inferInsert;

export const offersTable = pgTable("offers", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description").notNull(),
  category: varchar("category", { length: 50 }).notNull(),
  payout: numeric("payout", { precision: 14, scale: 4 }).notNull(),
  imageUrl: varchar("image_url", { length: 512 }),
  offerUrl: text("offer_url").notNull(),
  difficulty: varchar("difficulty", { length: 20 }).default("medium"),
  estimatedTime: varchar("estimated_time", { length: 100 }),
  isActive: boolean("is_active").notNull().default(true),
  totalClicks: integer("total_clicks").notNull().default(0),
  totalConversions: integer("total_conversions").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const insertOfferSchema = createInsertSchema(offersTable).omit({ id: true, totalClicks: true, totalConversions: true, createdAt: true, updatedAt: true });
export type InsertOffer = z.infer<typeof insertOfferSchema>;
export type Offer = typeof offersTable.$inferSelect;

export const offerClicksTable = pgTable("offer_clicks", {
  id: serial("id").primaryKey(),
  clickId: varchar("click_id", { length: 64 }).notNull().unique(),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => usersTable.id),
  offerId: integer("offer_id").notNull().references(() => offersTable.id),
  ipAddress: varchar("ip_address", { length: 45 }),
  userAgent: text("user_agent"),
  deviceFingerprint: varchar("device_fingerprint", { length: 255 }),
  status: varchar("status", { length: 20 }).notNull().default("clicked"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  index("idx_clicks_click_id").on(table.clickId),
  index("idx_clicks_user_id").on(table.userId),
  index("idx_clicks_offer_id").on(table.offerId),
]);

export type OfferClick = typeof offerClicksTable.$inferSelect;

export const conversionsTable = pgTable("conversions", {
  id: serial("id").primaryKey(),
  clickId: varchar("click_id", { length: 128 }).notNull().unique(),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => usersTable.id),
  offerId: integer("offer_id").references(() => offersTable.id),
  amount: numeric("amount", { precision: 14, scale: 4 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("pending"),
  postbackData: jsonb("postback_data"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  index("idx_conversions_user_id").on(table.userId),
  index("idx_conversions_user_created").on(table.userId, table.createdAt),
  index("idx_conversions_status").on(table.status),
]);

export type Conversion = typeof conversionsTable.$inferSelect;

export const withdrawalsTable = pgTable("withdrawals", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => usersTable.id),
  amount: numeric("amount", { precision: 14, scale: 4 }).notNull(),
  method: varchar("method", { length: 50 }).notNull(),
  address: varchar("address", { length: 512 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("pending"),
  adminNote: text("admin_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  index("idx_withdrawals_user_id").on(table.userId),
  index("idx_withdrawals_status").on(table.status),
]);

export const insertWithdrawalSchema = createInsertSchema(withdrawalsTable).omit({ id: true, status: true, adminNote: true, createdAt: true, updatedAt: true });
export type InsertWithdrawal = z.infer<typeof insertWithdrawalSchema>;
export type Withdrawal = typeof withdrawalsTable.$inferSelect;

export const notificationsTable = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => usersTable.id),
  title: varchar("title", { length: 255 }).notNull(),
  message: text("message").notNull(),
  type: varchar("type", { length: 20 }).notNull().default("info"),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("idx_notifications_user_id").on(table.userId),
  index("idx_notifications_is_read").on(table.isRead),
]);

export type Notification = typeof notificationsTable.$inferSelect;

export const webPushSubscriptionsTable = pgTable("web_push_subscriptions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("idx_push_subs_user_id").on(table.userId),
]);

export type WebPushSubscription = typeof webPushSubscriptionsTable.$inferSelect;

export const fraudEventsTable = pgTable("fraud_events", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => usersTable.id),
  type: varchar("type", { length: 50 }).notNull(),
  severity: varchar("severity", { length: 20 }).notNull().default("low"),
  details: text("details").notNull(),
  resolved: boolean("resolved").notNull().default(false),
  ipAddress: varchar("ip_address", { length: 45 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("idx_fraud_user_id").on(table.userId),
  index("idx_fraud_resolved").on(table.resolved),
]);

export type FraudEvent = typeof fraudEventsTable.$inferSelect;

export const adminLogsTable = pgTable("admin_logs", {
  id: serial("id").primaryKey(),
  adminId: varchar("admin_id", { length: 255 }).notNull().references(() => usersTable.id),
  action: varchar("action", { length: 100 }).notNull(),
  targetId: varchar("target_id", { length: 255 }),
  targetType: varchar("target_type", { length: 50 }),
  details: jsonb("details"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("idx_admin_logs_admin_id").on(table.adminId),
  index("idx_admin_logs_created_at").on(table.createdAt),
]);

export type AdminLog = typeof adminLogsTable.$inferSelect;

export const platformSettingsTable = pgTable("platform_settings", {
  key: varchar("key", { length: 100 }).primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type PlatformSetting = typeof platformSettingsTable.$inferSelect;

export const offerwallSessionsTable = pgTable("offerwall_sessions", {
  id: serial("id").primaryKey(),
  sessionId: varchar("session_id", { length: 64 }).notNull().unique(),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  network: varchar("network", { length: 100 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("opened"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("idx_ow_sessions_user_id").on(table.userId),
  index("idx_ow_sessions_network").on(table.network),
  index("idx_ow_sessions_created").on(table.createdAt),
  index("idx_ow_sessions_status").on(table.status),
]);

export type OfferwallSession = typeof offerwallSessionsTable.$inferSelect;

export const contactMessagesTable = pgTable("contact_messages", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull(),
  message: text("message").notNull(),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ContactMessage = typeof contactMessagesTable.$inferSelect;

// ── AI Feedback ───────────────────────────────────────────────────────────────
export const aiFeedbackTable = pgTable("ai_feedback", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id", { length: 255 }).references(() => usersTable.id, { onDelete: "cascade" }),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  model: varchar("model", { length: 30 }).notNull().default("gemini"),
  feedback: varchar("feedback", { length: 10 }).notNull(),
  country: varchar("country", { length: 100 }),
  device: varchar("device", { length: 50 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type AiFeedback = typeof aiFeedbackTable.$inferSelect;

// ── AI Query Patterns (learning) ──────────────────────────────────────────────
export const aiPatternsTable = pgTable("ai_patterns", {
  id: serial("id").primaryKey(),
  queryType: varchar("query_type", { length: 60 }).notNull(),
  country: varchar("country", { length: 100 }).notNull().default(""),
  device: varchar("device", { length: 50 }).notNull().default(""),
  count: integer("count").notNull().default(1),
  upvotes: integer("upvotes").notNull().default(0),
  downvotes: integer("downvotes").notNull().default(0),
  lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
});

export type AiPattern = typeof aiPatternsTable.$inferSelect;

// ── AI Per-User Insights (personalized learning) ─────────────────────────────
export const aiUserInsightsTable = pgTable("ai_user_insights", {
  userId: varchar("user_id", { length: 255 }).primaryKey().references(() => usersTable.id, { onDelete: "cascade" }),
  topNetworks: jsonb("top_networks").notNull().default([]),
  preferredOfferType: varchar("preferred_offer_type", { length: 60 }),
  avgEarningPerOffer: numeric("avg_earning_per_offer", { precision: 14, scale: 4 }).default("0"),
  totalCompletedOffers: integer("total_completed_offers").notNull().default(0),
  successRate: numeric("success_rate", { precision: 5, scale: 2 }).default("0"),
  preferredWithdrawalMethod: varchar("preferred_withdrawal_method", { length: 50 }),
  totalWithdrawals: integer("total_withdrawals").notNull().default(0),
  bestEarningDay: varchar("best_earning_day", { length: 20 }),
  lastComputedAt: timestamp("last_computed_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export type AiUserInsight = typeof aiUserInsightsTable.$inferSelect;

// ── Offer Intelligence (collective learning from all users) ───────────────────
export const offerIntelligenceTable = pgTable("offer_intelligence", {
  id: serial("id").primaryKey(),
  network: varchar("network", { length: 100 }).notNull(),
  offerName: varchar("offer_name", { length: 512 }).notNull(),
  externalOfferId: varchar("external_offer_id", { length: 255 }),
  totalCompletions: integer("total_completions").notNull().default(0),
  totalUniqueUsers: integer("total_unique_users").notNull().default(0),
  totalClicks: integer("total_clicks").notNull().default(0),
  completionRate: numeric("completion_rate", { precision: 5, scale: 2 }).notNull().default("0"),
  avgPayout: numeric("avg_payout", { precision: 14, scale: 4 }).notNull().default("0"),
  totalPayout: numeric("total_payout", { precision: 14, scale: 4 }).notNull().default("0"),
  topCountries: jsonb("top_countries").notNull().default([]),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  index("idx_offer_intel_network").on(table.network),
  index("idx_offer_intel_completions").on(table.totalCompletions),
]);

export type OfferIntelligence = typeof offerIntelligenceTable.$inferSelect;

// ── AI Batch Analysis Log ─────────────────────────────────────────────────────
export const aiBatchAnalysisTable = pgTable("ai_batch_analysis", {
  id: serial("id").primaryKey(),
  runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
  usersAnalyzed: integer("users_analyzed").notNull().default(0),
  highRiskFound: integer("high_risk_found").notNull().default(0),
  mediumRiskFound: integer("medium_risk_found").notNull().default(0),
  fraudFlagged: integer("fraud_flagged").notNull().default(0),
  offersDisabled: integer("offers_disabled").notNull().default(0),
  summary: text("summary"),
  durationMs: integer("duration_ms"),
});

export type AiBatchAnalysis = typeof aiBatchAnalysisTable.$inferSelect;

// ── Banned Wallets ────────────────────────────────────────────────────────────
export const bannedWalletsTable = pgTable("banned_wallets", {
  id: serial("id").primaryKey(),
  address: varchar("address", { length: 512 }).notNull().unique(),
  reason: text("reason"),
  bannedBy: varchar("banned_by", { length: 128 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type BannedWallet = typeof bannedWalletsTable.$inferSelect;

// ── Coupons ───────────────────────────────────────────────────────────────────
export const couponsTable = pgTable("coupons", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 16 }).notNull().unique(),
  amountUsd: numeric("amount_usd", { precision: 14, scale: 4 }).notNull(),
  couponType: varchar("coupon_type", { length: 20 }).notNull().default("balance"),
  isRedeemed: boolean("is_redeemed").notNull().default(false),
  redeemedBy: varchar("redeemed_by", { length: 255 }).references(() => usersTable.id),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
  redeemedIp: varchar("redeemed_ip", { length: 64 }),
  createdBy: varchar("created_by", { length: 255 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  maxUses: integer("max_uses"),
  usedCount: integer("used_count").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  prizeTiers: jsonb("prize_tiers"), // for random_balance type: [{amount: number, chance: number}]
}, (table) => [
  index("idx_coupons_code").on(table.code),
  index("idx_coupons_is_redeemed").on(table.isRedeemed),
]);

export type Coupon = typeof couponsTable.$inferSelect;

// ── Coupon Redemptions (tracks per-user redemptions for multi-use coupons) ────
export const couponRedemptionsTable = pgTable("coupon_redemptions", {
  id: serial("id").primaryKey(),
  couponId: integer("coupon_id").notNull().references(() => couponsTable.id, { onDelete: "cascade" }),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => usersTable.id),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }).notNull().defaultNow(),
  redeemedIp: varchar("redeemed_ip", { length: 64 }),
}, (table) => [
  index("idx_coupon_redemptions_coupon_id").on(table.couponId),
  index("idx_coupon_redemptions_user_id").on(table.userId),
]);

// ── Clans ──────────────────────────────────────────────────────────────────────
export const clansTable = pgTable("clans", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  inviteCode: varchar("invite_code", { length: 16 }).notNull().unique(),
  adminUserId: varchar("admin_user_id", { length: 255 }).notNull().references(() => usersTable.id),
  maxMembers: integer("max_members").notNull().default(5),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  index("idx_clans_invite_code").on(table.inviteCode),
  index("idx_clans_admin").on(table.adminUserId),
]);

export type Clan = typeof clansTable.$inferSelect;

export const clanMembersTable = pgTable("clan_members", {
  id: serial("id").primaryKey(),
  clanId: integer("clan_id").notNull().references(() => clansTable.id, { onDelete: "cascade" }),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  walletId: varchar("wallet_id", { length: 512 }).notNull(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("pending"),
  role: varchar("role", { length: 20 }).notNull().default("member"),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => [
  index("idx_clan_members_clan").on(table.clanId),
  index("idx_clan_members_user").on(table.userId),
  uniqueIndex("idx_clan_members_wallet_active").on(table.walletId).where(sql`status IN ('approved', 'pending')`),
  uniqueIndex("idx_clan_members_user_active").on(table.userId).where(sql`status IN ('approved', 'pending')`),
]);

export type ClanMember = typeof clanMembersTable.$inferSelect;

export const clanMessagesTable = pgTable("clan_messages", {
  id: serial("id").primaryKey(),
  clanId: integer("clan_id").notNull().references(() => clansTable.id, { onDelete: "cascade" }),
  userId: varchar("user_id", { length: 255 }).notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("idx_clan_messages_clan").on(table.clanId),
  index("idx_clan_messages_created").on(table.createdAt),
]);
