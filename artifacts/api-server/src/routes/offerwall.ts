import { Router, type IRouter, type Request, type Response } from "express";
import { randomBytes, createHash, createHmac, timingSafeEqual } from "crypto";
import * as https from "https";
import * as zlib from "zlib";
import { db, offerwallSessionsTable, conversionsTable, userProfilesTable, usersTable, notificationsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { logger } from "../lib/logger";
import { cfg, type CfgKey } from "../lib/config.js";
import { applyOfferwallRate, convertNetworkPayoutToUsd } from "../lib/offerwallRates.js";
import { readOfferwallPartnerSettings } from "../lib/offerwallPartnerSettings.js";
import { computeLevel, MIN_LEVEL_FOR_ADTOWALL } from "../lib/userLevel.js";
import { sendPushToUser } from "./push.js";
import { pushSseEvent } from "../lib/sseManager.js";

// Fire-and-forget: insert an in-app notification and send a push when an offer
// is credited via any postback handler. Never throws — non-critical.
async function notifyEarned(userId: string, netUsd: number, offerName: string): Promise<void> {
  if (!userId) {
    logger.warn({ offerName, netUsd }, "notifyEarned: skipping — userId is empty");
    return;
  }
  try {
    await db.insert(notificationsTable).values({
      userId,
      title: "Offer Completed!",
      message: `You earned $${netUsd.toFixed(2)} from completing "${offerName}"`,
      type: "success",
    });
    // Push a real-time SSE event so any open tab gets instant bell update
    pushSseEvent(userId, "notification", { type: "earned", netUsd, offerName });
    // Also signal that the balance has changed so the wallet widget refreshes
    pushSseEvent(userId, "balance_updated", { delta: netUsd });
    sendPushToUser(userId, {
      title: "🎉 Offer Completed!",
      body: `You earned $${netUsd.toFixed(2)} from "${offerName}" — keep it up!`,
      icon: "/logos/winwi-logo.svg",
      tag: "offer-completed",
      url: "/dashboard",
    }).catch((err) => {
      logger.warn({ err, userId, offerName }, "notifyEarned: push notification failed (non-critical)");
    });
  } catch (err) {
    logger.warn({ err, userId, offerName, netUsd }, "notifyEarned: DB notification insert failed (non-critical)");
  }
}

// Returns the caller's current level if authenticated, or null.
async function getCallerLevel(userId: string): Promise<number> {
  const [profile] = await db
    .select({ totalEarned: userProfilesTable.totalEarned })
    .from(userProfilesTable)
    .where(eq(userProfilesTable.userId, userId));
  return computeLevel(profile?.totalEarned).level;
}

// Returns true if the request IP is in the comma-separated allowlist stored in
// the given env var. Returns false (reject) if the env var is absent or empty
// (fail-closed: an unconfigured allowlist blocks all requests, not none).
// Use for networks that provide signature-based auth AND support IP allowlisting.
function isPartnerIpAllowed(req: Request, allowlistEnvVar: CfgKey): boolean {
  const allowlist = cfg(allowlistEnvVar);
  if (!allowlist) return false;
  const clientIp = (req.ip ?? "").replace(/^::ffff:/, "");
  const allowed = allowlist.split(",").map((s) => s.trim()).filter(Boolean);
  return allowed.includes(clientIp);
}

// Returns false (reject) only when an allowlist IS configured and the IP is NOT
// in it. When no allowlist is configured, allows the request through — matching
// pre-security behaviour for networks that have no signature scheme.
// Use for networks like Pixylabs, Ovnix, ClickWall that have no signature.
function isPartnerIpBlocked(req: Request, allowlistEnvVar: CfgKey): boolean {
  const allowlist = cfg(allowlistEnvVar);
  if (!allowlist) return false; // no allowlist configured → open (original behaviour)
  const clientIp = (req.ip ?? "").replace(/^::ffff:/, "");
  const allowed = allowlist.split(",").map((s) => s.trim()).filter(Boolean);
  return !allowed.includes(clientIp);
}

async function trackOfferwallOpen(userId: string, network: string): Promise<void> {
  try {
    const sessionId = randomBytes(16).toString("hex");
    await db.insert(offerwallSessionsTable).values({ sessionId, userId, network, status: "opened" });
  } catch (err) {
    logger.warn({ err, userId, network }, "Failed to track offerwall open (non-critical)");
  }
}

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
  "Accept-Encoding": "gzip, deflate, br",
  "Sec-CH-UA": '"Not A(Brand";v="99", "Google Chrome";v="121", "Chromium";v="121"',
  "Sec-CH-UA-Mobile": "?0",
  "Sec-CH-UA-Platform": '"Windows"',
  "Upgrade-Insecure-Requests": "1",
  "Cache-Control": "max-age=0",
};

interface FetchResult {
  body: string;
  status: number;
  headers: Record<string, string | string[]>;
  rawCookies: string[];
}

function http11Get(url: string, extraHeaders: Record<string, string> = {}): Promise<FetchResult> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const options: https.RequestOptions = {
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: "GET",
      headers: {
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
        "Sec-Fetch-Dest": "document",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "none",
        "Sec-Fetch-User": "?1",
        ...BROWSER_HEADERS,
        ...extraHeaders,
      },
    };
    const req = https.request(options, (res) => {
      const enc = res.headers["content-encoding"];
      let stream: NodeJS.ReadableStream = res;
      if (enc === "gzip") stream = res.pipe(zlib.createGunzip());
      else if (enc === "br") stream = res.pipe(zlib.createBrotliDecompress());
      else if (enc === "deflate") stream = res.pipe(zlib.createInflate());
      const chunks: Buffer[] = [];
      stream.on("data", (c: Buffer) => chunks.push(c));
      stream.on("end", () => resolve({
        body: Buffer.concat(chunks).toString("utf-8"),
        status: res.statusCode ?? 0,
        headers: res.headers as Record<string, string | string[]>,
        rawCookies: (res.headers["set-cookie"] as string[] | undefined) ?? [],
      }));
      stream.on("error", reject);
    });
    req.on("error", reject);
    req.setTimeout(15000, () => { req.destroy(); reject(new Error("timeout")); });
    req.end();
  });
}

function http11Post(url: string, body: string, extraHeaders: Record<string, string> = {}): Promise<FetchResult> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const buf = Buffer.from(body, "utf-8");
    const options: https.RequestOptions = {
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": buf.length,
        "Accept": "application/json, text/javascript, */*; q=0.01",
        "X-Livewire": "true",
        "X-Requested-With": "XMLHttpRequest",
        "X-CSRF-TOKEN": "",
        "Sec-Fetch-Dest": "empty",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Site": "same-origin",
        ...BROWSER_HEADERS,
        ...extraHeaders,
      },
    };
    const req = https.request(options, (res) => {
      const enc = res.headers["content-encoding"];
      let stream: NodeJS.ReadableStream = res;
      if (enc === "gzip") stream = res.pipe(zlib.createGunzip());
      else if (enc === "br") stream = res.pipe(zlib.createBrotliDecompress());
      else if (enc === "deflate") stream = res.pipe(zlib.createInflate());
      const chunks: Buffer[] = [];
      stream.on("data", (c: Buffer) => chunks.push(c));
      stream.on("end", () => resolve({
        body: Buffer.concat(chunks).toString("utf-8"),
        status: res.statusCode ?? 0,
        headers: res.headers as Record<string, string | string[]>,
        rawCookies: (res.headers["set-cookie"] as string[] | undefined) ?? [],
      }));
      stream.on("error", reject);
    });
    req.on("error", reject);
    req.setTimeout(15000, () => { req.destroy(); reject(new Error("timeout")); });
    req.write(buf);
    req.end();
  });
}

function parseCookieHeader(rawCookies: string[]): string {
  return rawCookies
    .map((c) => c.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
}

const router: IRouter = Router();

router.get("/offerwall/status", async (_req: Request, res: Response) => {
  // Pull admin-configured visibility + sortOrder per partner so the public
  // Offers page can hide and reorder partner cards without a redeploy.
  const settings = await readOfferwallPartnerSettings();
  res.json({
    adtowall: !!cfg("ADTOWALL_WALL_ID"),
    offery: !!cfg("OFFERY_API_KEY"),
    pixylabs: !!cfg("PIXYLABS_PUBLISHER_ID"),
    adswedmedia: !!cfg("ADSWEDMEDIA_PUBLIC_KEY"),
    ovnix: !!cfg("OVNIX_PUBLISHER_KEY"),
    zadfly: !!cfg("ZADFLY_API_KEY"),
    taskwall: !!cfg("TASKWALL_APP_ID"),
    upwall: !!cfg("UPWALL_APP_ID"),
    playtime: !!cfg("PLAYTIME_APP_ID"),
    clickwall: !!cfg("CLICKWALL_APP_ID"),
    pubscale: !!cfg("PUBSCALE_APP_ID") && !!cfg("PUBSCALE_SECRET_KEY"),
    gemiad: !!cfg("GEMIAD_PLACEMENT_ID"),
    _settings: settings,
    // Premium walls are gated by user level. Frontend shows a lock overlay
    // when current level < requiredLevel.
    _locks: { adtowall: { requiredLevel: MIN_LEVEL_FOR_ADTOWALL } },
  });
});

// ── ClickWall URL endpoint ──────────────────────────────────────────────────
// Hosted: https://clickwall.net/app/iframe/[APP_ID]/[USER_ID]
router.get("/offerwall/clickwall-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const appId = cfg("CLICKWALL_APP_ID");
  if (!appId) {
    res.status(503).json({ error: "ClickWall not configured" });
    return;
  }
  const url = `https://clickwall.net/app/iframe/${encodeURIComponent(appId)}/${encodeURIComponent(String(req.user.id))}`;
  void trackOfferwallOpen(req.user.id, "clickwall");
  res.json({ url });
});

// ── PubScale URL endpoint ──────────────────────────────────────────────────
// Hosted: https://wow.pubscale.com?app_id=[APP_ID]&user_id=[USER_ID]
router.get("/offerwall/pubscale-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const appId = cfg("PUBSCALE_APP_ID");
  if (!appId) {
    res.status(503).json({ error: "PubScale not configured" });
    return;
  }
  const url = `https://wow.pubscale.com?app_id=${encodeURIComponent(appId)}&user_id=${encodeURIComponent(String(req.user.id))}`;
  void trackOfferwallOpen(req.user.id, "pubscale");
  res.json({ url });
});

// ── Playtime Ads URL endpoint ───────────────────────────────────────────────
// Hosted: https://web.playtimeads.com/index.php?app_id=[APP_ID]&user_id=[USER_ID]
router.get("/offerwall/playtime-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const appId = cfg("PLAYTIME_APP_ID");
  if (!appId) {
    res.status(503).json({ error: "Playtime not configured" });
    return;
  }
  const url = `https://web.playtimeads.com/index.php?app_id=${encodeURIComponent(appId)}&user_id=${encodeURIComponent(String(req.user.id))}`;
  void trackOfferwallOpen(req.user.id, "playtime");
  res.json({ url });
});

// ── UpWall URL endpoint ─────────────────────────────────────────────────────
// Hosted offerwall: https://offerwall.upwall.io/?app_id=[APP_ID]&userid=[USER_ID]
router.get("/offerwall/upwall-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const appId = cfg("UPWALL_APP_ID");
  if (!appId) {
    res.status(503).json({ error: "UpWall not configured" });
    return;
  }
  const url = `https://offerwall.upwall.io/?app_id=${encodeURIComponent(appId)}&userid=${encodeURIComponent(String(req.user.id))}`;
  void trackOfferwallOpen(req.user.id, "upwall");
  res.json({ url });
});

// ── TaskWall URL endpoint ───────────────────────────────────────────────────
// Hosted offerwall: https://wall.taskwall.io/?app_id=[APP_ID]&userid=[USER_ID]
router.get("/offerwall/taskwall-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const appId = cfg("TASKWALL_APP_ID");
  if (!appId) {
    res.status(503).json({ error: "TaskWall not configured" });
    return;
  }
  const url = `https://wall.taskwall.io/?app_id=${encodeURIComponent(appId)}&userid=${encodeURIComponent(String(req.user.id))}`;
  void trackOfferwallOpen(req.user.id, "taskwall");
  res.json({ url });
});

// ── Zadfly URL endpoint ─────────────────────────────────────────────────────
// Hosted offerwall: https://zadfly.com/offer/[API_KEY]/[USER_ID]
router.get("/offerwall/zadfly-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const apiKey = cfg("ZADFLY_API_KEY");
  if (!apiKey) {
    res.status(503).json({ error: "Zadfly not configured" });
    return;
  }
  const url = `https://zadfly.com/offer/${encodeURIComponent(apiKey)}/${encodeURIComponent(String(req.user.id))}`;
  void trackOfferwallOpen(req.user.id, "zadfly");
  res.json({ url });
});

// ── Ovnix URL endpoint ──────────────────────────────────────────────────────
// Hosted offerwall: https://offerwall.ovnix.io?pk=[PUB_KEY]&sub1=[USER_ID]
router.get("/offerwall/ovnix-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const pk = cfg("OVNIX_PUBLISHER_KEY");
  if (!pk) {
    res.status(503).json({ error: "Ovnix not configured" });
    return;
  }
  const url = `https://offerwall.ovnix.io?pk=${encodeURIComponent(pk)}&sub1=${encodeURIComponent(String(req.user.id))}`;
  void trackOfferwallOpen(req.user.id, "ovnix");
  res.json({ url });
});

// ── AdSwedMedia URL endpoint ────────────────────────────────────────────────
// Hosted offerwall: https://adswedmedia.com/offer/[PUBLIC_KEY]/[USER_ID]
router.get("/offerwall/adswedmedia-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const publicKey = cfg("ADSWEDMEDIA_PUBLIC_KEY");
  if (!publicKey) {
    res.status(503).json({ error: "AdSwedMedia not configured" });
    return;
  }
  const url = `https://adswedmedia.com/offer/${encodeURIComponent(publicKey)}/${encodeURIComponent(String(req.user.id))}`;
  void trackOfferwallOpen(req.user.id, "adswedmedia");
  res.json({ url });
});

// ── Pixylabs URL endpoint ────────────────────────────────────────────────────
// Pixylabs (Skylup) hosted offerwall: https://offerwall.pixylabs.co/[PUB_ID]?uid=[USER_ID]
router.get("/offerwall/pixylabs-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const publisherId = cfg("PIXYLABS_PUBLISHER_ID");
  if (!publisherId) {
    res.status(503).json({ error: "Pixylabs not configured" });
    return;
  }
  const url = `https://offerwall.pixylabs.co/${encodeURIComponent(publisherId)}?uid=${encodeURIComponent(String(req.user.id))}`;
  void trackOfferwallOpen(req.user.id, "pixylabs");
  res.json({ url });
});

// ── Offery URL endpoint ──────────────────────────────────────────────────────
// Offery requires the user identifier to be varchar(32). Our user IDs are
// 36-char UUIDs (with dashes), so we strip the dashes for Offery's URL — and
// reverse the transformation when their postback returns the dash-less subId
// so we can look the user up by their real ID.
function offeryUserId(rawUserId: string): string {
  return rawUserId.replace(/-/g, "");
}

// Reconstruct a standard UUID (8-4-4-4-12) from a 32-char hex string. If the
// input doesn't look like a stripped UUID, return it unchanged (so non-UUID
// IDs still work).
function unpackOfferyUserId(subId: string): string {
  if (/^[0-9a-fA-F]{32}$/.test(subId)) {
    return `${subId.slice(0, 8)}-${subId.slice(8, 12)}-${subId.slice(12, 16)}-${subId.slice(16, 20)}-${subId.slice(20)}`;
  }
  return subId;
}

router.get("/offerwall/offery-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const apiKey = cfg("OFFERY_API_KEY");
  if (!apiKey) {
    res.status(503).json({ error: "Offery not configured" });
    return;
  }
  const url = `https://offery.io/offerwall/${apiKey}/${offeryUserId(String(req.user.id))}`;
  void trackOfferwallOpen(req.user.id, "offery");
  res.json({ url });
});

// ── AdToWall per-user HTML cache ──────────────────────────────────────────────
const adtowallHtmlCache = new Map<string | number, { html: string; ts: number }>();
const adtowallInFlight  = new Map<string | number, Promise<string>>();
const ADTOWALL_TTL_MS   = 8 * 60 * 1000;

async function buildAdtowallHtml(wallId: string, userId: string, relayUrl: string): Promise<string> {
  const wallUrl = wallId.startsWith("http://") || wallId.startsWith("https://")
    ? wallId.replace(/\/[^/]*$/, `/${encodeURIComponent(userId)}`)
    : `https://adtowall.com/${wallId}/${encodeURIComponent(userId)}`;

  const pageRes = await http11Get(wallUrl, { Referer: "https://google.com/" });
  if (pageRes.status !== 200) {
    throw new Error(`AdToWall upstream returned ${pageRes.status}`);
  }

  let html = pageRes.body;
  const cookies = parseCookieHeader(pageRes.rawCookies);

  let preRenderedHtml: string | null = null;
  try {
    const match = html.match(/wire:initial-data="([^"]*)"/);
    if (match) {
      const lwData = JSON.parse(match[1].replace(/&quot;/g, '"'));
      const lwPayload = JSON.stringify({
        fingerprint: lwData.fingerprint,
        serverMemo: lwData.serverMemo,
        updates: [],
      });
      const lwRes = await http11Post(
        "https://adtowall.com/livewire/message/offerwall",
        lwPayload,
        { Cookie: cookies, Referer: wallUrl, Origin: "https://adtowall.com" }
      );
      if (lwRes.status === 200) {
        const lwJson = JSON.parse(lwRes.body);
        if (lwJson?.effects?.html) preRenderedHtml = lwJson.effects.html;
      }
    }
  } catch (lwErr) {
    logger.warn({ lwErr }, "AdToWall Livewire pre-render failed, serving static page");
  }

  if (preRenderedHtml) {
    html = html.replace(
      /(<div[^>]+wire:id="[^"]*"[^>]*>)([\s\S]*?)(<\/div>(?=\s*<\/div>))/,
      (_m: string, open: string, _inner: string, close: string) =>
        open + preRenderedHtml + close
    );
  }

  html = html.replace(/(<head[^>]*>)/i, '$1\n<base href="https://adtowall.com/" target="_blank">');

  const relayPatch = `
<script>
(function () {
  "use strict";
  var RELAY = ${JSON.stringify(relayUrl)};
  var _open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    if (typeof url === "string" && url.indexOf("/livewire/") !== -1) {
      this.__livewireUrl = url;
      return _open.call(this, method, RELAY, true);
    }
    return _open.apply(this, arguments);
  };
  var _setHeader = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    if (this.__livewireUrl && name.toLowerCase() === "x-csrf-token") return;
    return _setHeader.call(this, name, value);
  };
  var _dw = document.write.bind(document);
  document.write = function (markup) {
    if (markup && markup.indexOf("500") !== -1 && markup.indexOf("SERVER") !== -1) {
      console.warn("[WinWi] Suppressed Livewire error page");
      return;
    }
    return _dw(markup);
  };
  var _t0 = Date.now();
  try {
    var _reload = window.location.reload.bind(window.location);
    Object.defineProperty(window.location, "reload", {
      get: function () {
        return function () {
          if (Date.now() - _t0 < 15000) { console.warn("[WinWi] reload suppressed"); return; }
          _reload();
        };
      },
      configurable: true,
    });
  } catch (e) { /* protected */ }
})();
<\/script>`;

  const linkPatch = `
<script>
(function(){
  document.addEventListener("click", function(e) {
    var a = e.target.closest ? e.target.closest("a") : null;
    if (!a) return;
    var href = a.getAttribute("href");
    if (!href || href === "#" || href.startsWith("javascript:")) return;
    if (href.indexOf("/livewire/") !== -1) return;
    e.preventDefault();
    e.stopPropagation();
    window.open(a.href, "_blank", "noopener,noreferrer");
  }, true);
})();
<\/script>`;

  html = html.replace(/(<script[\s>])/i, relayPatch + "\n" + linkPatch + "\n$1");
  return html;
}

function getAdtowallHtml(wallId: string, userId: string | number, relayUrl: string): Promise<string> {
  const key = String(userId);
  const cached = adtowallHtmlCache.get(key);
  if (cached && Date.now() - cached.ts <= ADTOWALL_TTL_MS) {
    return Promise.resolve(cached.html);
  }
  const inFlight = adtowallInFlight.get(key);
  if (inFlight) return inFlight;

  const promise = buildAdtowallHtml(wallId, key, relayUrl)
    .then(html => {
      adtowallHtmlCache.set(key, { html, ts: Date.now() });
      adtowallInFlight.delete(key);
      return html;
    })
    .catch(err => {
      adtowallInFlight.delete(key);
      throw err;
    });

  adtowallInFlight.set(key, promise);
  return promise;
}

router.get("/offerwall/adtowall-url", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const wallId = cfg("ADTOWALL_WALL_ID");
  if (!wallId) {
    res.status(503).json({ error: "AdTowall not configured" });
    return;
  }

  // Level gate — AdToWall only opens for users who reached the required level.
  const userLevel = await getCallerLevel(req.user.id);
  if (userLevel < MIN_LEVEL_FOR_ADTOWALL) {
    res.status(403).json({
      error: `AdTowall unlocks at Level ${MIN_LEVEL_FOR_ADTOWALL}`,
      code: "level_locked",
      requiredLevel: MIN_LEVEL_FOR_ADTOWALL,
      currentLevel: userLevel,
    });
    return;
  }

  const directUrl = wallId.startsWith("http://") || wallId.startsWith("https://")
    ? wallId.replace(/\/[^/]*$/, `/${encodeURIComponent(String(req.user.id))}`)
    : `https://adtowall.com/${wallId}/${encodeURIComponent(String(req.user.id))}`;

  void trackOfferwallOpen(req.user.id, "adtowall");
  res.json({ url: directUrl });
});

router.get("/offerwall/adtowall-proxy", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).send("<!DOCTYPE html><html><body><h2>Please log in to access the offerwall.</h2></body></html>");
    return;
  }

  const wallId = cfg("ADTOWALL_WALL_ID");
  if (!wallId) {
    res.status(503).send("<!DOCTYPE html><html><body><h2>AdToWall not configured.</h2></body></html>");
    return;
  }

  const userLevel = await getCallerLevel(req.user.id);
  if (userLevel < MIN_LEVEL_FOR_ADTOWALL) {
    res.status(403).setHeader("Content-Type", "text/html; charset=utf-8").send(
      `<!DOCTYPE html><html><body style="background:#0a0a0a;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center;padding:20px;">
        <div>
          <div style="font-size:64px;margin-bottom:12px;">🔒</div>
          <h2 style="margin:0 0 8px;">AdTowall is locked</h2>
          <p style="opacity:0.7;margin:0;">Reach Level ${MIN_LEVEL_FOR_ADTOWALL} to unlock this offerwall.<br/>You're currently Level ${userLevel}.</p>
        </div>
      </body></html>`
    );
    return;
  }

  const proto    = req.headers["x-forwarded-proto"] ?? req.protocol ?? "https";
  const host     = req.headers["x-forwarded-host"] ?? req.headers.host ?? "winwi.site";
  const relayUrl = `${proto}://${host}/api/offerwall/adtowall-livewire`;

  try {
    const html = await getAdtowallHtml(wallId, req.user.id, relayUrl);
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.send(html);
  } catch (err) {
    logger.error({ err }, "AdToWall proxy fetch failed");
    res.status(502).send("<!DOCTYPE html><html><body><h2>Could not load offerwall. Please try again in a moment.</h2></body></html>");
  }
});

router.post("/offerwall/adtowall-livewire", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const wallId = cfg("ADTOWALL_WALL_ID");
  if (!wallId) {
    res.status(503).json({ error: "Not configured" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const wallUrl = wallId.startsWith("http://") || wallId.startsWith("https://")
    ? wallId.replace(/\/[^/]*$/, `/${userId}`)
    : `https://adtowall.com/${wallId}/${userId}`;

  try {
    const body = JSON.stringify(req.body);
    const lwRes = await http11Post(
      "https://adtowall.com/livewire/message/offerwall",
      body,
      {
        Referer: wallUrl,
        Origin: "https://adtowall.com",
      }
    );

    res.status(lwRes.status).setHeader("Content-Type", "application/json").send(lwRes.body);
  } catch (err) {
    logger.error({ err }, "AdToWall relay failed");
    res.status(502).json({ error: "Relay failed" });
  }
});

// ── Bulk URL prefetch ────────────────────────────────────────────────────────
router.get("/offerwall/urls", async (req: Request, res: Response) => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const userId = encodeURIComponent(req.user.id);
  const urls: Record<string, string | null> = { adtowall: null, offery: null, pixylabs: null, adswedmedia: null, ovnix: null, zadfly: null, taskwall: null, upwall: null, playtime: null, clickwall: null, pubscale: null, gemiad: null };

  // AdToWall URL is gated behind a minimum user level — never return it
  // for under-leveled users, even via this batch endpoint, otherwise the
  // direct wall URL leaks regardless of the dedicated /adtowall-url guard.
  const adtowallWallId = cfg("ADTOWALL_WALL_ID");
  if (adtowallWallId) {
    const userLevel = computeLevel(req.user.totalEarned).level;
    if (userLevel >= MIN_LEVEL_FOR_ADTOWALL) {
      urls.adtowall = adtowallWallId.startsWith("http://") || adtowallWallId.startsWith("https://")
        ? adtowallWallId.replace(/\/[^/]*$/, `/${userId}`)
        : `https://adtowall.com/${adtowallWallId}/${userId}`;
    }
  }

  const offeryApiKey = cfg("OFFERY_API_KEY");
  if (offeryApiKey) {
    urls.offery = `https://offery.io/offerwall/${offeryApiKey}/${offeryUserId(String(req.user.id))}`;
  }

  const pixylabsPublisherId = cfg("PIXYLABS_PUBLISHER_ID");
  if (pixylabsPublisherId) {
    urls.pixylabs = `https://offerwall.pixylabs.co/${encodeURIComponent(pixylabsPublisherId)}?uid=${userId}`;
  }

  const adswedPublicKey = cfg("ADSWEDMEDIA_PUBLIC_KEY");
  if (adswedPublicKey) {
    urls.adswedmedia = `https://adswedmedia.com/offer/${encodeURIComponent(adswedPublicKey)}/${userId}`;
  }

  const ovnixPk = cfg("OVNIX_PUBLISHER_KEY");
  if (ovnixPk) {
    urls.ovnix = `https://offerwall.ovnix.io?pk=${encodeURIComponent(ovnixPk)}&sub1=${userId}`;
  }

  const zadflyKey = cfg("ZADFLY_API_KEY");
  if (zadflyKey) {
    urls.zadfly = `https://zadfly.com/offer/${encodeURIComponent(zadflyKey)}/${userId}`;
  }

  const taskwallAppId = cfg("TASKWALL_APP_ID");
  if (taskwallAppId) {
    urls.taskwall = `https://wall.taskwall.io/?app_id=${encodeURIComponent(taskwallAppId)}&userid=${userId}`;
  }

  const upwallAppId = cfg("UPWALL_APP_ID");
  if (upwallAppId) {
    urls.upwall = `https://offerwall.upwall.io/?app_id=${encodeURIComponent(upwallAppId)}&userid=${userId}`;
  }

  const playtimeAppId = cfg("PLAYTIME_APP_ID");
  if (playtimeAppId) {
    urls.playtime = `https://web.playtimeads.com/index.php?app_id=${encodeURIComponent(playtimeAppId)}&user_id=${userId}`;
  }

  const clickwallAppId = cfg("CLICKWALL_APP_ID");
  if (clickwallAppId) {
    urls.clickwall = `https://clickwall.net/app/iframe/${encodeURIComponent(clickwallAppId)}/${userId}`;
  }

  const pubscaleAppId = cfg("PUBSCALE_APP_ID");
  if (pubscaleAppId) {
    urls.pubscale = `https://wow.pubscale.com?app_id=${encodeURIComponent(pubscaleAppId)}&user_id=${userId}`;
  }

  const gemiadPlacementId = cfg("GEMIAD_PLACEMENT_ID");
  if (gemiadPlacementId) {
    urls.gemiad = `https://gemiwall.com/${encodeURIComponent(gemiadPlacementId)}/${userId}`;
  }

  res.setHeader("Cache-Control", "no-store");
  res.json(urls);
});

// ── AdToWall Postback ────────────────────────────────────────────────────────
// AdToWall sends a server-to-server GET to:
//   /api/postback/adtowall?user_id=...&payout_usd=...&transaction_id=...
//     &conversion_id=...&offer_id=...&offer_name=...&geo=...&timestamp=...
// For multi-task offers AdToWall sends one postback per task, reusing the same
// transaction_id but issuing a unique conversion_id per task. We dedupe by
// conversion_id when present, falling back to transaction_id for legacy calls.
// Authentication: optional IP allowlist via ADTOWALL_ALLOWED_IPS. No signature
// available — open by default; configure IPs to tighten when known.
router.get("/postback/adtowall", async (req: Request, res: Response) => {
  if (isPartnerIpBlocked(req, "ADTOWALL_ALLOWED_IPS")) {
    logger.warn({ ip: req.ip }, "AdToWall postback rejected: IP not in configured allowlist");
    res.status(401).type("text/plain").send("UNAUTHORIZED");
    return;
  }

  const q = req.query as Record<string, string | undefined>;
  const userId        = q.user_id;
  const payoutUsdRaw  = q.payout_usd;
  const transactionId = q.transaction_id;
  const conversionId  = q.conversion_id;
  const offerName     = q.offer_name ?? "AdToWall offer";

  if (!userId || !transactionId || !payoutUsdRaw) {
    logger.warn({ q }, "AdToWall postback missing required params");
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }
  if (userId.length > 255 || transactionId.length > 120) {
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }

  const payoutUsd = Number(payoutUsdRaw);
  if (!isFinite(payoutUsd) || payoutUsd < 0) {
    logger.warn({ payoutUsdRaw }, "AdToWall postback invalid payout");
    res.status(400).type("text/plain").send("BAD_PAYOUT");
    return;
  }
  const netUsd = applyOfferwallRate("adtowall", payoutUsd);

  // Use conversion_id as dedup key — it is unique per task for multi-task offers.
  // Fall back to transaction_id for networks/offers that don't send conversion_id.
  const dedupKey = conversionId ?? transactionId;
  const clickId = `adtowall:${dedupKey}`;

  try {
    const [user] = await db.select({ id: usersTable.id })
      .from(usersTable).where(eq(usersTable.id, userId));
    if (!user) {
      logger.warn({ userId, transactionId }, "AdToWall postback for unknown user");
      res.status(404).type("text/plain").send("USER_NOT_FOUND");
      return;
    }

    const credited = await db.transaction(async (tx) => {
      // Atomic dedup: ON CONFLICT DO NOTHING returns no rows when duplicate.
      const inserted = await tx.insert(conversionsTable).values({
        clickId,
        userId,
        amount: String(netUsd),
        status: "completed",
        postbackData: { ...q, source: "adtowall", offer_name: offerName },
      }).onConflictDoNothing({ target: conversionsTable.clickId }).returning({ id: conversionsTable.id });

      if (inserted.length === 0) return false; // duplicate — already credited

      if (payoutUsd > 0) {
        // Ensure profile row exists with zero values so the UPDATE always
        // applies exactly one increment (avoids double-credit on first conv).
        await tx.insert(userProfilesTable)
          .values({ userId, balance: "0", totalEarned: "0" })
          .onConflictDoNothing();
        await tx.update(userProfilesTable).set({
          balance: sql`${userProfilesTable.balance} + ${netUsd}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${netUsd}`,
        }).where(eq(userProfilesTable.userId, userId));
      }
      return true;
    });

    logger.info({ userId, transactionId, payoutUsd, offerName, credited },
      credited ? "AdToWall conversion credited" : "AdToWall postback duplicate (already credited)");
    if (credited && netUsd > 0) void notifyEarned(userId, netUsd, offerName);
    res.type("text/plain").send("OK");
  } catch (err) {
    logger.error({ err, userId, transactionId }, "AdToWall postback failed");
    res.status(500).type("text/plain").send("ERROR");
  }
});

// ── Offery Postback ──────────────────────────────────────────────────────────
// Offery sends an HTTP POST with form-encoded params:
//   subId, transId, offer_id, offer_name, offer_type, reward, reward_name,
//   reward_value, payout (USD), userIp, country, status (1=credit, 2=chargeback),
//   debug (1=test, 0=live), signature = md5(subId + transId + reward + SECRET_KEY)
// We dedupe by transId (clickId "offery:<tx>"), credit USD `payout` on status=1,
// debit on status=2 (floor at 0), skip when debug=1, and must echo "ok".
router.post("/postback/offery", async (req: Request, res: Response) => {
  // Body parsed by upstream middleware (form-urlencoded / multipart / JSON / text).
  const body = (req.body ?? {}) as Record<string, string | undefined>;
  const params: Record<string, string | undefined> = { ...req.query as Record<string, string | undefined>, ...body };

  const subId       = params.subId;
  const transId     = params.transId;
  const rewardRaw   = params.reward;
  const payoutRaw   = params.payout;
  const status      = params.status;
  const debug       = params.debug;
  const signature   = params.signature;
  const offerName   = params.offer_name ?? "Offery offer";

  if (!subId || !transId || rewardRaw == null || payoutRaw == null || !signature || !status) {
    logger.warn({ params }, "Offery postback missing required params");
    res.status(400).type("text/plain").send("ERROR: missing params");
    return;
  }
  if (subId.length > 255 || transId.length > 120) {
    res.status(400).type("text/plain").send("ERROR: param too long");
    return;
  }

  const secret = cfg("OFFERY_SECRET_KEY");
  if (!secret) {
    logger.error("Offery postback received but OFFERY_SECRET_KEY not configured");
    res.status(503).type("text/plain").send("ERROR: not configured");
    return;
  }

  // Verify signature: md5(subId + transId + reward + SECRET_KEY)
  const expected = createHash("md5").update(subId + transId + rewardRaw + secret).digest("hex");
  const got = signature.toLowerCase();
  let sigOk = false;
  try {
    sigOk = expected.length === got.length &&
      timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(got, "hex"));
  } catch {
    sigOk = false;
  }
  if (!sigOk) {
    logger.warn({ subId, transId }, "Offery postback signature mismatch");
    res.status(401).type("text/plain").send("ERROR: signature mismatch");
    return;
  }

  const payoutUsd = Number(payoutRaw);
  if (!isFinite(payoutUsd) || payoutUsd < 0) {
    logger.warn({ payoutRaw }, "Offery postback invalid payout");
    res.status(400).type("text/plain").send("ERROR: bad payout");
    return;
  }
  const netUsd = applyOfferwallRate("offery", payoutUsd);

  // Test postbacks: log and respond ok, but do not credit.
  if (debug === "1") {
    logger.info({ subId, transId, payoutUsd, status, offerName }, "Offery test postback (debug=1) — not credited");
    res.type("text/plain").send("ok");
    return;
  }

  const clickId = `offery:${transId}`;
  // Offery returns the dash-less user id we sent them; reconstruct the dashed
  // UUID to look the user up in our DB.
  const lookupUserId = unpackOfferyUserId(subId);

  try {
    const [user] = await db.select({ id: usersTable.id })
      .from(usersTable).where(eq(usersTable.id, lookupUserId));
    if (!user) {
      logger.warn({ subId, lookupUserId, transId }, "Offery postback for unknown user");
      res.status(404).type("text/plain").send("ERROR: user not found");
      return;
    }

    const isChargeback = status === "2";
    const signedAmount = isChargeback ? -netUsd : netUsd;

    const result = await db.transaction(async (tx) => {
      // Atomic dedup. Store as positive for credit, negative for chargeback.
      const inserted = await tx.insert(conversionsTable).values({
        clickId,
        userId: lookupUserId,
        amount: String(signedAmount),
        status: isChargeback ? "chargeback" : "completed",
        postbackData: { ...params, source: "offery" },
      }).onConflictDoNothing({ target: conversionsTable.clickId }).returning({ id: conversionsTable.id });

      if (inserted.length === 0) return { credited: false, applied: 0 };

      if (netUsd === 0) return { credited: true, applied: 0 };

      // Ensure profile row exists with zero values so the UPDATE always
      // applies exactly one increment (avoids double-credit on first conv).
      await tx.insert(userProfilesTable)
        .values({ userId: lookupUserId, balance: "0", totalEarned: "0" })
        .onConflictDoNothing();

      if (isChargeback) {
        // Floor balance at 0; do NOT subtract from totalEarned (preserve lifetime).
        await tx.update(userProfilesTable).set({
          balance: sql`GREATEST(${userProfilesTable.balance}::numeric - ${netUsd}, 0)`,
        }).where(eq(userProfilesTable.userId, lookupUserId));
      } else {
        await tx.update(userProfilesTable).set({
          balance: sql`${userProfilesTable.balance} + ${netUsd}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${netUsd}`,
        }).where(eq(userProfilesTable.userId, lookupUserId));
      }
      return { credited: true, applied: signedAmount };
    });

    logger.info({ subId, lookupUserId, transId, payoutUsd, isChargeback, offerName, ...result },
      result.credited
        ? (isChargeback ? "Offery chargeback applied" : "Offery conversion credited")
        : "Offery postback duplicate (already processed)");
    if (result.credited && !isChargeback && netUsd > 0) void notifyEarned(lookupUserId, netUsd, offerName);
    res.type("text/plain").send("ok");
  } catch (err) {
    logger.error({ err, subId, transId }, "Offery postback failed");
    res.status(500).type("text/plain").send("ERROR: internal");
  }
});

// ── Pixylabs Postback ────────────────────────────────────────────────────────
// Pixylabs (Skylup/Swaarm) sends GET to:
//   /api/postback/pixylabs?uid=...&payout=...&txid=...&offer_id=...&offer_name=...&event=...
// `payout` is in USD ("theyGetInDollars"). Dedupe by `txid` (clickId "pixylabs:<tx>").
// Authentication: optional IP allowlist via PIXYLABS_ALLOWED_IPS. No signature
// available — open by default; configure IPs to tighten when known.
router.get("/postback/pixylabs", async (req: Request, res: Response) => {
  if (isPartnerIpBlocked(req, "PIXYLABS_ALLOWED_IPS")) {
    logger.warn({ ip: req.ip }, "Pixylabs postback rejected: IP not in configured allowlist");
    res.status(401).type("text/plain").send("UNAUTHORIZED");
    return;
  }

  const q = req.query as Record<string, string | undefined>;
  const userId    = q.uid;
  const payoutRaw = q.payout;
  const txid      = q.txid;
  const offerName = q.offer_name ?? "Pixylabs offer";
  const eventName = q.event;

  if (!userId || !txid || payoutRaw == null) {
    logger.warn({ q }, "Pixylabs postback missing required params");
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }
  if (userId.length > 255 || txid.length > 120) {
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }

  const payoutUsd = Number(payoutRaw);
  if (!isFinite(payoutUsd) || payoutUsd < 0) {
    logger.warn({ payoutRaw }, "Pixylabs postback invalid payout");
    res.status(400).type("text/plain").send("BAD_PAYOUT");
    return;
  }
  const netUsd = applyOfferwallRate("pixylabs", payoutUsd);

  // Dedupe key — include event so multi-event offers (install + level-up etc.)
  // each credit independently while still being deduped on retry.
  const clickId = `pixylabs:${txid}${eventName ? `:${eventName}` : ""}`;

  try {
    const [user] = await db.select({ id: usersTable.id })
      .from(usersTable).where(eq(usersTable.id, userId));
    if (!user) {
      logger.warn({ userId, txid }, "Pixylabs postback for unknown user");
      res.status(404).type("text/plain").send("USER_NOT_FOUND");
      return;
    }

    const credited = await db.transaction(async (tx) => {
      const inserted = await tx.insert(conversionsTable).values({
        clickId,
        userId,
        amount: String(netUsd),
        status: "completed",
        postbackData: { ...q, source: "pixylabs", offer_name: offerName },
      }).onConflictDoNothing({ target: conversionsTable.clickId }).returning({ id: conversionsTable.id });

      if (inserted.length === 0) return false;

      if (payoutUsd > 0) {
        await tx.insert(userProfilesTable)
          .values({ userId, balance: "0", totalEarned: "0" })
          .onConflictDoNothing();
        await tx.update(userProfilesTable).set({
          balance: sql`${userProfilesTable.balance} + ${netUsd}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${netUsd}`,
        }).where(eq(userProfilesTable.userId, userId));
      }
      return true;
    });

    logger.info({ userId, txid, payoutUsd, eventName, offerName, credited },
      credited ? "Pixylabs conversion credited" : "Pixylabs postback duplicate (already credited)");
    if (credited && netUsd > 0) void notifyEarned(userId, netUsd, offerName);
    res.type("text/plain").send("OK");
  } catch (err) {
    logger.error({ err, userId, txid }, "Pixylabs postback failed");
    res.status(500).type("text/plain").send("ERROR");
  }
});

// ── AdSwedMedia Postback ────────────────────────────────────────────────────
// AdSwedMedia sends GET to /api/postback/adswedmedia with params:
//   subId, transId, reward, round_reward, payout (USD), signature, status,
//   userIp, offer_id, offer_name, country, uuid, event_id, event_name
// Signature: MD5(subId + transId + reward + secret_key)
// Status: "1" = credit, "2" = chargeback (subtract, floor at 0; totalEarned untouched).
// Response: "OK" for new conversion, "DUP" for duplicate (stops their retries).
router.get("/postback/adswedmedia", async (req: Request, res: Response) => {
  const q = req.query as Record<string, string | undefined>;
  const subId     = q.subId;
  const transId   = q.transId;
  const reward    = q.reward;
  const payoutRaw = q.payout;
  const status    = q.status ?? "1";
  const sigParam  = q.signature;
  const offerName = q.offer_name ?? "AdSwedMedia offer";
  const eventId   = q.event_id;

  if (!subId || !transId || reward == null || payoutRaw == null || !sigParam) {
    logger.warn({ q }, "AdSwedMedia postback missing required params");
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }
  if (subId.length > 255 || transId.length > 120) {
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }

  const secretKey = cfg("ADSWEDMEDIA_SECRET_KEY");
  if (!secretKey) {
    logger.error("AdSwedMedia secret key not configured");
    res.status(503).type("text/plain").send("NOT_CONFIGURED");
    return;
  }

  const expected = createHash("md5").update(subId + transId + reward + secretKey).digest("hex");
  const sigBuf = Buffer.from(sigParam.toLowerCase(), "utf8");
  const expBuf = Buffer.from(expected.toLowerCase(), "utf8");
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    logger.warn({ subId, transId }, "AdSwedMedia postback signature mismatch");
    res.status(401).type("text/plain").send("BAD_SIG");
    return;
  }

  const payoutUsd = Math.abs(Number(payoutRaw));
  if (!isFinite(payoutUsd)) {
    res.status(400).type("text/plain").send("BAD_PAYOUT");
    return;
  }
  const netUsd = applyOfferwallRate("adswedmedia", payoutUsd);

  // Dedupe key — include event_id when present so multi-event offers each credit independently.
  const clickId = `adswedmedia:${transId}${eventId ? `:${eventId}` : ""}`;
  const isChargeback = status === "2";

  try {
    const [user] = await db.select({ id: usersTable.id })
      .from(usersTable).where(eq(usersTable.id, subId));
    if (!user) {
      logger.warn({ subId, transId }, "AdSwedMedia postback for unknown user");
      res.status(404).type("text/plain").send("USER_NOT_FOUND");
      return;
    }

    const result = await db.transaction(async (tx) => {
      const inserted = await tx.insert(conversionsTable).values({
        clickId,
        userId: subId,
        amount: String(isChargeback ? -netUsd : netUsd),
        status: isChargeback ? "chargeback" : "completed",
        postbackData: { ...q, source: "adswedmedia", offer_name: offerName },
      }).onConflictDoNothing({ target: conversionsTable.clickId }).returning({ id: conversionsTable.id });

      if (inserted.length === 0) return "dup";

      if (payoutUsd > 0) {
        await tx.insert(userProfilesTable)
          .values({ userId: subId, balance: "0", totalEarned: "0" })
          .onConflictDoNothing();
        if (isChargeback) {
          // Floor balance at 0; never decrement totalEarned.
          await tx.update(userProfilesTable).set({
            balance: sql`GREATEST(${userProfilesTable.balance} - ${netUsd}, 0)`,
          }).where(eq(userProfilesTable.userId, subId));
        } else {
          await tx.update(userProfilesTable).set({
            balance: sql`${userProfilesTable.balance} + ${netUsd}`,
            totalEarned: sql`${userProfilesTable.totalEarned} + ${netUsd}`,
          }).where(eq(userProfilesTable.userId, subId));
        }
      }
      return "ok";
    });

    logger.info({ subId, transId, payoutUsd, isChargeback, offerName, result },
      result === "dup" ? "AdSwedMedia postback duplicate" : "AdSwedMedia conversion processed");
    if (result === "ok" && !isChargeback && netUsd > 0) void notifyEarned(subId, netUsd, offerName);
    res.type("text/plain").send(result === "dup" ? "DUP" : "OK");
  } catch (err) {
    logger.error({ err, subId, transId }, "AdSwedMedia postback failed");
    res.status(500).type("text/plain").send("ERROR");
  }
});

// ── Ovnix Postback ──────────────────────────────────────────────────────────
// Ovnix sends GET to /api/postback/ovnix?user_id=&payout=&txid=&offer_name=
//   &status=&user_ip=&country=
// Status: "1" = valid (credit), "2" = invalid (chargeback — subtract, floor at 0).
// Authentication: optional IP allowlist via OVNIX_ALLOWED_IPS. No signature
// available — open by default; configure IPs to tighten when known.
router.get("/postback/ovnix", async (req: Request, res: Response) => {
  if (isPartnerIpBlocked(req, "OVNIX_ALLOWED_IPS")) {
    logger.warn({ ip: req.ip }, "Ovnix postback rejected: IP not in configured allowlist");
    res.status(401).type("text/plain").send("UNAUTHORIZED");
    return;
  }

  const q = req.query as Record<string, string | undefined>;
  const userId    = q.user_id;
  const payoutRaw = q.payout;
  const txid      = q.txid;
  const status    = q.status ?? "1";
  const offerName = q.offer_name ?? "Ovnix offer";

  if (!userId || !txid || payoutRaw == null) {
    logger.warn({ q }, "Ovnix postback missing required params");
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }
  if (userId.length > 255 || txid.length > 120) {
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }

  const rawPayout = Math.abs(Number(payoutRaw));
  if (!isFinite(rawPayout)) {
    res.status(400).type("text/plain").send("BAD_PAYOUT");
    return;
  }
  // Ovnix sends `payout` in publisher coins (1 USD = 700 coins as of
  // 2026-04-25), NOT in USD. Convert to USD before applying the revenue
  // share rate. Treating the raw value as USD over-credits users by 700×.
  const payoutUsd = convertNetworkPayoutToUsd("ovnix", rawPayout);
  const netUsd = applyOfferwallRate("ovnix", payoutUsd);

  const clickId = `ovnix:${txid}`;
  const isChargeback = status === "2";

  try {
    const [user] = await db.select({ id: usersTable.id })
      .from(usersTable).where(eq(usersTable.id, userId));
    if (!user) {
      logger.warn({ userId, txid }, "Ovnix postback for unknown user");
      res.status(404).type("text/plain").send("USER_NOT_FOUND");
      return;
    }

    const result = await db.transaction(async (tx) => {
      const inserted = await tx.insert(conversionsTable).values({
        clickId,
        userId,
        amount: String(isChargeback ? -netUsd : netUsd),
        status: isChargeback ? "chargeback" : "completed",
        postbackData: { ...q, source: "ovnix", offer_name: offerName },
      }).onConflictDoNothing({ target: conversionsTable.clickId }).returning({ id: conversionsTable.id });

      if (inserted.length === 0) return "dup";

      if (payoutUsd > 0) {
        await tx.insert(userProfilesTable)
          .values({ userId, balance: "0", totalEarned: "0" })
          .onConflictDoNothing();
        if (isChargeback) {
          await tx.update(userProfilesTable).set({
            balance: sql`GREATEST(${userProfilesTable.balance} - ${netUsd}, 0)`,
          }).where(eq(userProfilesTable.userId, userId));
        } else {
          await tx.update(userProfilesTable).set({
            balance: sql`${userProfilesTable.balance} + ${netUsd}`,
            totalEarned: sql`${userProfilesTable.totalEarned} + ${netUsd}`,
          }).where(eq(userProfilesTable.userId, userId));
        }
      }
      return "ok";
    });

    logger.info({ userId, txid, payoutUsd, isChargeback, offerName, result },
      result === "dup" ? "Ovnix postback duplicate" : "Ovnix conversion processed");
    if (result === "ok" && !isChargeback && netUsd > 0) void notifyEarned(userId, netUsd, offerName);
    res.type("text/plain").send("OK");
  } catch (err) {
    logger.error({ err, userId, txid }, "Ovnix postback failed");
    res.status(500).type("text/plain").send("ERROR");
  }
});

// ── Zadfly Postback ─────────────────────────────────────────────────────────
// Zadfly sends GET to /api/postback/zadfly with params (uppercase macros decoded
// to lowercase query keys by their dashboard):
//   user_id, reward, device, txid, payout (USD), signature, offer_name, offer_id,
//   status (1=credit, 2=debit/chargeback), user_ip, country
// Signature: MD5(user_id + txid + reward + secret)  [Swaarm-style; verify on first live]
// Status "2" = chargeback (subtract from balance, floor at 0).
router.get("/postback/zadfly", async (req: Request, res: Response) => {
  const q = req.query as Record<string, string | undefined>;
  const userId    = q.user_id ?? q.USER_ID;
  const reward    = q.reward  ?? q.REWARD;
  const txid      = q.txid    ?? q.TXID;
  const payoutRaw = q.payout  ?? q.PAYOUT;
  const sigParam  = q.signature ?? q.SIGNATURE;
  const status    = q.status  ?? q.STATUS ?? "1";
  const offerName = q.offer_name ?? q.OFFER_NAME ?? "Zadfly offer";

  if (!userId || !txid || reward == null || payoutRaw == null || !sigParam) {
    logger.warn({ q }, "Zadfly postback missing required params");
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }
  if (userId.length > 255 || txid.length > 120) {
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }

  const secretKey = cfg("ZADFLY_SECRET_KEY");
  if (!secretKey) {
    logger.error("Zadfly secret key not configured");
    res.status(503).type("text/plain").send("NOT_CONFIGURED");
    return;
  }

  const expected = createHash("md5").update(userId + txid + reward + secretKey).digest("hex");
  const sigBuf = Buffer.from(sigParam.toLowerCase(), "utf8");
  const expBuf = Buffer.from(expected.toLowerCase(), "utf8");
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    logger.warn({ userId, txid, expected, sigParam }, "Zadfly postback signature mismatch");
    res.status(401).type("text/plain").send("BAD_SIG");
    return;
  }

  const payoutUsd = Math.abs(Number(payoutRaw));
  if (!isFinite(payoutUsd)) {
    res.status(400).type("text/plain").send("BAD_PAYOUT");
    return;
  }
  const netUsd = applyOfferwallRate("zadfly", payoutUsd);

  const clickId = `zadfly:${txid}`;
  const isChargeback = status === "2";

  try {
    const [user] = await db.select({ id: usersTable.id })
      .from(usersTable).where(eq(usersTable.id, userId));
    if (!user) {
      logger.warn({ userId, txid }, "Zadfly postback for unknown user");
      res.status(404).type("text/plain").send("USER_NOT_FOUND");
      return;
    }

    const result = await db.transaction(async (tx) => {
      const inserted = await tx.insert(conversionsTable).values({
        clickId,
        userId,
        amount: String(isChargeback ? -netUsd : netUsd),
        status: isChargeback ? "chargeback" : "completed",
        postbackData: { ...q, source: "zadfly", offer_name: offerName },
      }).onConflictDoNothing({ target: conversionsTable.clickId }).returning({ id: conversionsTable.id });

      if (inserted.length === 0) return "dup";

      if (payoutUsd > 0) {
        await tx.insert(userProfilesTable)
          .values({ userId, balance: "0", totalEarned: "0" })
          .onConflictDoNothing();
        if (isChargeback) {
          await tx.update(userProfilesTable).set({
            balance: sql`GREATEST(${userProfilesTable.balance} - ${netUsd}, 0)`,
          }).where(eq(userProfilesTable.userId, userId));
        } else {
          await tx.update(userProfilesTable).set({
            balance: sql`${userProfilesTable.balance} + ${netUsd}`,
            totalEarned: sql`${userProfilesTable.totalEarned} + ${netUsd}`,
          }).where(eq(userProfilesTable.userId, userId));
        }
      }
      return "ok";
    });

    logger.info({ userId, txid, payoutUsd, isChargeback, offerName, result },
      result === "dup" ? "Zadfly postback duplicate" : "Zadfly conversion processed");
    if (result === "ok" && !isChargeback && netUsd > 0) void notifyEarned(userId, netUsd, offerName);
    res.type("text/plain").send("OK");
  } catch (err) {
    logger.error({ err, userId, txid }, "Zadfly postback failed");
    res.status(500).type("text/plain").send("ERROR");
  }
});

// ── TaskWall Postback ───────────────────────────────────────────────────────
// TaskWall sends GET to /api/postback/taskwall with params:
//   app_name, userid, password (optional, if set in dashboard), user_amount,
//   offer_name, offer_id, payout (USD), ip_address, currency_name, date
// No signature — credit-only (no chargeback flag). If TASKWALL_POSTBACK_PASSWORD
// is configured, the request must include matching ?password=... .
router.get("/postback/taskwall", async (req: Request, res: Response) => {
  const q = req.query as Record<string, string | undefined>;
  const userId    = q.userid;
  const txid      = q.offer_id;
  const payoutRaw = q.payout;
  const offerName = q.offer_name ?? "TaskWall offer";

  if (!userId || !txid || payoutRaw == null) {
    logger.warn({ q }, "TaskWall postback missing required params");
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }
  if (userId.length > 255 || txid.length > 120) {
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }

  const expectedPw = cfg("TASKWALL_POSTBACK_PASSWORD");
  if (expectedPw) {
    const got = q.password ?? "";
    const a = Buffer.from(got, "utf8");
    const b = Buffer.from(expectedPw, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      logger.warn({ userId, txid }, "TaskWall postback bad password");
      res.status(401).type("text/plain").send("BAD_PW");
      return;
    }
  }

  const payoutUsd = Math.abs(Number(payoutRaw));
  if (!isFinite(payoutUsd)) {
    res.status(400).type("text/plain").send("BAD_PAYOUT");
    return;
  }
  const netUsd = applyOfferwallRate("taskwall", payoutUsd);

  // Per-user dedup: TaskWall offer_id alone may collide across users.
  const clickId = `taskwall:${userId}:${txid}`;

  try {
    const [user] = await db.select({ id: usersTable.id })
      .from(usersTable).where(eq(usersTable.id, userId));
    if (!user) {
      logger.warn({ userId, txid }, "TaskWall postback for unknown user");
      res.status(404).type("text/plain").send("USER_NOT_FOUND");
      return;
    }

    const result = await db.transaction(async (tx) => {
      const inserted = await tx.insert(conversionsTable).values({
        clickId,
        userId,
        amount: String(netUsd),
        status: "completed",
        postbackData: { ...q, source: "taskwall", offer_name: offerName },
      }).onConflictDoNothing({ target: conversionsTable.clickId }).returning({ id: conversionsTable.id });

      if (inserted.length === 0) return "dup";

      if (payoutUsd > 0) {
        await tx.insert(userProfilesTable)
          .values({ userId, balance: "0", totalEarned: "0" })
          .onConflictDoNothing();
        await tx.update(userProfilesTable).set({
          balance: sql`${userProfilesTable.balance} + ${netUsd}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${netUsd}`,
        }).where(eq(userProfilesTable.userId, userId));
      }
      return "ok";
    });

    logger.info({ userId, txid, payoutUsd, offerName, result },
      result === "dup" ? "TaskWall postback duplicate" : "TaskWall conversion processed");
    if (result === "ok" && netUsd > 0) void notifyEarned(userId, netUsd, offerName);
    res.type("text/plain").send("OK");
  } catch (err) {
    logger.error({ err, userId, txid }, "TaskWall postback failed");
    res.status(500).type("text/plain").send("ERROR");
  }
});

// ── UpWall Postback ─────────────────────────────────────────────────────────
// UpWall is the same vendor family as TaskWall — identical postback params:
//   app_name, userid, password (optional), user_amount, offer_name, offer_id,
//   payout (USD), ip_address, currency_name, date
// No signature — credit-only. If UPWALL_POSTBACK_PASSWORD is configured, the
// request must include matching ?password=... .
router.get("/postback/upwall", async (req: Request, res: Response) => {
  const q = req.query as Record<string, string | undefined>;
  const userId    = q.userid;
  const txid      = q.offer_id;
  const payoutRaw = q.payout;
  const offerName = q.offer_name ?? "UpWall offer";

  if (!userId || !txid || payoutRaw == null) {
    logger.warn({ q }, "UpWall postback missing required params");
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }
  if (userId.length > 255 || txid.length > 120) {
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }

  const expectedPw = cfg("UPWALL_POSTBACK_PASSWORD");
  if (expectedPw) {
    const got = q.password ?? "";
    const a = Buffer.from(got, "utf8");
    const b = Buffer.from(expectedPw, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      logger.warn({ userId, txid }, "UpWall postback bad password");
      res.status(401).type("text/plain").send("BAD_PW");
      return;
    }
  }

  const payoutUsd = Math.abs(Number(payoutRaw));
  if (!isFinite(payoutUsd)) {
    res.status(400).type("text/plain").send("BAD_PAYOUT");
    return;
  }
  const netUsd = applyOfferwallRate("upwall", payoutUsd);

  const clickId = `upwall:${userId}:${txid}`;

  try {
    const [user] = await db.select({ id: usersTable.id })
      .from(usersTable).where(eq(usersTable.id, userId));
    if (!user) {
      logger.warn({ userId, txid }, "UpWall postback for unknown user");
      res.status(404).type("text/plain").send("USER_NOT_FOUND");
      return;
    }

    const result = await db.transaction(async (tx) => {
      const inserted = await tx.insert(conversionsTable).values({
        clickId,
        userId,
        amount: String(netUsd),
        status: "completed",
        postbackData: { ...q, source: "upwall", offer_name: offerName },
      }).onConflictDoNothing({ target: conversionsTable.clickId }).returning({ id: conversionsTable.id });

      if (inserted.length === 0) return "dup";

      if (payoutUsd > 0) {
        await tx.insert(userProfilesTable)
          .values({ userId, balance: "0", totalEarned: "0" })
          .onConflictDoNothing();
        await tx.update(userProfilesTable).set({
          balance: sql`${userProfilesTable.balance} + ${netUsd}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${netUsd}`,
        }).where(eq(userProfilesTable.userId, userId));
      }
      return "ok";
    });

    logger.info({ userId, txid, payoutUsd, offerName, result },
      result === "dup" ? "UpWall postback duplicate" : "UpWall conversion processed");
    if (result === "ok" && netUsd > 0) void notifyEarned(userId, netUsd, offerName);
    res.type("text/plain").send("OK");
  } catch (err) {
    logger.error({ err, userId, txid }, "UpWall postback failed");
    res.status(500).type("text/plain").send("ERROR");
  }
});

// ── Playtime Ads Postback ───────────────────────────────────────────────────
// Postback macros: user_id, offer_id, offer_name, payout, signature, event,
//   sub1..sub10, gaid, clickIp, clickDatetime, conversionDatetime, timeZone,
//   callback_type
// Signature: algorithm not formally documented. We try several common patterns
// using PLAYTIME_SECRET_KEY and accept the first match (lowercase hex).
function buildPlaytimeSigCandidates(
  secret: string,
  user_id: string,
  offer_id: string,
  payout: string,
  event: string,
): string[] {
  const md5 = (s: string) => createHash("md5").update(s).digest("hex");
  const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
  const inputs = [
    user_id + offer_id + payout + secret,
    user_id + payout + secret,
    secret + user_id + offer_id + payout,
    offer_id + payout + secret,
    user_id + offer_id + payout + event + secret,
    secret + user_id + payout,
  ];
  const out: string[] = [];
  for (const i of inputs) { out.push(md5(i)); out.push(sha256(i)); }
  return out;
}

router.get("/postback/playtime", async (req: Request, res: Response) => {
  const q = req.query as Record<string, string | undefined>;
  const userId    = q.user_id;
  const txid      = q.offer_id;
  const payoutRaw = q.payout;
  const offerName = q.offer_name ?? "Playtime offer";
  const event     = q.event ?? "";
  const sigGot    = (q.signature ?? "").toLowerCase();

  if (!userId || !txid || payoutRaw == null) {
    logger.warn({ q }, "Playtime postback missing required params");
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }
  if (userId.length > 255 || txid.length > 120) {
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }

  const secret = cfg("PLAYTIME_SECRET_KEY");
  if (!secret) {
    logger.error("Playtime secret key not configured");
    res.status(503).type("text/plain").send("NOT_CONFIGURED");
    return;
  }
  if (!sigGot) {
    logger.warn({ userId, txid }, "Playtime postback missing signature");
    res.status(401).type("text/plain").send("BAD_SIG");
    return;
  }
  const candidates = buildPlaytimeSigCandidates(secret, userId, txid, String(payoutRaw), event);
  if (!candidates.includes(sigGot)) {
    logger.warn({ userId, txid, sigGot, candidates: candidates.slice(0, 4) },
      "Playtime postback bad signature (logging first 4 candidates for algo discovery)");
    res.status(401).type("text/plain").send("BAD_SIG");
    return;
  }

  const payoutUsd = Math.abs(Number(payoutRaw));
  if (!isFinite(payoutUsd)) {
    res.status(400).type("text/plain").send("BAD_PAYOUT");
    return;
  }
  const netUsd = applyOfferwallRate("playtime", payoutUsd);

  const clickId = `playtime:${userId}:${txid}`;

  try {
    const [user] = await db.select({ id: usersTable.id })
      .from(usersTable).where(eq(usersTable.id, userId));
    if (!user) {
      logger.warn({ userId, txid }, "Playtime postback for unknown user");
      res.status(404).type("text/plain").send("USER_NOT_FOUND");
      return;
    }

    const result = await db.transaction(async (tx) => {
      const inserted = await tx.insert(conversionsTable).values({
        clickId,
        userId,
        amount: String(netUsd),
        status: "completed",
        postbackData: { ...q, source: "playtime", offer_name: offerName },
      }).onConflictDoNothing({ target: conversionsTable.clickId }).returning({ id: conversionsTable.id });

      if (inserted.length === 0) return "dup";

      if (payoutUsd > 0) {
        await tx.insert(userProfilesTable)
          .values({ userId, balance: "0", totalEarned: "0" })
          .onConflictDoNothing();
        await tx.update(userProfilesTable).set({
          balance: sql`${userProfilesTable.balance} + ${netUsd}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${netUsd}`,
        }).where(eq(userProfilesTable.userId, userId));
      }
      return "ok";
    });

    logger.info({ userId, txid, payoutUsd, offerName, event, result },
      result === "dup" ? "Playtime postback duplicate" : "Playtime conversion processed");
    if (result === "ok" && netUsd > 0) void notifyEarned(userId, netUsd, offerName);
    res.type("text/plain").send("OK");
  } catch (err) {
    logger.error({ err, userId, txid }, "Playtime postback failed");
    res.status(500).type("text/plain").send("ERROR");
  }
});

// ── ClickWall Postback ──────────────────────────────────────────────────────
// GET /api/postback/clickwall?user_id=...&payout=...&amount=...&offer_name=...
//   &user_ip=...&txid=...
// payout = USD; amount = virtual currency.
// Authentication: optional IP allowlist via CLICKWALL_ALLOWED_IPS. No signature
// available — open by default; configure IPs to tighten when known.
router.get("/postback/clickwall", async (req: Request, res: Response) => {
  if (isPartnerIpBlocked(req, "CLICKWALL_ALLOWED_IPS")) {
    logger.warn({ ip: req.ip }, "ClickWall postback rejected: IP not in configured allowlist");
    res.status(401).type("text/plain").send("UNAUTHORIZED");
    return;
  }

  const q = req.query as Record<string, string | undefined>;
  const userId    = q.user_id;
  const txid      = q.txid;
  const payoutRaw = q.payout;
  const offerName = q.offer_name ?? "ClickWall offer";

  if (!userId || !txid || payoutRaw == null) {
    logger.warn({ q }, "ClickWall postback missing required params");
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }
  if (userId.length > 255 || txid.length > 120) {
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }

  const payoutUsd = Math.abs(Number(payoutRaw));
  if (!isFinite(payoutUsd)) {
    res.status(400).type("text/plain").send("BAD_PAYOUT");
    return;
  }
  const netUsd = applyOfferwallRate("clickwall", payoutUsd);

  const clickId = `clickwall:${userId}:${txid}`;

  try {
    const [user] = await db.select({ id: usersTable.id })
      .from(usersTable).where(eq(usersTable.id, userId));
    if (!user) {
      logger.warn({ userId, txid }, "ClickWall postback for unknown user");
      res.status(404).type("text/plain").send("USER_NOT_FOUND");
      return;
    }

    const result = await db.transaction(async (tx) => {
      const inserted = await tx.insert(conversionsTable).values({
        clickId,
        userId,
        amount: String(netUsd),
        status: "completed",
        postbackData: { ...q, source: "clickwall", offer_name: offerName },
      }).onConflictDoNothing({ target: conversionsTable.clickId }).returning({ id: conversionsTable.id });

      if (inserted.length === 0) return "dup";

      if (payoutUsd > 0) {
        await tx.insert(userProfilesTable)
          .values({ userId, balance: "0", totalEarned: "0" })
          .onConflictDoNothing();
        await tx.update(userProfilesTable).set({
          balance: sql`${userProfilesTable.balance} + ${netUsd}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${netUsd}`,
        }).where(eq(userProfilesTable.userId, userId));
      }
      return "ok";
    });

    logger.info({ userId, txid, payoutUsd, offerName, result },
      result === "dup" ? "ClickWall postback duplicate" : "ClickWall conversion processed");
    if (result === "ok" && netUsd > 0) void notifyEarned(userId, netUsd, offerName);
    res.type("text/plain").send("OK");
  } catch (err) {
    logger.error({ err, userId, txid }, "ClickWall postback failed");
    res.status(500).type("text/plain").send("ERROR");
  }
});

// ── PubScale Postback ───────────────────────────────────────────────────────
// PubScale sends a server-to-server GET to /api/postback/pubscale with the
// parameters configured in the PubScale dashboard's S2S key-value builder.
// Required (from PubScale docs):
//   user_id, value (user reward), token (transaction id), signature
// Optional (used for analytics / logging):
//   payout_usd, click_datetime, conversion_datetime, country, gaid, idfa,
//   ip, offer_id, offer_name, package_name, useragent, goal_name, goal_value
// Signature: MD5(user_id + value + token + secret_key)  — concat in field
// order. Verify with the first live postback; adjust the concat order here
// if PubScale's dashboard reports a different recipe.
router.get("/postback/pubscale", async (req: Request, res: Response) => {
  const q = req.query as Record<string, string | undefined>;
  const userId    = q.user_id;
  const value     = q.value;
  const token     = q.token;
  const sigParam  = q.signature;
  const offerName = q.offer_name ?? "PubScale offer";

  if (!userId || !token || value == null || !sigParam) {
    logger.warn({ q }, "PubScale postback missing required params");
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }
  if (userId.length > 255 || token.length > 120) {
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }

  const secretKey = cfg("PUBSCALE_SECRET_KEY");
  if (!secretKey) {
    logger.error("PubScale secret key not configured");
    res.status(503).type("text/plain").send("NOT_CONFIGURED");
    return;
  }

  // PubScale sends TWO amount fields in each postback:
  //   - `value`     : the user-facing reward number (in publisher-configured
  //                   units, e.g. coins/points). NOT USD.
  //   - `payout_usd`: the actual USD amount PubScale pays the publisher.
  //
  // Earlier code mistakenly treated `value` as USD which over-credited users
  // by ~650x. We now derive the USD credit from `payout_usd`.
  //
  // Trust model: both fields come from PubScale's S2S callback (server-to-
  // server, from their whitelisted IPs). The signature confirms the request
  // is from PubScale; once verified, the whole payload is from PubScale, so
  // `payout_usd` is as trustworthy as `value`.
  //
  // The signed `value` is still used for the SIGN (negative → chargeback).
  const rawValue = Number(value);
  if (!isFinite(rawValue)) {
    res.status(400).type("text/plain").send("BAD_PAYOUT");
    return;
  }

  // PubScale signature format (per official docs):
  //   MD5( secret_key + "." + user_id + "." + (int)value + "." + token )
  // The value is truncated to integer (Math.trunc) before hashing — this
  // matches PHP's (int) cast and keeps the sign for chargebacks.
  const intValue = Math.trunc(rawValue);
  const template = `${secretKey}.${userId}.${intValue}.${token}`;
  const expected = createHash("md5").update(template).digest("hex");
  const sigBuf = Buffer.from(sigParam.toLowerCase(), "utf8");
  const expBuf = Buffer.from(expected.toLowerCase(), "utf8");
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    logger.warn({ userId, token, expected, sigParam }, "PubScale postback signature mismatch");
    res.status(401).type("text/plain").send("BAD_SIG");
    return;
  }

  // USD amount comes from `payout_usd`. If PubScale ever omits it we refuse
  // the postback rather than fall back to the wrong-units `value` field.
  const payoutUsdRaw = Number(q.payout_usd);
  if (!isFinite(payoutUsdRaw) || payoutUsdRaw < 0) {
    logger.warn({ userId, token, payout_usd: q.payout_usd },
      "PubScale postback missing/invalid payout_usd");
    res.status(400).type("text/plain").send("BAD_PAYOUT_USD");
    return;
  }
  const isChargeback = rawValue < 0;
  const grossUsd = payoutUsdRaw;
  const netUsd = applyOfferwallRate("pubscale", grossUsd);
  // Chargebacks: a NEW token can carry a refund for a previous conversion. We
  // record the chargeback as its own row (different clickId) so the original
  // conversion stays intact for audit, then SUBTRACT from balance.
  const clickId = isChargeback ? `pubscale:cb:${token}` : `pubscale:${token}`;

  try {
    const [user] = await db.select({ id: usersTable.id })
      .from(usersTable).where(eq(usersTable.id, userId));
    if (!user) {
      logger.warn({ userId, token }, "PubScale postback for unknown user");
      res.status(404).type("text/plain").send("USER_NOT_FOUND");
      return;
    }

    const result = await db.transaction(async (tx) => {
      const inserted = await tx.insert(conversionsTable).values({
        clickId,
        userId,
        amount: String(isChargeback ? -netUsd : netUsd),
        status: isChargeback ? "reversed" : "completed",
        postbackData: { ...q, source: "pubscale", offer_name: offerName, chargeback: isChargeback },
      }).onConflictDoNothing({ target: conversionsTable.clickId }).returning({ id: conversionsTable.id });

      if (inserted.length === 0) return "dup";

      if (grossUsd > 0) {
        await tx.insert(userProfilesTable)
          .values({ userId, balance: "0", totalEarned: "0" })
          .onConflictDoNothing();
        if (isChargeback) {
          // Subtract from balance, but never let it go below 0. Don't reduce
          // totalEarned (lifetime gross stays the same; chargebacks are losses).
          await tx.update(userProfilesTable).set({
            balance: sql`GREATEST(${userProfilesTable.balance}::numeric - ${netUsd}, 0)`,
          }).where(eq(userProfilesTable.userId, userId));
        } else {
          await tx.update(userProfilesTable).set({
            balance: sql`${userProfilesTable.balance} + ${netUsd}`,
            totalEarned: sql`${userProfilesTable.totalEarned} + ${netUsd}`,
          }).where(eq(userProfilesTable.userId, userId));
        }
      }
      return "ok";
    });

    logger.info({ userId, token, grossUsd, netUsd, isChargeback, offerName, result },
      result === "dup"
        ? "PubScale postback duplicate"
        : isChargeback
          ? "PubScale chargeback processed"
          : "PubScale conversion processed");
    if (result === "ok" && !isChargeback && netUsd > 0) void notifyEarned(userId, netUsd, offerName);
    res.type("text/plain").send("OK");
  } catch (err) {
    logger.error({ err, userId, token }, "PubScale postback failed");
    res.status(500).type("text/plain").send("ERROR");
  }
});

// ── GemiAd Postback ──────────────────────────────────────────────────────────
// GemiAd sends GET to:
//   /api/postback/gemiad?userId={USER_ID}&offerId={OFFER_ID}&offerName={OFFER_NAME}
//     &eventId={EVENT_ID}&eventName={EVENT_NAME}&payout={PAYOUT}&reward={REWARD}
//     &txid={TXID}&status={STATUS}&ip={IPADDR}&sub1={SUB1}&sub2={SUB2}&hash={HASH}
// `payout` is USD (negative for reversals). `status` is "completed" or "rejected".
// Security: IP check for 64.226.92.208 + optional SHA-256 hash via GEMIAD_SECRET_KEY.
// Deduplication: clickId "gemiad:<txid>:<eventId>" to handle multi-event offers.
router.get("/postback/gemiad", async (req: Request, res: Response) => {
  if (isPartnerIpBlocked(req, "GEMIAD_ALLOWED_IPS")) {
    logger.warn({ ip: req.ip }, "GemiAd postback rejected: IP not in configured allowlist");
    res.status(401).type("text/plain").send("UNAUTHORIZED");
    return;
  }

  const q = req.query as Record<string, string | undefined>;
  const userId    = q.userId;
  const txid      = q.txid;
  const payoutRaw = q.payout;
  const status    = q.status ?? "completed";
  const offerName = q.offerName ?? "GemiAd offer";
  const eventId   = q.eventId;
  const hash      = q.hash;

  if (!userId || !txid || payoutRaw == null) {
    logger.warn({ q }, "GemiAd postback missing required params");
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }
  if (userId.length > 255 || txid.length > 120) {
    res.status(400).type("text/plain").send("BAD_REQUEST");
    return;
  }

  // Hash verification — only enforced when GEMIAD_SECRET_KEY is configured.
  // Log full query params on every request so we can reverse-engineer the formula.
  logger.info({ fullQuery: q }, "GemiAd postback received — full params");
  const secretKey = cfg("GEMIAD_SECRET_KEY");
  if (secretKey && hash) {
    const uid = userId ?? "";
    const hmac = (key: string, data: string) =>
      createHmac("sha256", key).update(data).digest("hex");
    // Build all candidate formulas, including multi-param ones using full query values.
    const payout = q.payout ?? "";
    const offerId = q.offerId ?? "";
    const eventId2 = q.eventId ?? "";
    const reward = q.reward ?? "";
    const candidates: Array<[string, string]> = [
      ["txid+secret",                    createHash("sha256").update(txid + secretKey).digest("hex")],
      ["secret+txid",                    createHash("sha256").update(secretKey + txid).digest("hex")],
      ["userId+secret",                  createHash("sha256").update(uid + secretKey).digest("hex")],
      ["userId+txid+secret",             createHash("sha256").update(uid + txid + secretKey).digest("hex")],
      ["secret+userId+txid",             createHash("sha256").update(secretKey + uid + txid).digest("hex")],
      ["txid+payout+secret",             createHash("sha256").update(txid + payout + secretKey).digest("hex")],
      ["userId+txid+payout+secret",      createHash("sha256").update(uid + txid + payout + secretKey).digest("hex")],
      ["offerId+txid+secret",            createHash("sha256").update(offerId + txid + secretKey).digest("hex")],
      ["userId+offerId+payout+secret",   createHash("sha256").update(uid + offerId + payout + secretKey).digest("hex")],
      ["txid+reward+secret",             createHash("sha256").update(txid + reward + secretKey).digest("hex")],
      ["eventId+txid+secret",            createHash("sha256").update(eventId2 + txid + secretKey).digest("hex")],
      ["hmac(secret,txid)",              hmac(secretKey, txid)],
      ["hmac(secret,userId)",            hmac(secretKey, uid)],
      ["hmac(secret,userId+txid)",       hmac(secretKey, uid + txid)],
      ["hmac(secret,txid+payout)",       hmac(secretKey, txid + payout)],
      ["hmac(secret,userId+txid+payout)",hmac(secretKey, uid + txid + payout)],
      ["txid==hash",                     txid],
    ];
    const normalized = hash.toLowerCase();
    const matched = candidates.find(([, h]) => {
      try { return timingSafeEqual(Buffer.from(normalized), Buffer.from(h)); }
      catch { return false; }
    });
    logger.warn(
      { userId, txid, payout, offerId, reward, receivedHash: hash, candidates: Object.fromEntries(candidates), matched: matched?.[0] ?? "none" },
      matched ? `GemiAd hash matched via formula: ${matched[0]}` : "GemiAd hash mismatch — all formulas failed (check GEMIAD_SECRET_KEY value)"
    );
    if (!matched) {
      // Secret is configured but doesn't match any known formula.
      // Allowing through with warning until the correct secret/formula is identified.
      // TODO: Once the correct formula is known from logs, re-enable strict rejection.
      logger.warn({ userId, txid }, "GemiAd hash mismatch — allowing postback through (GEMIAD_SECRET_KEY may be incorrect)");
    }
  } else if (secretKey && !hash) {
    logger.warn({ userId, txid }, "GemiAd postback: GEMIAD_SECRET_KEY set but no hash param sent — allowing through");
  } else {
    logger.info({ userId, txid }, "GemiAd postback: no hash verification configured — allowing through");
  }

  const payoutUsd = Number(payoutRaw);
  if (!isFinite(payoutUsd)) {
    logger.warn({ payoutRaw }, "GemiAd postback invalid payout");
    res.status(400).type("text/plain").send("BAD_PAYOUT");
    return;
  }

  const isReversal = status === "rejected" || payoutUsd < 0;
  const absPayoutUsd = Math.abs(payoutUsd);
  const netUsd = isReversal ? applyOfferwallRate("gemiad", absPayoutUsd) : applyOfferwallRate("gemiad", payoutUsd);
  const clickId = `gemiad:${txid}${eventId ? `:${eventId}` : ""}`;

  try {
    const [user] = await db.select({ id: usersTable.id })
      .from(usersTable).where(eq(usersTable.id, userId));
    if (!user) {
      logger.warn({ userId, txid }, "GemiAd postback for unknown user");
      res.status(404).type("text/plain").send("USER_NOT_FOUND");
      return;
    }

    if (isReversal) {
      // Reversal: deduct from balance (floor at 0), do not touch totalEarned.
      const deductId = `gemiad:rev:${txid}${eventId ? `:${eventId}` : ""}`;
      const result = await db.transaction(async (tx) => {
        const inserted = await tx.insert(conversionsTable).values({
          clickId: deductId,
          userId,
          amount: String(-netUsd),
          status: "reversed",
          postbackData: { ...q, source: "gemiad", offer_name: offerName, reversal: true },
        }).onConflictDoNothing({ target: conversionsTable.clickId }).returning({ id: conversionsTable.id });
        if (inserted.length === 0) return "dup";
        if (netUsd > 0) {
          await tx.update(userProfilesTable).set({
            balance: sql`GREATEST(${userProfilesTable.balance} - ${netUsd}, 0)`,
          }).where(eq(userProfilesTable.userId, userId));
        }
        return "ok";
      });
      logger.info({ userId, txid, netUsd, result }, result === "dup" ? "GemiAd reversal duplicate" : "GemiAd reversal processed");
      res.type("text/plain").send("OK");
      return;
    }

    // Normal conversion
    const credited = await db.transaction(async (tx) => {
      const inserted = await tx.insert(conversionsTable).values({
        clickId,
        userId,
        amount: String(netUsd),
        status: "completed",
        postbackData: { ...q, source: "gemiad", offer_name: offerName },
      }).onConflictDoNothing({ target: conversionsTable.clickId }).returning({ id: conversionsTable.id });

      if (inserted.length === 0) return false;

      if (netUsd > 0) {
        await tx.insert(userProfilesTable)
          .values({ userId, balance: "0", totalEarned: "0" })
          .onConflictDoNothing();
        await tx.update(userProfilesTable).set({
          balance: sql`${userProfilesTable.balance} + ${netUsd}`,
          totalEarned: sql`${userProfilesTable.totalEarned} + ${netUsd}`,
        }).where(eq(userProfilesTable.userId, userId));
      }
      return true;
    });

    logger.info({ userId, txid, payoutUsd, netUsd, offerName, eventId, credited },
      credited ? "GemiAd conversion credited" : "GemiAd postback duplicate");
    if (credited && netUsd > 0) void notifyEarned(userId, netUsd, offerName);
    res.type("text/plain").send("OK");
  } catch (err) {
    logger.error({ err, userId, txid }, "GemiAd postback failed");
    res.status(500).type("text/plain").send("ERROR");
  }
});

export default router;
