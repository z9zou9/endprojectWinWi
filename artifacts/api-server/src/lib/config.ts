import { db } from "@workspace/db";
import { platformSettingsTable } from "@workspace/db/schema";
import { logger } from "./logger.js";

const SETTING_KEYS = [
  "ADSWEDMEDIA_PUBLIC_KEY",
  "ADSWEDMEDIA_SECRET_KEY",
  "ADTOWALL_WALL_ID",
  "ADTOWALL_API_KEY",
  "OFFERY_API_KEY",
  "OFFERY_SECRET_KEY",
  "OVNIX_PUBLISHER_KEY",
  "PIXYLABS_PUBLISHER_ID",
  "PIXYLABS_API_KEY",
  "PLAYTIME_APP_ID",
  "PLAYTIME_SECRET_KEY",
  "PUBSCALE_APP_ID",
  "PUBSCALE_SECRET_KEY",
  "TASKWALL_APP_ID",
  "TASKWALL_POSTBACK_PASSWORD",
  "UPWALL_APP_ID",
  "UPWALL_POSTBACK_PASSWORD",
  "ZADFLY_API_KEY",
  "ZADFLY_SECRET_KEY",
  "SCAMALYTICS_USER_ID",
  "CLICKWALL_APP_ID",
  "MMWALL_APP_ID",
  "ADTOWALL_ALLOWED_IPS",
  "PIXYLABS_ALLOWED_IPS",
  "OVNIX_ALLOWED_IPS",
  "CLICKWALL_ALLOWED_IPS",
  "GEMIAD_PLACEMENT_ID",
  "GEMIAD_SECRET_KEY",
  "GEMIAD_ALLOWED_IPS",
] as const;

export type CfgKey = (typeof SETTING_KEYS)[number];
type SettingKey = CfgKey;

const SETTING_KEY_SET = new Set<string>(SETTING_KEYS);

const store: Record<string, string> = {};

export async function loadConfig(): Promise<void> {
  try {
    const rows = await db.select().from(platformSettingsTable);
    const dbMap = new Map(rows.map(r => [r.key, r.value]));

    let seeded = 0;

    for (const key of SETTING_KEYS) {
      const dbVal = dbMap.get(key);
      // jsonb values may come back as string OR number (numeric-looking strings
      // can be coerced by some drivers) — coerce to string for consistency.
      const asStr = (dbVal === null || dbVal === undefined) ? "" : String(dbVal);
      if (asStr.length > 0) {
        store[key] = asStr;
      } else {
        const envVal = process.env[key];
        if (envVal && envVal.length > 0) {
          store[key] = envVal;
          await db.insert(platformSettingsTable)
            .values({ key, value: envVal })
            .onConflictDoUpdate({ target: platformSettingsTable.key, set: { value: envVal } });
          seeded++;
        }
      }
    }

    if (seeded > 0) {
      logger.info({ seeded }, "Seeded app settings from env vars into database");
    }

    logger.info({ loaded: Object.keys(store).length, total: SETTING_KEYS.length }, "App settings loaded from Neon");
  } catch (err) {
    logger.warn({ err }, "Failed to load settings from DB — falling back to env vars");
    for (const key of SETTING_KEYS) {
      const envVal = process.env[key];
      if (envVal) store[key] = envVal;
    }
  }
}

export function cfg(key: SettingKey): string {
  return store[key] ?? "";
}

export async function setCfg(key: string, value: string): Promise<void> {
  if (!SETTING_KEY_SET.has(key)) {
    throw new Error(`Invalid setting key: ${key}`);
  }
  await db.insert(platformSettingsTable)
    .values({ key, value })
    .onConflictDoUpdate({ target: platformSettingsTable.key, set: { value } });
  store[key] = value;
}

export function getAllSettings(): Record<string, string> {
  const result: Record<string, string> = {};
  for (const key of SETTING_KEYS) {
    result[key] = store[key] ?? "(not set)";
  }
  return result;
}

export function getSettingKeys(): readonly string[] {
  return SETTING_KEYS;
}
