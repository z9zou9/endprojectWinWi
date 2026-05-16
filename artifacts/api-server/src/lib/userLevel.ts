// Single source of truth for the user-level system.
// XP = totalEarned (lifetime USD earned across all conversions). Each level
// requires a higher cumulative XP. Level 10 unlocks premium offerwalls
// (currently AdToWall).
//
// IMPORTANT: keep this list in sync with the LEVELS array on the frontend
// (artifacts/cpa-platform/src/lib/levels.ts) — both must agree on thresholds,
// names, and colors so server gating and client display never diverge.

export type LevelDef = {
  level: number;       // 1..10
  name: string;
  xpRequired: number;  // totalEarned in USD needed to reach this level
  color: string;       // hex, used for badges/progress bars
  glow: string;        // rgba glow for animations
};

// Thresholds are stored in USD (the unit of `totalEarned`), but the platform
// displays everything to users in POINTS where $1 = 1000 points. So Level 10
// (xpRequired: 0.20 USD) corresponds to 200 points — the user-visible target.
export const LEVELS: LevelDef[] = [
  { level: 1,  name: "Newbie",   xpRequired: 0,      color: "#94a3b8", glow: "rgba(148,163,184,0.45)" }, // 0 pts
  { level: 2,  name: "Rookie",   xpRequired: 0.005,  color: "#22d3ee", glow: "rgba(34,211,238,0.45)"  }, // 5 pts
  { level: 3,  name: "Bronze",   xpRequired: 0.015,  color: "#f97316", glow: "rgba(249,115,22,0.45)"  }, // 15 pts
  { level: 4,  name: "Silver",   xpRequired: 0.030,  color: "#cbd5e1", glow: "rgba(203,213,225,0.55)" }, // 30 pts
  { level: 5,  name: "Gold",     xpRequired: 0.050,  color: "#facc15", glow: "rgba(250,204,21,0.55)"  }, // 50 pts
  { level: 6,  name: "Platinum", xpRequired: 0.075,  color: "#a3e635", glow: "rgba(163,230,53,0.50)"  }, // 75 pts
  { level: 7,  name: "Diamond",  xpRequired: 0.105,  color: "#38bdf8", glow: "rgba(56,189,248,0.55)"  }, // 105 pts
  { level: 8,  name: "Master",   xpRequired: 0.140,  color: "#a855f7", glow: "rgba(168,85,247,0.55)"  }, // 140 pts
  { level: 9,  name: "Elite",    xpRequired: 0.170,  color: "#ec4899", glow: "rgba(236,72,153,0.55)"  }, // 170 pts
  { level: 10, name: "Legend",   xpRequired: 0.200,  color: "#fbbf24", glow: "rgba(251,191,36,0.65)"  }, // 200 pts
];

export const MAX_LEVEL = 10;

// AdToWall is locked until the user reaches this level.
export const MIN_LEVEL_FOR_ADTOWALL = 10;

export type UserLevelInfo = {
  level: number;
  name: string;
  color: string;
  glow: string;
  currentXp: number;       // totalEarned
  levelStartXp: number;    // xp at the start of the current level
  nextLevelXp: number | null;  // xp needed to reach next level (null at max)
  xpIntoLevel: number;     // currentXp - levelStartXp
  xpForNextLevel: number;  // nextLevelXp - levelStartXp (0 at max)
  progressPercent: number; // 0..100 within the current level (100 at max)
  isMaxLevel: boolean;
};

export function computeLevel(totalEarnedRaw: number | string | null | undefined): UserLevelInfo {
  const totalEarned = Number(totalEarnedRaw);
  const xp = isFinite(totalEarned) && totalEarned > 0 ? totalEarned : 0;

  // Find the highest level whose xpRequired the user has met.
  let current = LEVELS[0]!;
  for (const L of LEVELS) {
    if (xp >= L.xpRequired) current = L;
    else break;
  }
  const next = LEVELS[current.level] ?? null; // LEVELS is 1-indexed by `level`, so next is at index = current.level
  const isMax = current.level >= MAX_LEVEL;

  const levelStartXp = current.xpRequired;
  const nextLevelXp = next?.xpRequired ?? null;
  const xpIntoLevel = Math.max(0, xp - levelStartXp);
  const xpForNextLevel = isMax ? 0 : Math.max(0, (nextLevelXp ?? 0) - levelStartXp);
  const progressPercent = isMax
    ? 100
    : xpForNextLevel > 0
      ? Math.min(100, (xpIntoLevel / xpForNextLevel) * 100)
      : 100;

  return {
    level: current.level,
    name: current.name,
    color: current.color,
    glow: current.glow,
    currentXp: xp,
    levelStartXp,
    nextLevelXp,
    xpIntoLevel,
    xpForNextLevel,
    progressPercent,
    isMaxLevel: isMax,
  };
}
