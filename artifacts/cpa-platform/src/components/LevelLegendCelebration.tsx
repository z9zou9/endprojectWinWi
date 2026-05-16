import { useEffect, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Crown, Star, X } from "lucide-react";
import { LEVELS } from "@/lib/levels";

// ─── Triumphant fanfare ───────────────────────────────────────────────────────
function playLegendSound() {
  try {
    const ac = new AudioContext();
    const master = ac.createGain();
    master.gain.value = 0.55;
    master.connect(ac.destination);

    // Bass hit
    const bass = ac.createOscillator();
    const bassEnv = ac.createGain();
    bass.type = "sine";
    bass.frequency.setValueAtTime(55, ac.currentTime);
    bass.frequency.exponentialRampToValueAtTime(80, ac.currentTime + 0.1);
    bass.connect(bassEnv);
    bassEnv.connect(master);
    bassEnv.gain.setValueAtTime(0, ac.currentTime);
    bassEnv.gain.linearRampToValueAtTime(0.5, ac.currentTime + 0.04);
    bassEnv.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.6);
    bass.start(ac.currentTime);
    bass.stop(ac.currentTime + 0.65);

    // Fanfare melody
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    const fDelays = [0.1, 0.28, 0.46, 0.66, 0.9];
    const fDurs   = [0.28, 0.28, 0.28, 0.38, 1.8];
    fanfare.forEach((freq, i) => {
      const osc = ac.createOscillator();
      const env = ac.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      osc.connect(env);
      env.connect(master);
      const t = ac.currentTime + fDelays[i]!;
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(0.22, t + 0.03);
      env.gain.setValueAtTime(0.22, t + fDurs[i]! - 0.12);
      env.gain.linearRampToValueAtTime(0, t + fDurs[i]!);
      osc.start(t);
      osc.stop(t + fDurs[i]! + 0.05);

      // Shimmer overtone
      const ov = ac.createOscillator();
      const ovEnv = ac.createGain();
      ov.type = "sine";
      ov.frequency.value = freq * 3.0;
      ov.connect(ovEnv);
      ovEnv.connect(master);
      ovEnv.gain.setValueAtTime(0, t);
      ovEnv.gain.linearRampToValueAtTime(0.04, t + 0.02);
      ovEnv.gain.linearRampToValueAtTime(0, t + fDurs[i]! * 0.4);
      ov.start(t);
      ov.stop(t + fDurs[i]! * 0.45);
    });

    // Gold shimmer noise
    const buf = ac.createBuffer(1, ac.sampleRate * 2.5, ac.sampleRate);
    const nd  = buf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * 0.012;
    const noise = ac.createBufferSource();
    const flt   = ac.createBiquadFilter();
    const nEnv  = ac.createGain();
    noise.buffer = buf;
    flt.type = "bandpass";
    flt.frequency.value = 6000;
    flt.Q.value = 0.7;
    noise.connect(flt);
    flt.connect(nEnv);
    nEnv.connect(master);
    nEnv.gain.setValueAtTime(0, ac.currentTime);
    nEnv.gain.linearRampToValueAtTime(0.45, ac.currentTime + 0.05);
    nEnv.gain.linearRampToValueAtTime(0, ac.currentTime + 1.6);
    noise.start(ac.currentTime);
    noise.stop(ac.currentTime + 2.5);

    setTimeout(() => ac.close(), 7000);
  } catch { /* ignore */ }
}

// ─── Confetti particle ────────────────────────────────────────────────────────
const CONFETTI_COLORS = ["#fbbf24", "#f59e0b", "#fcd34d", "#a78bfa", "#60a5fa", "#34d399", "#f87171", "#fb923c"];

interface ConfettiParticle {
  id: number;
  x: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  rotation: number;
  rotationSpeed: number;
  shape: "rect" | "circle";
}

function Confetti({ particles }: { particles: ConfettiParticle[] }) {
  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden" style={{ zIndex: 130 }}>
      {particles.map(p => (
        <motion.div
          key={p.id}
          className="absolute"
          style={{
            left: `${p.x}%`,
            top: "-20px",
            width: p.shape === "rect" ? p.size * 2 : p.size,
            height: p.size,
            background: p.color,
            borderRadius: p.shape === "circle" ? "50%" : "2px",
            boxShadow: `0 0 4px ${p.color}88`,
          }}
          initial={{ y: 0, rotate: p.rotation, opacity: 1 }}
          animate={{
            y: typeof window !== "undefined" ? window.innerHeight + 80 : 900,
            x: [0, p.vx * 40, p.vx * 80, p.vx * 60],
            rotate: p.rotation + p.rotationSpeed * 360,
            opacity: [1, 1, 0.8, 0],
          }}
          transition={{ duration: 2.8 + Math.random() * 1.4, ease: [0.2, 0.8, 0.4, 1], delay: Math.random() * 0.4 }}
        />
      ))}
    </div>
  );
}

// ─── Firework burst ────────────────────────────────────────────────────────────
function FireworkBurst({ x, y, color, delay }: { x: number; y: number; color: string; delay: number }) {
  const sparks = Array.from({ length: 12 }, (_, i) => {
    const angle = (i / 12) * Math.PI * 2;
    return { angle, dist: 60 + Math.random() * 40 };
  });
  return (
    <div className="fixed pointer-events-none" style={{ left: `${x}%`, top: `${y}%`, zIndex: 131 }}>
      <AnimatePresence>
        {sparks.map((s, i) => (
          <motion.div
            key={i}
            className="absolute rounded-full"
            style={{ width: 5, height: 5, background: color, boxShadow: `0 0 8px ${color}`, left: -2.5, top: -2.5 }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{
              x: Math.cos(s.angle) * s.dist,
              y: Math.sin(s.angle) * s.dist,
              opacity: 0,
              scale: 0,
            }}
            transition={{ duration: 0.9, delay, ease: "easeOut" }}
          />
        ))}
        <motion.div
          className="absolute rounded-full"
          style={{ width: 14, height: 14, background: color, boxShadow: `0 0 20px ${color}`, left: -7, top: -7 }}
          initial={{ scale: 0, opacity: 1 }}
          animate={{ scale: [0, 1.5, 0], opacity: [1, 0.9, 0] }}
          transition={{ duration: 0.5, delay, ease: "easeOut" }}
        />
      </AnimatePresence>
    </div>
  );
}

// ─── Ring pulse ───────────────────────────────────────────────────────────────
function RingPulse({ delay }: { delay: number }) {
  const gold = LEVELS[9]!;
  return (
    <motion.div
      className="absolute inset-0 rounded-full pointer-events-none"
      style={{ border: `2px solid ${gold.color}`, boxSizing: "border-box" }}
      initial={{ scale: 1, opacity: 0.8 }}
      animate={{ scale: [1, 2.5], opacity: [0.8, 0] }}
      transition={{ duration: 1.2, delay, ease: "easeOut", repeat: Infinity, repeatDelay: 1.0 }}
    />
  );
}

// ─── Main component ────────────────────────────────────────────────────────────
interface Props {
  onDismiss: () => void;
}

export function LevelLegendCelebration({ onDismiss }: Props) {
  const soundPlayed = useRef(false);
  const gold = LEVELS[9]!;

  const confetti = useMemo<ConfettiParticle[]>(() =>
    Array.from({ length: 70 }, (_, i) => ({
      id: i,
      x: 5 + Math.random() * 90,
      vx: (Math.random() - 0.5) * 2.5,
      vy: 2 + Math.random() * 3,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)]!,
      size: 6 + Math.random() * 8,
      rotation: Math.random() * 360,
      rotationSpeed: (Math.random() - 0.5) * 4,
      shape: Math.random() > 0.4 ? "rect" : "circle",
    })),
  []);

  const fireworks = useMemo(() => [
    { x: 20, y: 25, color: gold.color,    delay: 0.05 },
    { x: 80, y: 20, color: "#60a5fa",     delay: 0.35 },
    { x: 15, y: 65, color: "#34d399",     delay: 0.65 },
    { x: 85, y: 60, color: "#f87171",     delay: 0.20 },
    { x: 50, y: 15, color: "#a78bfa",     delay: 0.50 },
    { x: 50, y: 75, color: "#fcd34d",     delay: 0.80 },
  ], [gold.color]);

  useEffect(() => {
    if (!soundPlayed.current) {
      soundPlayed.current = true;
      playLegendSound();
    }
    const t = setTimeout(onDismiss, 11000);
    return () => clearTimeout(t);
  }, [onDismiss]);

  return (
    <>
      <Confetti particles={confetti} />
      {fireworks.map((fw, i) => <FireworkBurst key={i} {...fw} />)}

      <div className="fixed inset-0 z-[125] flex items-center justify-center p-4 pointer-events-none">
        <motion.div
          className="absolute inset-0"
          style={{ background: "radial-gradient(ellipse at 50% 50%, rgba(251,191,36,0.12) 0%, rgba(0,0,0,0.85) 65%)" }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.4 }}
        />

        <motion.div
          className="relative text-center pointer-events-auto"
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 280, damping: 18, delay: 0.1 }}
        >
          <div
            className="relative rounded-3xl px-8 py-10 mx-auto max-w-xs"
            style={{
              background: "linear-gradient(160deg, rgba(20,18,10,0.97) 0%, rgba(10,8,0,0.98) 100%)",
              border: `1.5px solid ${gold.color}55`,
              boxShadow: `0 0 80px ${gold.glow}, 0 0 160px ${gold.glow}44, 0 40px 100px rgba(0,0,0,0.7)`,
            }}
          >
            <div className="absolute inset-0 rounded-3xl overflow-hidden pointer-events-none">
              <motion.div
                className="absolute inset-0"
                style={{ background: `radial-gradient(circle at 50% 30%, ${gold.color}18 0%, transparent 55%)` }}
                animate={{ opacity: [0.6, 1, 0.6] }}
                transition={{ duration: 2.5, repeat: Infinity }}
              />
            </div>

            <div className="relative flex justify-center mb-4">
              <motion.div
                className="w-[96px] h-[96px] rounded-full flex items-center justify-center relative"
                style={{
                  background: `radial-gradient(circle at 38% 35%, ${gold.color}55 0%, rgba(10,8,0,0.9) 70%)`,
                  border: `2px solid ${gold.color}99`,
                  boxShadow: `0 0 40px ${gold.glow}, 0 0 80px ${gold.glow}55`,
                }}
                animate={{ boxShadow: [`0 0 40px ${gold.glow}`, `0 0 70px ${gold.glow}`, `0 0 40px ${gold.glow}`] }}
                transition={{ duration: 1.8, repeat: Infinity }}
              >
                <RingPulse delay={0} />
                <RingPulse delay={0.6} />
                <Crown size={42} style={{ color: gold.color, filter: `drop-shadow(0 0 12px ${gold.color})` }} />
              </motion.div>
            </div>

            <motion.div
              className="text-xs font-bold tracking-[0.3em] uppercase mb-2"
              style={{ color: `${gold.color}bb` }}
              initial={{ opacity: 0, y: -5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
            >
              ✦ Maximum Level Reached ✦
            </motion.div>

            <motion.h2
              className="text-5xl font-display font-black mb-1 relative"
              style={{ color: gold.color, textShadow: `0 0 30px ${gold.color}, 0 0 60px ${gold.color}88` }}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.45, type: "spring", stiffness: 300, damping: 20 }}
            >
              LEGEND
            </motion.h2>

            <motion.p
              className="text-sm text-white/50 leading-relaxed mb-6"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.7 }}
            >
              You've reached Level&nbsp;10 and unlocked <span style={{ color: gold.color }}>every reward</span> on WinWi. You're elite.
            </motion.p>

            <motion.div
              className="flex items-center justify-center gap-1 mb-6"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.9 }}
            >
              {Array.from({ length: 5 }, (_, i) => (
                <motion.div
                  key={i}
                  animate={{ rotate: [0, 10, -10, 0], scale: [1, 1.15, 1] }}
                  transition={{ duration: 1.2, delay: 0.9 + i * 0.1, repeat: Infinity, repeatDelay: 1.5 }}
                >
                  <Star size={18} fill={gold.color} style={{ color: gold.color, filter: `drop-shadow(0 0 6px ${gold.color})` }} />
                </motion.div>
              ))}
            </motion.div>

            <motion.button
              onClick={onDismiss}
              className="w-full py-3.5 rounded-xl font-bold text-sm"
              style={{
                background: `linear-gradient(135deg, ${gold.color}ee, ${gold.color}99)`,
                color: "#0a0800",
                boxShadow: `0 0 24px ${gold.glow}66`,
              }}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 1.0 }}
              whileHover={{ scale: 1.02, boxShadow: `0 0 40px ${gold.glow}99` }}
              whileTap={{ scale: 0.97 }}
            >
              👑 Claim Your Legend Status
            </motion.button>
          </div>
        </motion.div>
      </div>

      <button
        onClick={onDismiss}
        className="fixed top-4 right-4 z-[135] w-9 h-9 rounded-full flex items-center justify-center text-white/50 hover:text-white/80 transition-colors"
        style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)" }}
      >
        <X size={16} />
      </button>
    </>
  );
}
