import bcrypt from "bcryptjs";
import crypto from "crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { db, usersTable, userProfilesTable, clansTable, clanMembersTable, clanMessagesTable, conversionsTable } from "@workspace/db";
import { eq, and, desc, sql, count, sum, inArray } from "drizzle-orm";
import type { AuthUser } from "@workspace/api-zod";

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

function generateInviteCode(): string {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

router.post("/clans", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;
  const { name, walletId, password } = req.body as { name?: string; walletId?: string; password?: string };

  if (!name || name.trim().length < 2 || name.trim().length > 50) {
    res.status(400).json({ error: "Clan name must be 2-50 characters" }); return;
  }
  if (!walletId || walletId.trim().length < 2) {
    res.status(400).json({ error: "Wallet ID is required" }); return;
  }
  if (!password || password.length < 4) {
    res.status(400).json({ error: "Password must be at least 4 characters" }); return;
  }

  const passwordHash = await bcrypt.hash(password, 10);

  try {
    const clan = await db.transaction(async (tx) => {
      const existing = await tx.select().from(clanMembersTable)
        .where(and(eq(clanMembersTable.userId, userId),
          sql`${clanMembersTable.status} IN ('approved', 'pending')`));
      if (existing.length > 0) throw new Error("You are already in a clan or have a pending request. Leave first.");

      const adminClans = await tx.select().from(clansTable).where(eq(clansTable.adminUserId, userId));
      if (adminClans.length > 0) throw new Error("You already own a clan.");

      const inviteCode = generateInviteCode();
      const [newClan] = await tx.insert(clansTable).values({
        name: name.trim(),
        inviteCode,
        adminUserId: userId,
      }).returning();

      await tx.insert(clanMembersTable).values({
        clanId: newClan.id,
        userId,
        walletId: walletId.trim(),
        passwordHash,
        status: "approved",
        role: "admin",
      });

      await tx.update(userProfilesTable).set({ clanId: newClan.id }).where(eq(userProfilesTable.userId, userId));

      return newClan;
    });
    res.json(clan);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Failed to create clan";
    if (msg.includes("idx_clan_members_user_active")) {
      res.status(400).json({ error: "You are already in a clan" });
    } else if (msg.includes("idx_clan_members_wallet_active")) {
      res.status(400).json({ error: "This wallet ID is already registered in a clan" });
    } else {
      res.status(400).json({ error: msg });
    }
  }
});

router.get("/clans/my", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;

  const membership = await db.select().from(clanMembersTable)
    .where(and(eq(clanMembersTable.userId, userId), eq(clanMembersTable.status, "approved")));

  if (membership.length === 0) {
    const pending = await db.select().from(clanMembersTable)
      .where(and(eq(clanMembersTable.userId, userId), eq(clanMembersTable.status, "pending")));
    if (pending.length > 0) {
      const [clan] = await db.select().from(clansTable).where(eq(clansTable.id, pending[0].clanId));
      res.json({ status: "pending", clan: { id: clan.id, name: clan.name } });
      return;
    }
    res.json({ status: "none" });
    return;
  }

  const mem = membership[0];
  const [clan] = await db.select().from(clansTable).where(eq(clansTable.id, mem.clanId));

  const members = await db.select({
    id: clanMembersTable.id,
    userId: clanMembersTable.userId,
    walletId: clanMembersTable.walletId,
    status: clanMembersTable.status,
    role: clanMembersTable.role,
    joinedAt: clanMembersTable.joinedAt,
    firstName: usersTable.firstName,
    lastName: usersTable.lastName,
    email: usersTable.email,
  }).from(clanMembersTable)
    .innerJoin(usersTable, eq(clanMembersTable.userId, usersTable.id))
    .where(eq(clanMembersTable.clanId, clan.id));

  const approvedMembers = members.filter(m => m.status === "approved");
  const pendingMembers = members.filter(m => m.status === "pending");

  const memberUserIds = approvedMembers.map(m => m.userId);
  let totalEarnings = 0;
  const memberEarnings: Record<string, number> = {};

  if (memberUserIds.length > 0) {
    const earnings = await db.select({
      userId: conversionsTable.userId,
      total: sum(conversionsTable.amount),
    }).from(conversionsTable)
      .where(and(
        inArray(conversionsTable.userId, memberUserIds),
        eq(conversionsTable.status, "completed"),
      ))
      .groupBy(conversionsTable.userId);

    for (const e of earnings) {
      const amt = parseFloat(String(e.total ?? "0"));
      memberEarnings[e.userId] = amt;
      totalEarnings += amt;
    }
  }

  const page = parseInt(String(req.query.page ?? "1")) || 1;
  const pageSize = parseInt(String(req.query.pageSize ?? "50")) || 50;
  const offset = (page - 1) * Math.min(pageSize, 200);

  const recentConversions = memberUserIds.length > 0 ? await db.select({
    id: conversionsTable.id,
    userId: conversionsTable.userId,
    amount: conversionsTable.amount,
    postbackData: conversionsTable.postbackData,
    createdAt: conversionsTable.createdAt,
    status: conversionsTable.status,
  }).from(conversionsTable)
    .where(and(
      inArray(conversionsTable.userId, memberUserIds),
      eq(conversionsTable.status, "completed"),
    ))
    .orderBy(desc(conversionsTable.createdAt))
    .limit(Math.min(pageSize, 200))
    .offset(offset) : [];

  const [totalCount] = memberUserIds.length > 0 ? await db.select({
    c: count(),
  }).from(conversionsTable)
    .where(and(
      inArray(conversionsTable.userId, memberUserIds),
      eq(conversionsTable.status, "completed"),
    )) : [{ c: 0 }];

  res.json({
    status: "member",
    clan: {
      ...clan,
      isAdmin: clan.adminUserId === userId,
    },
    members: approvedMembers.map(m => ({
      ...m,
      earnings: memberEarnings[m.userId] ?? 0,
    })),
    pendingMembers: clan.adminUserId === userId ? pendingMembers : [],
    totalEarnings,
    conversions: {
      data: recentConversions.map(c => {
        const pd = c.postbackData as Record<string, unknown> | null;
        const offerName = (typeof pd?.offer_name === "string" ? pd.offer_name : null)
          ?? (typeof pd?.source === "string" ? pd.source : null)
          ?? "Offer";
        return {
          id: c.id,
          userId: c.userId,
          amount: parseFloat(String(c.amount ?? "0")),
          offerName,
          createdAt: c.createdAt,
        };
      }),
      page,
      pageSize: Math.min(pageSize, 200),
      total: totalCount?.c ?? 0,
    },
    recentConversions: recentConversions.slice(0, 20).map(c => {
      const pd = c.postbackData as Record<string, unknown> | null;
      const offerName = (typeof pd?.offer_name === "string" ? pd.offer_name : null)
        ?? (typeof pd?.source === "string" ? pd.source : null)
        ?? "Offer";
      return {
        id: c.id,
        userId: c.userId,
        amount: parseFloat(String(c.amount ?? "0")),
        offerName,
        createdAt: c.createdAt,
      };
    }),
  });
});

router.post("/clans/join", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;
  const { inviteCode, walletId, password } = req.body as { inviteCode?: string; walletId?: string; password?: string };

  if (!inviteCode || !walletId || !password) {
    res.status(400).json({ error: "Invite code, wallet ID, and password are required" }); return;
  }
  if (password.length < 4) {
    res.status(400).json({ error: "Password must be at least 4 characters" }); return;
  }

  const [clan] = await db.select().from(clansTable)
    .where(and(eq(clansTable.inviteCode, inviteCode.toUpperCase()), eq(clansTable.isActive, true)));
  if (!clan) {
    res.status(404).json({ error: "Invalid invite code" }); return;
  }

  const passwordHash = await bcrypt.hash(password, 10);

  try {
    await db.transaction(async (tx) => {
      const existing = await tx.select().from(clanMembersTable)
        .where(and(eq(clanMembersTable.userId, userId),
          sql`${clanMembersTable.status} IN ('approved', 'pending')`));
      if (existing.length > 0) throw new Error("You are already in a clan or have a pending request");

      const memberCount = await tx.select({ c: count() }).from(clanMembersTable)
        .where(and(eq(clanMembersTable.clanId, clan.id),
          sql`${clanMembersTable.status} IN ('approved', 'pending')`));
      if ((memberCount[0]?.c ?? 0) >= clan.maxMembers) throw new Error("This clan is full (max 5 members)");

      await tx.insert(clanMembersTable).values({
        clanId: clan.id,
        userId,
        walletId: walletId.trim(),
        passwordHash,
        status: "pending",
        role: "member",
      });
    });
    res.json({ success: true, clanName: clan.name });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Failed to join clan";
    if (msg.includes("idx_clan_members_user_active")) {
      res.status(400).json({ error: "You are already in a clan" });
    } else if (msg.includes("idx_clan_members_wallet_active")) {
      res.status(400).json({ error: "This wallet ID is already registered in a clan" });
    } else {
      res.status(400).json({ error: msg });
    }
  }
});

router.post("/clans/members/:memberId/approve", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;
  const memberId = parseInt(req.params.memberId);

  const [member] = await db.select().from(clanMembersTable).where(eq(clanMembersTable.id, memberId));
  if (!member) { res.status(404).json({ error: "Member not found" }); return; }

  const [clan] = await db.select().from(clansTable).where(eq(clansTable.id, member.clanId));
  if (clan.adminUserId !== userId) {
    res.status(403).json({ error: "Only the clan admin can approve members" }); return;
  }

  try {
    await db.transaction(async (tx) => {
      const memberCount = await tx.select({ c: count() }).from(clanMembersTable)
        .where(and(eq(clanMembersTable.clanId, clan.id), eq(clanMembersTable.status, "approved")));
      if ((memberCount[0]?.c ?? 0) >= clan.maxMembers) throw new Error("Clan is full");

      await tx.update(clanMembersTable)
        .set({ status: "approved" })
        .where(eq(clanMembersTable.id, memberId));

      await tx.update(userProfilesTable).set({ clanId: clan.id }).where(eq(userProfilesTable.userId, member.userId));
    });
    res.json({ success: true });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : "Failed to approve member" });
  }
});

router.post("/clans/members/:memberId/reject", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;
  const memberId = parseInt(req.params.memberId);

  const [member] = await db.select().from(clanMembersTable).where(eq(clanMembersTable.id, memberId));
  if (!member) { res.status(404).json({ error: "Member not found" }); return; }

  const [clan] = await db.select().from(clansTable).where(eq(clansTable.id, member.clanId));
  if (clan.adminUserId !== userId) {
    res.status(403).json({ error: "Only the clan admin can reject members" }); return;
  }

  if (member.status === "approved") {
    await db.update(userProfilesTable).set({ clanId: null }).where(eq(userProfilesTable.userId, member.userId));
  }
  await db.delete(clanMembersTable).where(eq(clanMembersTable.id, memberId));
  res.json({ success: true });
});

router.post("/clans/members/:memberId/kick", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;
  const memberId = parseInt(req.params.memberId);

  const [member] = await db.select().from(clanMembersTable).where(eq(clanMembersTable.id, memberId));
  if (!member) { res.status(404).json({ error: "Member not found" }); return; }

  const [clan] = await db.select().from(clansTable).where(eq(clansTable.id, member.clanId));
  if (clan.adminUserId !== userId) {
    res.status(403).json({ error: "Only the clan admin can kick members" }); return;
  }
  if (member.userId === userId) {
    res.status(400).json({ error: "Cannot kick yourself" }); return;
  }

  await db.delete(clanMembersTable).where(eq(clanMembersTable.id, memberId));
  await db.update(userProfilesTable).set({ clanId: null }).where(eq(userProfilesTable.userId, member.userId));
  res.json({ success: true });
});

router.post("/clans/leave", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;

  const [membership] = await db.select().from(clanMembersTable)
    .where(and(eq(clanMembersTable.userId, userId),
      sql`${clanMembersTable.status} IN ('approved', 'pending')`));
  if (!membership) { res.status(400).json({ error: "You are not in a clan" }); return; }

  const [clan] = await db.select().from(clansTable).where(eq(clansTable.id, membership.clanId));
  if (clan.adminUserId === userId) {
    const allMembers = await db.select().from(clanMembersTable)
      .where(eq(clanMembersTable.clanId, clan.id));
    const approvedMembers = allMembers.filter(m => m.status === "approved");
    if (approvedMembers.length > 1) {
      res.status(400).json({ error: "Transfer admin or kick all members before leaving" }); return;
    }
    const allMemberUserIds = allMembers.map(m => m.userId);
    await db.delete(clanMembersTable).where(eq(clanMembersTable.clanId, clan.id));
    await db.delete(clanMessagesTable).where(eq(clanMessagesTable.clanId, clan.id));
    await db.delete(clansTable).where(eq(clansTable.id, clan.id));
    if (allMemberUserIds.length > 0) {
      await db.update(userProfilesTable).set({ clanId: null }).where(inArray(userProfilesTable.userId, allMemberUserIds));
    }
    res.json({ success: true, disbanded: true });
    return;
  }

  await db.delete(clanMembersTable).where(eq(clanMembersTable.id, membership.id));
  await db.update(userProfilesTable).set({ clanId: null }).where(eq(userProfilesTable.userId, userId));
  res.json({ success: true, disbanded: false });
});

router.post("/clans/verify-identity", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;
  const { password, walletId } = req.body as { password?: string; walletId?: string };

  if (!password || !walletId) {
    res.status(400).json({ error: "Wallet ID and password are required" }); return;
  }

  const [membership] = await db.select().from(clanMembersTable)
    .where(and(eq(clanMembersTable.userId, userId), eq(clanMembersTable.status, "approved")));
  if (!membership) {
    res.status(404).json({ error: "You are not in any clan" }); return;
  }

  if (membership.walletId !== walletId.trim()) {
    res.status(403).json({ error: "Wallet ID does not match" }); return;
  }

  const valid = await bcrypt.compare(password, membership.passwordHash);
  if (!valid) {
    res.status(403).json({ error: "Incorrect password" }); return;
  }

  res.json({ success: true, verified: true });
});

router.get("/clans/status", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;

  const [approved] = await db.select({ clanId: clanMembersTable.clanId, walletId: clanMembersTable.walletId })
    .from(clanMembersTable)
    .where(and(eq(clanMembersTable.userId, userId), eq(clanMembersTable.status, "approved")));
  if (approved) {
    const [clan] = await db.select({ name: clansTable.name }).from(clansTable).where(eq(clansTable.id, approved.clanId));
    res.json({ status: "member", clanName: clan?.name, walletHint: approved.walletId.length > 6 ? approved.walletId.slice(0, 3) + "***" + approved.walletId.slice(-3) : "***" });
    return;
  }

  const [pending] = await db.select({ clanId: clanMembersTable.clanId })
    .from(clanMembersTable)
    .where(and(eq(clanMembersTable.userId, userId), eq(clanMembersTable.status, "pending")));
  if (pending) {
    const [clan] = await db.select({ name: clansTable.name }).from(clansTable).where(eq(clansTable.id, pending.clanId));
    res.json({ status: "pending", clanName: clan?.name });
    return;
  }

  res.json({ status: "none" });
});

router.post("/clans/regenerate-code", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;

  const [clan] = await db.select().from(clansTable).where(eq(clansTable.adminUserId, userId));
  if (!clan) { res.status(403).json({ error: "You are not a clan admin" }); return; }

  const newCode = generateInviteCode();
  await db.update(clansTable).set({ inviteCode: newCode }).where(eq(clansTable.id, clan.id));
  res.json({ inviteCode: newCode });
});

router.post("/clans/transfer-admin", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;
  const { memberId } = req.body as { memberId?: number };

  if (!memberId) { res.status(400).json({ error: "Member ID required" }); return; }

  const [clan] = await db.select().from(clansTable).where(eq(clansTable.adminUserId, userId));
  if (!clan) { res.status(403).json({ error: "You are not a clan admin" }); return; }

  const [targetMember] = await db.select().from(clanMembersTable)
    .where(and(eq(clanMembersTable.id, memberId), eq(clanMembersTable.clanId, clan.id), eq(clanMembersTable.status, "approved")));
  if (!targetMember) { res.status(404).json({ error: "Member not found in your clan" }); return; }
  if (targetMember.userId === userId) { res.status(400).json({ error: "You are already the admin" }); return; }

  await db.transaction(async (tx) => {
    await tx.update(clansTable).set({ adminUserId: targetMember.userId }).where(eq(clansTable.id, clan.id));
    await tx.update(clanMembersTable).set({ role: "member" })
      .where(and(eq(clanMembersTable.clanId, clan.id), eq(clanMembersTable.userId, userId)));
    await tx.update(clanMembersTable).set({ role: "admin" })
      .where(eq(clanMembersTable.id, memberId));
  });

  res.json({ success: true, newAdminId: targetMember.userId });
});

router.post("/clans/edit", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;
  const { name } = req.body as { name?: string };

  if (!name || name.trim().length < 2 || name.trim().length > 50) {
    res.status(400).json({ error: "Clan name must be 2-50 characters" }); return;
  }

  const [clan] = await db.select().from(clansTable).where(eq(clansTable.adminUserId, userId));
  if (!clan) { res.status(403).json({ error: "You are not a clan admin" }); return; }

  await db.update(clansTable).set({ name: name.trim() }).where(eq(clansTable.id, clan.id));
  res.json({ success: true, name: name.trim() });
});

router.post("/clans/toggle-active", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;

  const [clan] = await db.select().from(clansTable).where(eq(clansTable.adminUserId, userId));
  if (!clan) { res.status(403).json({ error: "You are not a clan admin" }); return; }

  const newStatus = !clan.isActive;
  await db.update(clansTable).set({ isActive: newStatus }).where(eq(clansTable.id, clan.id));
  res.json({ success: true, isActive: newStatus });
});

router.post("/clans/clear-chat", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;

  const [clan] = await db.select().from(clansTable).where(eq(clansTable.adminUserId, userId));
  if (!clan) { res.status(403).json({ error: "You are not a clan admin" }); return; }

  await db.delete(clanMessagesTable).where(eq(clanMessagesTable.clanId, clan.id));
  res.json({ success: true });
});

router.get("/clans/messages", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;

  const [membership] = await db.select().from(clanMembersTable)
    .where(and(eq(clanMembersTable.userId, userId), eq(clanMembersTable.status, "approved")));
  if (!membership) { res.status(403).json({ error: "Not in a clan" }); return; }

  const messages = await db.select({
    id: clanMessagesTable.id,
    userId: clanMessagesTable.userId,
    message: clanMessagesTable.message,
    createdAt: clanMessagesTable.createdAt,
    firstName: usersTable.firstName,
    lastName: usersTable.lastName,
  }).from(clanMessagesTable)
    .innerJoin(usersTable, eq(clanMessagesTable.userId, usersTable.id))
    .where(eq(clanMessagesTable.clanId, membership.clanId))
    .orderBy(desc(clanMessagesTable.createdAt))
    .limit(50);

  res.json(messages.reverse());
});

router.post("/clans/messages", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Unauthorized" }); return; }
  const userId = req.user.id;
  const { message } = req.body as { message?: string };

  if (!message || message.trim().length === 0 || message.trim().length > 500) {
    res.status(400).json({ error: "Message must be 1-500 characters" }); return;
  }

  const [membership] = await db.select().from(clanMembersTable)
    .where(and(eq(clanMembersTable.userId, userId), eq(clanMembersTable.status, "approved")));
  if (!membership) { res.status(403).json({ error: "Not in a clan" }); return; }

  const [msg] = await db.insert(clanMessagesTable).values({
    clanId: membership.clanId,
    userId,
    message: message.trim(),
  }).returning();

  const [user] = await db.select({ firstName: usersTable.firstName, lastName: usersTable.lastName })
    .from(usersTable).where(eq(usersTable.id, userId));

  res.json({ ...msg, firstName: user?.firstName, lastName: user?.lastName });
});

router.get("/clans/leaderboard", async (req: Request, res: Response) => {
  const allClans = await db.select({
    id: clansTable.id,
    name: clansTable.name,
    createdAt: clansTable.createdAt,
  }).from(clansTable)
    .where(eq(clansTable.isActive, true));

  const clanStats: Array<{
    id: number;
    name: string;
    memberCount: number;
    totalEarnings: number;
    createdAt: Date;
  }> = [];

  for (const clan of allClans) {
    const members = await db.select({ userId: clanMembersTable.userId })
      .from(clanMembersTable)
      .where(and(eq(clanMembersTable.clanId, clan.id), eq(clanMembersTable.status, "approved")));

    const memberIds = members.map(m => m.userId);
    let totalEarnings = 0;

    if (memberIds.length > 0) {
      const [result] = await db.select({
        total: sum(conversionsTable.amount),
      }).from(conversionsTable)
        .where(and(
          inArray(conversionsTable.userId, memberIds),
          eq(conversionsTable.status, "completed"),
        ));
      totalEarnings = parseFloat(String(result?.total ?? "0"));
    }

    clanStats.push({
      id: clan.id,
      name: clan.name,
      memberCount: memberIds.length,
      totalEarnings,
      createdAt: clan.createdAt,
    });
  }

  clanStats.sort((a, b) => b.totalEarnings - a.totalEarnings);

  const maxEarnings = clanStats.length > 0 ? clanStats[0].totalEarnings : 1;
  const userClanId = req.isAuthenticated()
    ? (await db.select({ clanId: clanMembersTable.clanId })
        .from(clanMembersTable)
        .where(and(eq(clanMembersTable.userId, req.user.id), eq(clanMembersTable.status, "approved"))))?.[0]?.clanId ?? null
    : null;

  res.json(clanStats.map((c, i) => ({
    rank: i + 1,
    id: c.id,
    name: c.name,
    memberCount: c.memberCount,
    rate: maxEarnings > 0 ? Math.round((c.totalEarnings / maxEarnings) * 100) : 0,
    totalEarnings: c.id === userClanId ? c.totalEarnings : undefined,
    isMyClan: c.id === userClanId,
  })));
});

router.get("/admin/clans", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;

  const allClans = await db.select().from(clansTable).orderBy(desc(clansTable.createdAt));

  const result = [];
  for (const clan of allClans) {
    const members = await db.select({
      id: clanMembersTable.id,
      userId: clanMembersTable.userId,
      walletId: clanMembersTable.walletId,
      status: clanMembersTable.status,
      role: clanMembersTable.role,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
      email: usersTable.email,
    }).from(clanMembersTable)
      .innerJoin(usersTable, eq(clanMembersTable.userId, usersTable.id))
      .where(eq(clanMembersTable.clanId, clan.id));

    const approvedIds = members.filter(m => m.status === "approved").map(m => m.userId);
    let totalEarnings = 0;
    if (approvedIds.length > 0) {
      const [e] = await db.select({ total: sum(conversionsTable.amount) })
        .from(conversionsTable)
        .where(and(
          inArray(conversionsTable.userId, approvedIds),
          eq(conversionsTable.status, "completed"),
        ));
      totalEarnings = parseFloat(String(e?.total ?? "0"));
    }

    result.push({
      ...clan,
      members,
      memberCount: members.filter(m => m.status === "approved").length,
      totalEarnings,
    });
  }

  res.json(result);
});

router.delete("/admin/clans/:clanId", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const clanId = parseInt(req.params.clanId);

  const members = await db.select({ userId: clanMembersTable.userId }).from(clanMembersTable)
    .where(eq(clanMembersTable.clanId, clanId));
  const memberUserIds = members.map(m => m.userId);

  await db.delete(clanMessagesTable).where(eq(clanMessagesTable.clanId, clanId));
  await db.delete(clanMembersTable).where(eq(clanMembersTable.clanId, clanId));
  await db.delete(clansTable).where(eq(clansTable.id, clanId));

  if (memberUserIds.length > 0) {
    await db.update(userProfilesTable).set({ clanId: null }).where(inArray(userProfilesTable.userId, memberUserIds));
  }

  res.json({ success: true });
});

router.delete("/admin/clans/:clanId/members/:memberId", async (req: Request, res: Response) => {
  if (!(await requireAdmin(req, res))) return;
  const clanId = parseInt(req.params.clanId);
  const memberId = parseInt(req.params.memberId);
  const [member] = await db.select().from(clanMembersTable).where(eq(clanMembersTable.id, memberId));
  if (!member) { res.status(404).json({ error: "Member not found" }); return; }
  if (member.clanId !== clanId) { res.status(400).json({ error: "Member does not belong to this clan" }); return; }
  if (member.role === "admin") { res.status(400).json({ error: "Cannot remove the clan admin. Disband the clan instead." }); return; }

  await db.delete(clanMembersTable).where(eq(clanMembersTable.id, memberId));
  if (member.status === "approved") {
    await db.update(userProfilesTable).set({ clanId: null }).where(eq(userProfilesTable.userId, member.userId));
  }
  res.json({ success: true });
});

export default router;
