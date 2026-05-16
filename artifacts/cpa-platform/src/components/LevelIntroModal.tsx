import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Sparkles, ChevronRight } from "lucide-react";
import { LEVELS } from "@/lib/levels";

// ─── Sound ────────────────────────────────────────────────────────────────────
function playIntroSound() {
  try {
    const ac = new AudioContext();
    const master = ac.createGain();
    master.gain.value = 0.5;
    master.connect(ac.destination);

    const melody = [261.63, 329.63, 392.0, 523.25, 659.25];
    const delays = [0, 0.18, 0.36, 0.58, 0.82];
    const durs   = [0.45, 0.45, 0.45, 0.55, 1.4];

    melody.forEach((freq, i) => {
      const osc = ac.createOscillator();
      const env = ac.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      osc.connect(env);
      env.connect(master);
      const t = ac.currentTime + delays[i]!;
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(0.18, t + 0.04);
      env.gain.setValueAtTime(0.18, t + durs[i]! - 0.14);
      env.gain.linearRampToValueAtTime(0, t + durs[i]!);
      osc.start(t);
      osc.stop(t + durs[i]! + 0.05);

      const osc2 = ac.createOscillator();
      const env2 = ac.createGain();
      osc2.type = "sine";
      osc2.frequency.value = freq * 2.0;
      osc2.connect(env2);
      env2.connect(master);
      env2.gain.setValueAtTime(0, t);
      env2.gain.linearRampToValueAtTime(0.04, t + 0.04);
      env2.gain.linearRampToValueAtTime(0, t + durs[i]! * 0.5);
      osc2.start(t);
      osc2.stop(t + durs[i]! * 0.6);
    });

    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.008;
    const noise = ac.createBufferSource();
    const flt   = ac.createBiquadFilter();
    const nEnv  = ac.createGain();
    noise.buffer = buf;
    flt.type = "highpass";
    flt.frequency.value = 5000;
    noise.connect(flt);
    flt.connect(nEnv);
    nEnv.connect(master);
    nEnv.gain.setValueAtTime(0, ac.currentTime);
    nEnv.gain.linearRampToValueAtTime(0.3, ac.currentTime + 0.08);
    nEnv.gain.linearRampToValueAtTime(0, ac.currentTime + 1.2);
    noise.start(ac.currentTime);
    noise.stop(ac.currentTime + 2);
    setTimeout(() => ac.close(), 5000);
  } catch { /* ignore */ }
}

// ─── Star particle ────────────────────────────────────────────────────────────
function StarParticle({ angle, dist, delay, color }: { angle: number; dist: number; delay: number; color: string }) {
  const rad = (angle * Math.PI) / 180;
  return (
    <motion.div
      className="absolute rounded-full pointer-events-none"
      style={{ left: "50%", top: "50%", width: 5, height: 5, marginLeft: -2.5, marginTop: -2.5, background: color, boxShadow: `0 0 6px ${color}` }}
      initial={{ x: 0, y: 0, opacity: 0, scale: 0 }}
      animate={{ x: [0, Math.cos(rad) * dist], y: [0, Math.sin(rad) * dist], opacity: [0, 1, 0], scale: [0, 1.2, 0] }}
      transition={{ duration: 1.8, delay, repeat: Infinity, repeatDelay: 1.2, ease: "easeOut" }}
    />
  );
}

// ─── Level dot along the path ─────────────────────────────────────────────────
function LevelDot({ level, color, glow, name, active, reached, delay }: {
  level: number; color: string; glow: string; name: string; active: boolean; reached: boolean; delay: number;
}) {
  return (
    <motion.div
      className="flex flex-col items-center gap-1"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4 }}
    >
      <motion.div
        className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold relative"
        style={{
          background: reached ? `linear-gradient(135deg, ${color}55, ${color}22)` : "rgba(255,255,255,0.05)",
          border: `1.5px solid ${reached ? color : "rgba(255,255,255,0.1)"}`,
          color: reached ? color : "rgba(255,255,255,0.25)",
          boxShadow: active ? `0 0 14px ${glow}, 0 0 28px ${glow}55` : reached ? `0 0 6px ${glow}44` : "none",
        }}
        animate={active ? { boxShadow: [`0 0 14px ${glow}`, `0 0 28px ${glow}`, `0 0 14px ${glow}`] } : {}}
        transition={active ? { duration: 1.6, repeat: Infinity, ease: "easeInOut" } : {}}
      >
        {level}
        {active && (
          <motion.div
            className="absolute inset-0 rounded-full"
            style={{ border: `1.5px solid ${color}`, boxSizing: "border-box" }}
            animate={{ scale: [1, 1.6, 1], opacity: [0.8, 0, 0.8] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: "easeOut" }}
          />
        )}
      </motion.div>
      {active && (
        <motion.span
          className="text-[9px] font-semibold"
          style={{ color }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: delay + 0.2 }}
        >
          {name}
        </motion.span>
      )}
    </motion.div>
  );
}

// ─── Main component ────────────────────────────────────────────────────────────
interface Props {
  onDismiss: () => void;
}

export function LevelIntroModal({ onDismiss }: Props) {
  const soundPlayed = useRef(false);
  const [phase, setPhase] = useState<"badge" | "text" | "path" | "done">("badge");

  useEffect(() => {
    if (!soundPlayed.current) {
      soundPlayed.current = true;
      playIntroSound();
    }
    const t1 = setTimeout(() => setPhase("text"), 800);
    const t2 = setTimeout(() => setPhase("path"), 1400);
    const t3 = setTimeout(() => setPhase("done"), 2100);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, []);

  const lv1 = LEVELS[0]!;
  const starAngles = Array.from({ length: 10 }, (_, i) => i * 36);

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
      <motion.div
        className="absolute inset-0"
        style={{ background: "radial-gradient(ellipse at 50% 40%, rgba(148,163,184,0.08) 0%, rgba(0,0,0,0.92) 70%)" }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.5 }}
      />

      <motion.div
        className="relative w-full max-w-sm mx-auto text-center"
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 320, damping: 26, delay: 0.15 }}
      >
        <div
          className="relative rounded-3xl p-8 overflow-hidden"
          style={{
            background: "linear-gradient(160deg, rgba(20,25,40,0.98) 0%, rgba(10,13,25,0.99) 100%)",
            border: `1px solid ${lv1.color}33`,
            boxShadow: `0 0 60px ${lv1.glow}22, 0 32px 80px rgba(0,0,0,0.6)`,
          }}
        >
          <div className="absolute inset-0 rounded-3xl overflow-hidden pointer-events-none">
            <motion.div
              className="absolute inset-0"
              style={{ background: `radial-gradient(circle at 50% 20%, ${lv1.color}12 0%, transparent 60%)` }}
              animate={{ opacity: [0.6, 1, 0.6] }}
              transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
            />
          </div>

          <motion.p
            className="text-xs font-semibold tracking-[0.25em] uppercase mb-5 relative z-10"
            style={{ color: lv1.color }}
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2, duration: 0.5 }}
          >
            ✦ Your Adventure Begins ✦
          </motion.p>

          <div className="relative flex items-center justify-center mb-6 z-10" style={{ height: 120 }}>
            <div className="relative">
              <motion.div
                className="w-[100px] h-[100px] rounded-full flex items-center justify-center relative"
                style={{
                  background: `radial-gradient(circle at 38% 35%, ${lv1.color}40 0%, rgba(10,13,25,0.9) 70%)`,
                  border: `2px solid ${lv1.color}66`,
                  boxShadow: `0 0 30px ${lv1.glow}, 0 0 70px ${lv1.glow}44`,
                }}
                initial={{ scale: 0, rotate: -15 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: "spring", stiffness: 260, damping: 20, delay: 0.1 }}
              >
                <motion.div
                  animate={{ boxShadow: [`0 0 30px ${lv1.glow}`, `0 0 55px ${lv1.glow}`, `0 0 30px ${lv1.glow}`] }}
                  transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute inset-0 rounded-full"
                />
                <div className="flex flex-col items-center gap-0.5">
                  <span className="text-4xl font-bold font-display" style={{ color: lv1.color }}>1</span>
                  <span className="text-[10px] font-semibold tracking-wider uppercase" style={{ color: `${lv1.color}cc` }}>Level</span>
                </div>

                <motion.div
                  className="absolute inset-0 rounded-full pointer-events-none"
                  style={{ border: `1px dashed ${lv1.color}44` }}
                  animate={{ rotate: 360 }}
                  transition={{ duration: 12, repeat: Infinity, ease: "linear" }}
                />
              </motion.div>

              {starAngles.map((a, i) => (
                <StarParticle key={i} angle={a} dist={65} delay={0.6 + i * 0.08} color={lv1.color} />
              ))}
            </div>
          </div>

          <AnimatePresence>
            {phase !== "badge" && (
              <motion.div
                key="text"
                className="relative z-10 mb-5"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
              >
                <h2 className="text-2xl font-display font-bold text-white mb-1">
                  Welcome, <span style={{ color: lv1.color }}>Newbie!</span>
                </h2>
                <p className="text-sm text-white/50 leading-relaxed">
                  You're officially on the WinWi grind. Complete offers, earn XP, and climb all the way to Level&nbsp;10.
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {phase === "path" || phase === "done" ? (
              <motion.div
                key="path"
                className="relative z-10 mb-6"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.4 }}
              >
                <div className="flex items-start justify-between gap-0.5">
                  {LEVELS.map((lv, i) => (
                    <LevelDot
                      key={lv.level}
                      level={lv.level}
                      color={lv.color}
                      glow={lv.glow}
                      name={lv.name}
                      active={lv.level === 1}
                      reached={lv.level === 1}
                      delay={i * 0.06}
                    />
                  ))}
                </div>
                <div className="mt-2 text-[10px] text-white/30 text-center">Earn XP by completing offers to level up</div>
              </motion.div>
            ) : null}
          </AnimatePresence>

          <AnimatePresence>
            {phase === "done" && (
              <motion.button
                key="cta"
                onClick={onDismiss}
                className="relative z-10 w-full py-3.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 group"
                style={{
                  background: `linear-gradient(135deg, ${lv1.color}cc, ${lv1.color}88)`,
                  color: "#0a0d18",
                  boxShadow: `0 0 20px ${lv1.glow}55`,
                }}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4 }}
                whileHover={{ scale: 1.02, boxShadow: `0 0 32px ${lv1.glow}88` }}
                whileTap={{ scale: 0.97 }}
              >
                <Sparkles size={15} />
                Start Earning!
                <ChevronRight size={15} className="group-hover:translate-x-0.5 transition-transform" />
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}
