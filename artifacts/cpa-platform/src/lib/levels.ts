// Mirror of artifacts/api-server/src/lib/userLevel.ts — these MUST stay in
// sync. The server is authoritative; this file exists only so the UI can
// render level data offline and as a fallback before the API responds.

export type LevelDef = {
  level: number;
  name: string;
  xpRequired: number;
  color: string;
  glow: string;
};

// xpRequired is in USD (matches `totalEarned`). Display layer multiplies by
// 1000 to show points. Level 10 = 0.20 USD = 200 pts (the user-visible target).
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
export const MIN_LEVEL_FOR_ADTOWALL = 10;

export type UserLevelInfo = {
  level: number;
  name: string;
  color: string;
  glow: string;
  currentXp: number;
  levelStartXp: number;
  nextLevelXp: number | null;
  xpIntoLevel: number;
  xpForNextLevel: number;
  progressPercent: number;
  isMaxLevel: boolean;
};

export function levelDef(level: number): LevelDef {
  const L = LEVELS.find(x => x.level === level);
  return L ?? LEVELS[0]!;
}
