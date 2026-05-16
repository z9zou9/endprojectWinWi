import { db } from "@workspace/db";
import { platformSettingsTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { logger } from "./logger.js";

const KEY = "offerwall_rates";
const RELOAD_MS = 60_000;

let cache: Record<string, number> = {};
let lastLoad = 0;
let loading: Promise<void> | null = null;
// Bumped every time the cache is mutated by an authoritative writer
// (admin PUT). A reload that started before a bump must NOT clobber the
// newer value when it finally returns from the DB.
let cacheVersion = 0;

async function reload(): Promise<void> {
  const startedAtVersion = cacheVersion;
  try {
    const [row] = await db
      .select()
      .from(platformSettingsTable)
      .where(eq(platformSettingsTable.key, KEY));
    const stored = (row?.value && typeof row.value === "object" && !Array.isArray(row.value))
      ? (row.value as Record<string, unknown>)
      : {};
    const next: Record<string, number> = {};
    for (const [k, v] of Object.entries(stored)) {
      const n = Number(v);
      if (isFinite(n) && n >= 0 && n <= 100) next[k] = n;
    }
    // Discard if a newer authoritative write happened while we were loading.
    if (cacheVersion !== startedAtVersion) {
      logger.debug({ startedAtVersion, cacheVersion }, "Discarding stale offerwall rate reload");
      return;
    }
    cache = next;
    lastLoad = Date.now();
  } catch (err) {
    logger.warn({ err }, "Failed to reload offerwall rates — keeping last cached values");
  }
}

/**
 * Returns the configured payout percentage (0–100) for a given offerwall
 * network. Defaults to 100 (full payout) when not configured. Lazy-refreshes
 * the in-memory cache once per minute (non-blocking — current cached value
 * is returned synchronously, next call sees fresh data).
 */
export function getOfferwallRatePct(network: string): number {
  if (Date.now() - lastLoad > RELOAD_MS) {
    if (!loading) {
      loading = reload().finally(() => { loading = null; });
    }
  }
  const v = cache[network];
  return typeof v === "number" ? v : 100;
}

/**
 * Some networks send their postback `payout` field in their own internal
 * publisher coin/point unit rather than USD. To convert to USD we divide
 * the raw value by the network's coin-per-USD rate.
 *
 * Confirmed values:
 *   - ovnix: 1 USD = 700 coins (publisher dashboard, 2026-04-25)
 *
 * Networks not listed here are assumed to send `payout` already in USD
 * (divisor = 1). Adding a new entry here is the only change required to
 * fix a similar unit-mismatch bug on a different network.
 */
const NETWORK_PAYOUT_COINS_PER_USD: Record<string, number> = {
  ovnix: 700,
};

/**
 * Convert a raw postback `payout` value to USD using the network's coin
 * rate. For most networks this is a no-op (returns input unchanged). For
 * networks listed in NETWORK_PAYOUT_COINS_PER_USD it divides by the rate.
 *
 * This must be called BEFORE applyOfferwallRate — first convert the raw
 * value to USD, then apply the publisher revenue share percentage.
 */
export function convertNetworkPayoutToUsd(network: string, rawPayout: number): number {
  if (!isFinite(rawPayout)) return 0;
  const divisor = NETWORK_PAYOUT_COINS_PER_USD[network];
  if (!divisor || divisor <= 1) return rawPayout;
  return rawPayout / divisor;
}

/**
 * Multiply a gross USD payout by the configured network rate. Returns the
 * net USD value to credit to the user, rounded to 4 decimal places to keep
 * sub-cent precision over chained operations while avoiding float drift.
 */
export function applyOfferwallRate(network: string, grossUsd: number): number {
  if (!isFinite(grossUsd) || grossUsd <= 0) return Math.max(0, grossUsd);
  const pct = getOfferwallRatePct(network);
  if (pct >= 100) return grossUsd;
  if (pct <= 0) return 0;
  return Math.round(grossUsd * pct * 100) / 10000;
}

/**
 * Force-refresh the in-memory cache from a known-good map. Called by the
 * admin PUT handler immediately after persisting changes so postbacks see
 * the new rates without waiting for the periodic reload.
 */
export function setOfferwallRatesCache(rates: Record<string, number>): void {
  const next: Record<string, number> = {};
  for (const [k, v] of Object.entries(rates)) {
    const n = Number(v);
    if (isFinite(n) && n >= 0 && n <= 100) next[k] = n;
  }
  cache = next;
  lastLoad = Date.now();
  // Bump version so any in-flight reload() that was started before this
  // call discards its (now-stale) result instead of clobbering the cache.
  cacheVersion++;
}

/** Pre-load the cache at server start. */
export async function initOfferwallRates(): Promise<void> {
  await reload();
  logger.info({ networks: Object.keys(cache).length }, "Offerwall rate cache loaded");
}
