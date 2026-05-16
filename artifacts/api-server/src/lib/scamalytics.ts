import { logger } from "./logger";
import { isPrivateIp } from "../middlewares/fraudMiddleware";

/**
 * Scamalytics IP fraud risk client.
 *
 * Calls https://api{N}.scamalytics.com/v3/{user_id}/?key={api_key}&ip={ip}
 * and normalises the response into a small, stable shape the rest of the
 * app can rely on. Endpoint subdomain (api1..api12) defaults to api11 (the
 * shard our current account lives on) and is overridable via
 * SCAMALYTICS_API_HOST so we don't have to ship a code change if our plan
 * gets re-homed on a different shard.
 *
 * Results are cached in memory per IP for CACHE_TTL_MS so we don't burn
 * lookup credits when a single user fires several requests during a session.
 * The cache is intentionally process-local — fine for a single dyno; if we
 * scale horizontally we should swap this for Redis.
 */

const API_HOST = process.env.SCAMALYTICS_API_HOST || "api11.scamalytics.com";
const USER_ID = process.env.SCAMALYTICS_USER_ID || "";
const API_KEY = process.env.SCAMALYTICS_API_KEY || "";
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const REQUEST_TIMEOUT_MS = 4000;

export type ScamalyticsRisk = "low" | "medium" | "high" | "very high" | "unknown";

export interface ScamalyticsResult {
  ip: string;
  score: number | null;          // 0-100, higher = riskier
  risk: ScamalyticsRisk;
  flags: {
    proxy: boolean;
    vpn: boolean;
    tor: boolean;
    datacenter: boolean;
    blacklisted: boolean;
  };
  countryCode: string | null;
  raw?: unknown;                 // upstream payload for debugging / admin
  source: "api" | "cache" | "skipped" | "error";
  error?: string;
}

interface CacheEntry {
  expiresAt: number;
  result: ScamalyticsResult;
}

const cache = new Map<string, CacheEntry>();

function neutralResult(ip: string, source: ScamalyticsResult["source"], error?: string): ScamalyticsResult {
  return {
    ip,
    score: null,
    risk: "unknown",
    flags: { proxy: false, vpn: false, tor: false, datacenter: false, blacklisted: false },
    countryCode: null,
    source,
    error,
  };
}

function normaliseRisk(value: unknown): ScamalyticsRisk {
  if (typeof value !== "string") return "unknown";
  const v = value.trim().toLowerCase();
  if (v === "very high" || v === "very_high") return "very high";
  if (v === "high") return "high";
  if (v === "medium") return "medium";
  if (v === "low") return "low";
  return "unknown";
}

function parseScore(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const n = parseInt(value, 10);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function truthy(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    return v === "yes" || v === "true" || v === "1";
  }
  if (typeof value === "number") return value === 1;
  return false;
}

function isConfigured(): boolean {
  return Boolean(USER_ID && API_KEY);
}

/**
 * Look up an IP against Scamalytics. Returns a "skipped" result for private
 * / missing IPs and for missing credentials; never throws — fraud checks
 * should never crash the request they're embedded in.
 */
export async function checkIp(ip: string | undefined | null): Promise<ScamalyticsResult> {
  const ipStr = (ip ?? "").trim();
  if (!ipStr || ipStr === "unknown") return neutralResult(ipStr, "skipped", "no_ip");
  if (isPrivateIp(ipStr)) return neutralResult(ipStr, "skipped", "private_ip");
  if (!isConfigured()) return neutralResult(ipStr, "skipped", "not_configured");

  const cached = cache.get(ipStr);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.result, source: "cache" };
  }

  const url = `https://${API_HOST}/${encodeURIComponent(USER_ID)}/?key=${encodeURIComponent(API_KEY)}&ip=${encodeURIComponent(ipStr)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });

    if (!res.ok) {
      logger.warn({ ip: ipStr, status: res.status }, "Scamalytics non-200 response");
      return neutralResult(ipStr, "error", `status_${res.status}`);
    }

    const json = (await res.json()) as Record<string, unknown>;
    // Scamalytics v3 nests the actual scoring under `scamalytics`, with
    // proxy / connection metadata under `external_datasources` (varies by
    // plan). We defensively read both.
    const sa = (json.scamalytics ?? {}) as Record<string, unknown>;
    const ext = (json.external_datasources ?? {}) as Record<string, unknown>;
    const ip2proxy = (ext.ip2proxy_lite ?? {}) as Record<string, unknown>;
    const firehol = (ext.firehol ?? {}) as Record<string, unknown>;

    const result: ScamalyticsResult = {
      ip: ipStr,
      score: parseScore(sa.scamalytics_score ?? sa.score ?? json.score),
      risk: normaliseRisk(sa.scamalytics_risk ?? sa.risk ?? json.risk),
      flags: {
        proxy: truthy(sa.scamalytics_proxy ?? sa.proxy ?? ip2proxy.ip2proxy_is_proxy),
        vpn: truthy(sa.scamalytics_vpn ?? sa.vpn ?? ip2proxy.ip2proxy_is_vpn),
        tor: truthy(sa.scamalytics_tor ?? sa.tor ?? ip2proxy.ip2proxy_is_tor),
        datacenter: truthy(sa.scamalytics_datacenter ?? sa.datacenter ?? ip2proxy.ip2proxy_is_dch),
        blacklisted: truthy(firehol.firehol_anonymous ?? firehol.firehol_level1),
      },
      countryCode:
        typeof json.ip_country_code === "string" ? json.ip_country_code as string :
        typeof sa.country_code === "string" ? sa.country_code as string : null,
      raw: json,
      source: "api",
    };

    cache.set(ipStr, { expiresAt: Date.now() + CACHE_TTL_MS, result });
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown";
    logger.warn({ ip: ipStr, err: message }, "Scamalytics lookup failed");
    return neutralResult(ipStr, "error", message);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * True when a result indicates the user should be blocked outright (signup
 * refused, withdrawal held). Only the most severe bucket triggers a hard
 * block to avoid false positives from corporate proxies / mobile carriers.
 *
 * Treat unconfigured / errored / skipped lookups as "do not block" so a
 * Scamalytics outage never locks legit users out.
 */
export function shouldBlock(result: ScamalyticsResult): boolean {
  if (result.source !== "api" && result.source !== "cache") return false;
  if (result.risk === "very high") return true;
  if (typeof result.score === "number" && result.score >= 75) return true;
  if (result.flags.tor) return true;
  return false;
}

/**
 * Extract the client IP for fraud-screening purposes.
 *
 * Why not use `req.ip`? With Express `trust proxy 1`, Express treats the
 * right-most hop in X-Forwarded-For as trusted infrastructure and returns the
 * LEFT-most entry as the client. An attacker can forge a header like
 * `X-Forwarded-For: 8.8.8.8` before the request reaches Replit's load balancer;
 * the LB then APPENDS the real source IP, producing `8.8.8.8, <real-ip>`, and
 * Express returns `8.8.8.8` — bypassing screening.
 *
 * For fraud paths we instead take the RIGHT-most XFF entry, which is the one
 * Replit's LB wrote itself. An attacker can prepend entries but cannot insert
 * anything to the right of our trusted proxy. When XFF is absent (local dev,
 * direct connection) we fall back to the socket peer address.
 */
/** Strip IPv4-mapped IPv6 prefix so callers always get a plain IPv4 string. */
function normalizeIp(ip: string): string {
  return ip.replace(/^::ffff:/i, "");
}

export function clientIpFrom(req: {
  headers: Record<string, unknown>;
  ip?: string | null;
  socket?: { remoteAddress?: string | null } | null;
}): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.length > 0) {
    const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return normalizeIp(last);
  }
  const socketIp = req.socket?.remoteAddress?.trim();
  if (socketIp) return normalizeIp(socketIp);
  const ip = (req.ip ?? "").trim();
  return ip.length > 0 ? normalizeIp(ip) : "unknown";
}
