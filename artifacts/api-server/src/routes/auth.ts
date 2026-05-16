import bcrypt from "bcryptjs";
import { Router, type IRouter, type Request, type Response } from "express";
import { GetCurrentAuthUserResponse } from "@workspace/api-zod";
import { db, usersTable, userProfilesTable, fraudEventsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import {
  clearSession,
  createSession,
  deleteSession,
  getSessionId,
  SESSION_COOKIE,
  SESSION_TTL,
  type SessionData,
} from "../lib/auth";
import { checkIp, clientIpFrom, shouldBlock } from "../lib/scamalytics";
import { logger } from "../lib/logger";

const router: IRouter = Router();

function setSessionCookie(res: Response, sid: string) {
  res.cookie(SESSION_COOKIE, sid, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL,
  });
}

router.get("/auth/user", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.json(GetCurrentAuthUserResponse.parse({ user: null }));
    return;
  }

  const [profile] = await db
    .select({ isAdmin: userProfilesTable.isAdmin })
    .from(userProfilesTable)
    .where(eq(userProfilesTable.userId, req.user.id));

  res.json({
    user: {
      ...req.user,
      isAdmin: profile?.isAdmin ?? false,
    },
  });
});

router.post("/auth/register", async (req: Request, res: Response) => {
  const { email, password, firstName, lastName } = req.body as {
    email?: string;
    password?: string;
    firstName?: string;
    lastName?: string;
  };

  if (!email || !password) {
    res.status(400).json({ error: "Email and password are required" });
    return;
  }

  if (password.length < 6) {
    res.status(400).json({ error: "Password must be at least 6 characters" });
    return;
  }

  const emailLower = email.toLowerCase().trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailLower)) {
    res.status(400).json({ error: "Please provide a valid email address" });
    return;
  }

  const [existing] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.email, emailLower));

  if (existing) {
    res.status(409).json({ error: "An account with this email already exists" });
    return;
  }

  // Fraud screen the signup IP BEFORE we create the account so we never
  // persist users that Scamalytics has flagged at the most severe level.
  // Lookups for private IPs, missing credentials, or upstream errors return
  // a neutral "do not block" result so dev / outages can't lock people out.
  const signupIp = clientIpFrom(req);
  const ipCheck = await checkIp(signupIp);
  if (shouldBlock(ipCheck)) {
    logger.warn(
      { email: emailLower, ip: signupIp, score: ipCheck.score, risk: ipCheck.risk, flags: ipCheck.flags },
      "Registration blocked by Scamalytics",
    );
    res.status(403).json({
      error: "We can't create an account from your current network. If you believe this is a mistake, please contact support.",
    });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const [user] = await db
    .insert(usersTable)
    .values({
      email: emailLower,
      passwordHash,
      firstName: firstName?.trim() || null,
      lastName: lastName?.trim() || null,
    })
    .returning();

  // Persist whatever Scamalytics gave us on the new profile so admins can
  // audit it and so we don't have to look it up again on the next request.
  await db
    .insert(userProfilesTable)
    .values({
      userId: user.id,
      lastIp: signupIp,
      scamalyticsScore: ipCheck.score ?? undefined,
      scamalyticsRisk: ipCheck.risk === "unknown" ? undefined : ipCheck.risk,
      scamalyticsFlags: ipCheck.source === "api" || ipCheck.source === "cache" ? ipCheck.flags : undefined,
      scamalyticsCheckedAt: ipCheck.source === "api" || ipCheck.source === "cache" ? new Date() : undefined,
    })
    .onConflictDoNothing();

  if ((ipCheck.risk === "high" || ipCheck.risk === "medium") && (ipCheck.source === "api" || ipCheck.source === "cache")) {
    await db.insert(fraudEventsTable).values({
      userId: user.id,
      type: "scamalytics_signup",
      severity: ipCheck.risk === "high" ? "high" : "medium",
      details: `Signup IP ${signupIp} scored ${ipCheck.score ?? "?"} (${ipCheck.risk}) — flags: ${JSON.stringify(ipCheck.flags)}`,
      ipAddress: signupIp,
    });
  }

  const sessionData: SessionData = {
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      profileImageUrl: user.profileImageUrl,
    },
  };

  const sid = await createSession(sessionData);
  setSessionCookie(res, sid);

  res.status(201).json({
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
    },
  });
});

router.post("/auth/login", async (req: Request, res: Response) => {
  const { email, password } = req.body as {
    email?: string;
    password?: string;
  };

  if (!email || !password) {
    res.status(400).json({ error: "Email and password are required" });
    return;
  }

  const emailLower = email.toLowerCase().trim();

  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.email, emailLower));

  if (!user || !user.passwordHash) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  const sessionData: SessionData = {
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      profileImageUrl: user.profileImageUrl,
    },
  };

  const sid = await createSession(sessionData);
  setSessionCookie(res, sid);

  const [profile] = await db
    .select({ isAdmin: userProfilesTable.isAdmin })
    .from(userProfilesTable)
    .where(eq(userProfilesTable.userId, user.id));

  res.json({
    user: {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      isAdmin: profile?.isAdmin ?? false,
    },
  });
});

router.post("/logout", async (req: Request, res: Response) => {
  const sid = getSessionId(req);
  await clearSession(res, sid);
  res.json({ success: true });
});

router.get("/logout", async (req: Request, res: Response) => {
  const sid = getSessionId(req);
  await clearSession(res, sid);
  res.redirect("/");
});

router.post("/mobile-auth/logout", async (req: Request, res: Response) => {
  const sid = getSessionId(req);
  if (sid) {
    await deleteSession(sid);
  }
  res.json({ success: true });
});

export default router;
