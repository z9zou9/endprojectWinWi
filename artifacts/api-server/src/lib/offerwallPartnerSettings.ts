import { db } from "@workspace/db";
import { platformSettingsTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

const KEY = "offerwall_partner_settings";

export type PartnerSetting = { isVisible: boolean; sortOrder: number };
export type PartnerSettingsMap = Record<string, PartnerSetting>;

// Authoritative partner ID list — keep in sync with buildPartners() on the
// frontend and the postback handlers in routes/offerwall.ts. Order here is the
// default display order (used when no admin sortOrder is set).
export const OFFERWALL_PARTNER_IDS = [
  "adtowall", "offery", "pixylabs", "adswedmedia", "ovnix",
  "zadfly", "taskwall", "upwall", "playtime", "clickwall",
  "pubscale", "gemiad",
] as const;

export type PartnerId = (typeof OFFERWALL_PARTNER_IDS)[number];

function coerceSetting(raw: unknown, defaultOrder: number): PartnerSetting {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { isVisible: true, sortOrder: defaultOrder };
  }
  const o = raw as Record<string, unknown>;
  const isVisible = o.isVisible === false ? false : true; // default true
  const so = Number(o.sortOrder);
  const sortOrder = isFinite(so) ? Math.round(so) : defaultOrder;
  return { isVisible, sortOrder };
}

/**
 * Load the partner settings map. Every known partner is guaranteed to be
 * present in the result with a sensible default (visible, indexed sort order)
 * so callers don't need to handle missing keys.
 */
export async function readOfferwallPartnerSettings(): Promise<PartnerSettingsMap> {
  const [row] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, KEY));
  const stored = (row?.value && typeof row.value === "object" && !Array.isArray(row.value))
    ? (row.value as Record<string, unknown>)
    : {};
  const result: PartnerSettingsMap = {};
  OFFERWALL_PARTNER_IDS.forEach((id, idx) => {
    result[id] = coerceSetting(stored[id], idx);
  });
  return result;
}

/**
 * Persist a full partner-settings map. Caller is expected to pass a complete
 * map (use readOfferwallPartnerSettings then merge changes on top).
 */
export async function writeOfferwallPartnerSettings(map: PartnerSettingsMap): Promise<void> {
  // Strip to known partners only so we never persist garbage keys.
  const clean: PartnerSettingsMap = {};
  OFFERWALL_PARTNER_IDS.forEach((id, idx) => {
    clean[id] = coerceSetting(map[id], idx);
  });
  await db
    .insert(platformSettingsTable)
    .values({ key: KEY, value: clean })
    .onConflictDoUpdate({
      target: platformSettingsTable.key,
      set: { value: clean },
    });
}
