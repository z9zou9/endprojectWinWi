import { motion, AnimatePresence } from "framer-motion";
import { Trophy, Lock, Sparkles, Crown, Medal } from "lucide-react";
import type { UserLevelResponse } from "@/hooks/useUserLevel";
import { LEVELS } from "@/lib/levels";

type Props = {
  data: UserLevelResponse | null;
  loading?: boolean;
  levelUp?: boolean;
  variant?: "card" | "compact";
};

// Display layer: $1 = 1000 pts. Backend stores xpRequired in USD; we render in points.
function fmtPts(usd: number) {
  return Math.round(usd * 1000).toLocaleString("en-US");
}

/**
 * "Trophy Cabinet" level widget — graduated from the TrophyShelf canvas mockup.
 *
 * Visual treatment:
 *  - Featured card showcases the user's currently-equipped rank with a glowing
 *    medal, EQUIPPED badge, and inline progress to the next level.
 *  - Below it, a horizontal "shelf" of all 10 trophies; reached ones are lit
 *    with their rank colour, locked ones are silhouetted, and Level 10 is a
 *    distinct gold "Unlock AdToWall" card.
 *
 * Preserves the existing API: `data` from the `useUserLevel` hook, optional
 * `loading` skeleton, optional `levelUp` one-shot celebration burst, and a
 * `compact` variant for chip-sized rendering elsewhere in the app.
 */
export function LevelBadge({ data, loading, levelUp, variant = "card" }: Props) {
  if (loading || !data) {
    return (
      <div
        className="rounded-3xl border p-6 animate-pulse"
        style={{ background: "rgba(255,255,255,0.04)", borderColor: "rgba(255,255,255,0.08)" }}
      >
        <div className="h-16" />
      </div>
    );
  }

  const isMax = data.isMaxLevel;
  const currentColor = data.color;
  const currentGlow = data.glow;

  if (variant === "compact") {
    return (
      <div
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold"
        style={{
          background: `linear-gradient(135deg, ${currentColor}33, ${currentColor}11)`,
          border: `1px solid ${currentColor}55`,
          color: currentColor,
          boxShadow: `0 0 12px ${currentGlow}`,
        }}
      >
        <Trophy size={12} />
        Lv {data.level} · {data.name}
      </div>
    );
  }

  const legendLevel = LEVELS[LEVELS.length - 1]!;
  const ptsToLegend = Math.max(0, legendLevel.xpRequired - data.currentXp);
  const adtowallGateLevel = data.locks.adtowall.requiredLevel;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="relative overflow-hidden rounded-3xl border p-5 sm:p-6"
      style={{
        background: "linear-gradient(160deg, rgba(15,17,21,0.92) 0%, rgba(0,0,0,0.6) 100%)",
        borderColor: `${currentColor}30`,
        boxShadow: `0 8px 32px ${currentGlow}, inset 0 1px 0 rgba(255,255,255,0.06)`,
      }}
    >
      {/* Background colour wash from the active rank */}
      <div
        className="absolute top-6 left-1/2 -translate-x-1/2 w-72 h-72 rounded-full pointer-events-none"
        style={{
          backgroundColor: currentColor,
          filter: "blur(100px)",
          opacity: 0.18,
        }}
      />

      {/* Level-up celebration burst */}
      <AnimatePresence>
        {levelUp && (
          <motion.div
            key="burst"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1.05 }}
            exit={{ opacity: 0, scale: 1.2 }}
            transition={{ duration: 0.6 }}
            className="absolute inset-x-0 top-4 z-30 pointer-events-none flex items-center justify-center"
          >
            <div
              className="px-4 py-2 rounded-full font-extrabold text-sm flex items-center gap-2"
              style={{
                background: `linear-gradient(135deg, ${currentColor}, #fff)`,
                color: "#000",
                boxShadow: `0 0 32px ${currentGlow}, 0 0 64px ${currentGlow}`,
              }}
            >
              <Sparkles size={14} /> Level Up! · {data.name}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="relative z-10 text-center">
        <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight inline-flex items-center justify-center gap-2">
          <Trophy className="w-5 h-5 text-yellow-400" />
          Trophy Cabinet
        </h2>
        <p className="text-xs sm:text-sm text-white/50 mt-1 font-medium">
          {data.level} of {data.maxLevel} Trophies Earned
          {!isMax && (
            <>
              {" • "}
              <span className="text-white/70">{fmtPts(ptsToLegend)} pts</span> to Legend
            </>
          )}
        </p>
      </div>

      {/* Featured Active Card */}
      <div className="relative z-10 flex justify-center mt-4">
        <motion.div
          initial={{ scale: 0.92, y: 16, opacity: 0 }}
          animate={{ scale: 1, y: 0, opacity: 1 }}
          transition={{ type: "spring", bounce: 0.35 }}
          className="relative"
        >
          <motion.div
            animate={{ y: [-3, 3, -3] }}
            transition={{ repeat: Infinity, duration: 4, ease: "easeInOut" }}
            className="relative w-56 h-80 rounded-2xl border flex flex-col items-center justify-center overflow-hidden"
            style={{
              background: "linear-gradient(160deg, #1e293b 0%, #0f172a 100%)",
              borderColor: `${currentColor}50`,
              boxShadow: `0 20px 40px -10px ${currentGlow}, inset 0 1px 0 rgba(255,255,255,0.1)`,
            }}
          >
            {/* Inner gradient orb */}
            <div
              className="absolute inset-0 opacity-40 mix-blend-color-dodge pointer-events-none"
              style={{
                background: `radial-gradient(circle at 50% 0%, ${currentColor} 0%, transparent 60%)`,
              }}
            />

            {/* Shine sweep */}
            <motion.div
              className="absolute inset-0 pointer-events-none opacity-50"
              style={{
                background:
                  "linear-gradient(105deg, transparent 20%, rgba(255,255,255,0.4) 25%, transparent 30%)",
                backgroundSize: "200% 200%",
              }}
              animate={{ backgroundPosition: ["200% 0%", "-100% 0%"] }}
              transition={{ repeat: Infinity, duration: 3, ease: "linear", repeatDelay: 4 }}
            />

            {/* EQUIPPED / MAX pill */}
            <div className="absolute top-4 left-0 w-full flex justify-center">
              <div className="bg-black/50 backdrop-blur-md border border-white/10 px-3 py-1 rounded-full text-[10px] font-bold tracking-widest text-white/90 shadow-xl flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                {isMax ? "MAX RANK" : "EQUIPPED"}
              </div>
            </div>

            {/* Medal */}
            <div className="relative mb-6">
              <motion.div
                animate={
                  levelUp
                    ? { rotate: [0, -10, 10, -6, 6, 0], scale: [1, 1.18, 1] }
                    : { rotateY: [0, 15, -15, 0] }
                }
                transition={
                  levelUp
                    ? { duration: 0.7 }
                    : { repeat: Infinity, duration: 5, ease: "easeInOut" }
                }
                className="w-24 h-24 rounded-full flex items-center justify-center relative z-10"
                style={{
                  background: `linear-gradient(135deg, ${currentColor}, ${currentColor}40)`,
                  boxShadow: `0 0 40px ${currentGlow}, inset 0 2px 10px rgba(255,255,255,0.5)`,
                }}
              >
                <Medal className="w-12 h-12 text-white drop-shadow-md" />
              </motion.div>

              {/* Floor reflection */}
              <div className="absolute -bottom-4 left-1/2 -translate-x-1/2 w-16 h-2 bg-black/40 blur-sm rounded-full" />
            </div>

            <div className="text-center relative z-10 px-6 w-full">
              <span className="text-[10px] font-bold text-white/50 uppercase tracking-widest mb-1 block">
                Level {data.level}
              </span>
              <h3
                className="text-3xl font-black text-white mb-4 drop-shadow-lg"
                style={{ textShadow: `0 2px 10px ${currentGlow}` }}
              >
                {data.name}
              </h3>

              {/* Progress to next level */}
              {!isMax ? (
                <>
                  <div className="w-full bg-black/40 rounded-full h-1.5 overflow-hidden mb-2 shadow-inner border border-white/5">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${data.progressPercent}%` }}
                      transition={{ duration: 1, delay: 0.3, ease: "easeOut" }}
                      className="h-full rounded-full relative"
                      style={{ backgroundColor: currentColor }}
                    >
                      <div className="absolute inset-0 bg-white/20" />
                    </motion.div>
                  </div>
                  <div className="flex justify-between text-[10px] font-medium text-white/50 px-1">
                    <span>{fmtPts(data.currentXp)} pts</span>
                    <span>{data.nextLevelXp !== null ? fmtPts(data.nextLevelXp) : "—"} pts</span>
                  </div>
                </>
              ) : (
                <p className="text-[11px] text-white/60 px-2">
                  All offerwalls unlocked — top of the cabinet.
                </p>
              )}
            </div>
          </motion.div>
        </motion.div>
      </div>

      {/* Trophy shelf — horizontal scroll of all 10 ranks */}
      <div
        className="relative z-10 mt-6 flex items-center gap-3 overflow-x-auto pb-2 pt-2 px-1 -mx-1 snap-x snap-mandatory"
        style={{ scrollbarWidth: "none" }}
      >
        {LEVELS.map(L => {
          const isReached = data.level >= L.level;
          const isCurrent = data.level === L.level;
          const isLegendCard = L.level === adtowallGateLevel;

          if (isLegendCard) {
            return (
              <div
                key={L.level}
                className="snap-center shrink-0 w-28 h-36 rounded-xl relative overflow-hidden flex flex-col items-center justify-center border-2 border-yellow-500/50 bg-gradient-to-br from-yellow-900/40 to-black p-2"
                title={`${L.name} — ${fmtPts(L.xpRequired)} pts (Unlocks AdToWall)`}
              >
                <div className="absolute top-0 left-0 w-full h-full bg-yellow-500/5 pointer-events-none" />
                <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-yellow-500 text-black text-[8px] font-black px-2 py-0.5 rounded-sm shadow-lg tracking-widest uppercase whitespace-nowrap">
                  Unlock AdToWall
                </div>
                <Crown className="w-8 h-8 text-yellow-400 mb-2 mt-3 drop-shadow-[0_0_8px_rgba(250,204,21,0.6)]" />
                <div className="text-center">
                  <div className="text-[9px] font-bold text-yellow-500/70 uppercase">
                    Level {L.level}
                  </div>
                  <div className="text-sm font-black text-yellow-400">{L.name}</div>
                </div>
                {!isReached && (
                  <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px] flex items-center justify-center">
                    <Lock className="w-5 h-5 text-yellow-600/70" />
                  </div>
                )}
              </div>
            );
          }

          return (
            <motion.div
              key={L.level}
              animate={isCurrent ? { scale: [1, 1.04, 1] } : {}}
              transition={{ duration: 1.8, repeat: Infinity }}
              className={`snap-center shrink-0 w-24 h-32 rounded-xl relative flex flex-col items-center justify-center p-2 border transition-all duration-300 ${
                isCurrent
                  ? "ring-2 ring-white/25 ring-offset-2 ring-offset-[#0f1115]"
                  : ""
              }`}
              style={{
                background: isReached
                  ? `linear-gradient(145deg, ${L.color}1f, rgba(0,0,0,0.6))`
                  : "rgba(255,255,255,0.02)",
                borderColor: isReached ? `${L.color}40` : "rgba(255,255,255,0.05)",
                opacity: isReached ? 1 : 0.6,
              }}
              title={`${L.name} — ${fmtPts(L.xpRequired)} pts`}
            >
              {isReached ? (
                <>
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center mb-2 shadow-lg"
                    style={{
                      background: `linear-gradient(135deg, ${L.color}, ${L.color}60)`,
                      boxShadow: `0 0 15px ${L.glow}`,
                    }}
                  >
                    <Trophy className="w-5 h-5 text-white" />
                  </div>
                  <div className="text-center">
                    <div className="text-[8px] font-bold text-white/40 uppercase tracking-wider">
                      Level {L.level}
                    </div>
                    <div className="text-xs font-bold text-white/90">{L.name}</div>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-10 h-10 rounded-full flex items-center justify-center mb-2 bg-white/5 border border-white/5 shadow-inner">
                    <span className="text-lg font-black text-white/15">{L.level}</span>
                  </div>
                  <div className="text-center">
                    <div className="text-[8px] font-bold text-white/30 uppercase tracking-wider">
                      Locked
                    </div>
                    <div className="text-xs font-bold text-white/40">
                      {fmtPts(L.xpRequired)} pts
                    </div>
                  </div>
                  <div className="absolute top-2 right-2">
                    <Lock className="w-3 h-3 text-white/25" />
                  </div>
                </>
              )}
            </motion.div>
          );
        })}
      </div>
    </motion.div>
  );
}
