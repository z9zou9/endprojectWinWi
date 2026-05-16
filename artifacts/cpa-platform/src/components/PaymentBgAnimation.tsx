import { motion, useMotionValue, useSpring, useTransform, useScroll } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Bot } from "lucide-react";

const BASE = import.meta.env.BASE_URL;

const LOGOS = [
  {
    id: "paypal",
    src: `${BASE}logos/paypal.jpg`,
    label: "PayPal",
    glow: "rgba(0,112,204,0.65)",
    border: "rgba(0,112,204,0.40)",
  },
  {
    id: "bitcoin",
    src: `${BASE}logos/bitcoin.jpg`,
    label: "Bitcoin",
    glow: "rgba(247,147,26,0.65)",
    border: "rgba(247,147,26,0.40)",
  },
  {
    id: "cwallet",
    src: `${BASE}logos/cwallet.png`,
    label: "CWallet",
    glow: "rgba(100,220,130,0.60)",
    border: "rgba(100,220,130,0.35)",
  },
  {
    id: "visa",
    src: `${BASE}logos/visa.jpg`,
    label: "Visa",
    glow: "rgba(70,100,255,0.55)",
    border: "rgba(70,100,255,0.30)",
  },
];

// Each logo drifts on a wide random orbital path — space-float effect
// kx/ky are pixel offsets across 7 keyframes; rot = rotation degrees over the loop
const SLOTS = [
  {
    li: 0, x:  2, y:  6, size: 82, depth: 0.14, opacity: 0.82, dur: 18, del:  0,
    kx: [0,  45,  22, -38,  55, -24,  0],
    ky: [0, -30,  50,  20, -44,  34,  0],
    rot: [0,  18,  -8,  22, -12,   8,  0],
  },
  {
    li: 2, x:  3, y: 26, size: 68, depth: 0.09, opacity: 0.68, dur: 22, del: -5,
    kx: [0, -40,  18,  55, -30,  12,  0],
    ky: [0,  34, -48,  10,  42, -28,  0],
    rot: [0, -18,  10, -24,  14,  -6,  0],
  },
  {
    li: 1, x:  1, y: 42, size: 34, depth: 0.06, opacity: 0.44, dur: 26, del: -9,
    kx: [0,  30, -52,  22,  -40,  48,  0],
    ky: [0, -40,  18, -50,   28, -12,  0],
    rot: [0,  14, -22,  10,  -18,  28,  0],
  },
  {
    li: 1, x: 86, y:  5, size: 86, depth: 0.18, opacity: 0.84, dur: 20, del: -3,
    kx: [0, -50,  20, -38,  48, -18,  0],
    ky: [0, -22,  46, -35,  18, -42,  0],
    rot: [0, -10,  22, -16,  12, -20,  0],
  },
  {
    li: 3, x: 82, y: 24, size: 70, depth: 0.11, opacity: 0.68, dur: 24, del: -7,
    kx: [0,  35, -28,  52, -18,  40,  0],
    ky: [0,  42, -22,  35, -50,  18,  0],
    rot: [0,  18,  -8,  24, -12,  18,  0],
  },
  {
    li: 0, x: 84, y: 40, size: 34, depth: 0.07, opacity: 0.44, dur: 26, del:-11,
    kx: [0, -40,  48, -18,  35, -52,  0],
    ky: [0,  18, -44,  30, -20,  48,  0],
    rot: [0, -22,  12, -18,  26, -10,  0],
  },
  {
    li: 2, x: 22, y:  3, size: 32, depth: 0.05, opacity: 0.30, dur: 28, del: -4,
    kx: [0,  42, -30,  50, -38,  20,  0],
    ky: [0, -32,  44, -25,  40, -48,  0],
    rot: [0,  10, -18,   8, -22,  14,  0],
  },
  {
    li: 3, x: 66, y:  3, size: 32, depth: 0.05, opacity: 0.30, dur: 22, del: -7,
    kx: [0, -48,  25, -35,  42, -18,  0],
    ky: [0,  38, -28,  48, -18,  35,  0],
    rot: [0, -16,  24, -10,  18, -26,  0],
  },
];

function LogoCard({
  slot,
  mouseX,
  mouseY,
  mobileScale = 1,
}: {
  slot: typeof SLOTS[number];
  mouseX: ReturnType<typeof useSpring>;
  mouseY: ReturnType<typeof useSpring>;
  mobileScale?: number;
}) {
  const logo = LOGOS[slot.li];
  const range = slot.depth * 40;
  const px = useTransform(mouseX, [-1, 1], [-range, range]);
  const py = useTransform(mouseY, [-1, 1], [-range, range]);
  const size = Math.round(slot.size * mobileScale);

  return (
    <motion.div
      className="absolute"
      style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
      initial={{ opacity: 0, scale: 0.4 }}
      animate={{ opacity: slot.opacity, scale: 1 }}
      transition={{ duration: 1.4, delay: slot.li * 0.2, ease: [0.34, 1.56, 0.64, 1] }}
    >
      {/* Mouse parallax */}
      <motion.div style={{ x: px, y: py }}>
        {/* Continuous space-drift: wide random X/Y + slow rotation */}
        <motion.div
          initial={{ x: 0, y: 0, rotate: 0 }}
          animate={{ x: slot.kx, y: slot.ky, rotate: slot.rot }}
          transition={{
            duration: slot.dur,
            repeat: Infinity,
            ease: "easeInOut",
            times: [0, 0.17, 0.33, 0.5, 0.67, 0.83, 1],
          }}
        >
          {/* Extra slow pulse-scale for depth */}
          <motion.div
            initial={{ scale: 1 }}
            animate={{ scale: [1, 1.08, 0.96, 1.05, 1] }}
            transition={{ duration: slot.dur * 0.8, repeat: Infinity, ease: "easeInOut" }}
          >
            {/* Hover card */}
            <motion.div
              className="relative cursor-pointer"
              whileHover={{ scale: 1.18 }}
              whileTap={{ scale: 1.05 }}
              transition={{ type: "spring", stiffness: 340, damping: 22 }}
            >
              {/* Ambient glow — always on */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  borderRadius: "50%",
                  boxShadow: `0 0 ${size * 0.6}px ${size * 0.22}px ${logo.glow}`,
                  filter: "blur(2px)",
                }}
              />

              {/* Circular logo */}
              <div
                style={{
                  width: size,
                  height: size,
                  borderRadius: "50%",
                  overflow: "hidden",
                  border: `2px solid ${logo.border}`,
                  boxShadow: `0 4px 20px rgba(0,0,0,0.55), 0 0 0 1px ${logo.border}`,
                }}
              >
                <img
                  src={logo.src}
                  alt={logo.label}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  draggable={false}
                />
              </div>

              {/* Ripple ring on hover */}
              <motion.div
                className="absolute inset-0 pointer-events-none"
                style={{ borderRadius: "50%", border: `2px solid ${logo.border}` }}
                initial={{ scale: 1, opacity: 0 }}
                whileHover={{ scale: 1.7, opacity: 0 }}
                transition={{ duration: 0.55, ease: "easeOut" }}
              />
            </motion.div>
          </motion.div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

// ── Floating AI chip — lives in the hero alongside payment logos ──────────────
const AI_LINES_CHIP = [
  "Finding best offers…",
  "Analyzing your region…",
  "Checking offer quality…",
  "Detecting IP signals…",
  "Matching top payouts…",
];

function AIFloatingCard({
  mouseX,
  mouseY,
}: {
  mouseX: ReturnType<typeof useSpring>;
  mouseY: ReturnType<typeof useSpring>;
}) {
  const px = useTransform(mouseX, [-1, 1], [-8, 8]);
  const py = useTransform(mouseY, [-1, 1], [-5, 5]);

  return (
    <motion.div
      className="absolute"
      style={{ left: "50%", top: "72%", x: "-50%" }}
      initial={{ opacity: 0, y: 16, scale: 0.9 }}
      animate={{ opacity: 0.9, y: 0, scale: 1 }}
      transition={{ duration: 1.0, delay: 0.3, ease: [0.34, 1.56, 0.64, 1] }}
    >
      <motion.div style={{ x: px, y: py }}>
        <motion.div
          animate={{ y: [0, -9, 0] }}
          transition={{ duration: 4.8, repeat: Infinity, ease: "easeInOut" }}
        >
          <motion.div
            className="relative cursor-default"
            whileHover={{ scale: 1.08, opacity: 1 }}
            transition={{ type: "spring", stiffness: 340, damping: 22 }}
          >
            {/* Outer glow on hover */}
            <motion.div
              className="absolute -inset-2 rounded-2xl pointer-events-none"
              initial={{ opacity: 0 }}
              whileHover={{ opacity: 1 }}
              transition={{ duration: 0.25 }}
              style={{ boxShadow: "0 0 32px 10px rgba(34,197,94,0.30)", borderRadius: 20 }}
            />

            {/* Glass card */}
            <div
              style={{
                width: 172, borderRadius: 18, padding: "11px 14px",
                background: "rgba(7,13,26,0.82)",
                border: "1.5px solid rgba(34,197,94,0.38)",
                backdropFilter: "blur(14px)",
                boxShadow: "0 8px 36px rgba(0,0,0,0.45), 0 0 0 1px rgba(34,197,94,0.10)",
              }}
            >
              {/* Header row */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 7 }}>
                {/* Orb */}
                <motion.div
                  style={{
                    width: 28, height: 28, borderRadius: 10, flexShrink: 0,
                    background: "radial-gradient(circle at 38% 32%, rgba(52,211,153,0.95), rgba(16,185,129,0.6))",
                    boxShadow: "0 0 14px rgba(34,197,94,0.50)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                  }}
                  animate={{ scale: [1, 1.08, 1] }}
                  transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
                >
                  <Bot style={{ width: 14, height: 14, color: "white" }} />
                </motion.div>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: "#22c55e", letterSpacing: "0.04em" }}>WinWi AI</div>
                  <div style={{ fontSize: 9.5, color: "rgba(255,255,255,0.38)", marginTop: 1 }}>Smart Assistant</div>
                </div>
                {/* Live dot */}
                <motion.div
                  style={{ width: 6, height: 6, borderRadius: "50%", background: "#22c55e", marginLeft: "auto", boxShadow: "0 0 6px #22c55e" }}
                  animate={{ opacity: [1, 0.3, 1] }}
                  transition={{ duration: 1.6, repeat: Infinity }}
                />
              </div>

              {/* Divider */}
              <div style={{ height: 1, background: "rgba(34,197,94,0.14)", marginBottom: 7 }} />

              {/* Rotating status lines */}
              <RotatingLines lines={AI_LINES_CHIP} />
            </div>

            {/* Ripple */}
            <motion.div
              className="absolute inset-0 rounded-2xl border-2 pointer-events-none"
              style={{ borderColor: "rgba(34,197,94,0.45)" }}
              initial={{ scale: 1, opacity: 0 }}
              whileHover={{ scale: 1.45, opacity: 0 }}
              transition={{ duration: 0.5, ease: "easeOut" }}
            />
          </motion.div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

function RotatingLines({ lines }: { lines: string[] }) {
  const [idx, setIdx] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    let fadeTimeout: ReturnType<typeof setTimeout>;
    const t = setInterval(() => {
      setVisible(false);
      fadeTimeout = setTimeout(() => {
        setIdx((p) => (p + 1) % lines.length);
        setVisible(true);
      }, 350);
    }, 2600);
    return () => { clearInterval(t); clearTimeout(fadeTimeout); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ minHeight: 16, overflow: "hidden" }}>
      <motion.div
        key={idx}
        animate={{ opacity: visible ? 1 : 0, y: visible ? 0 : -4 }}
        transition={{ duration: 0.28 }}
        style={{ display: "flex", alignItems: "center", gap: 5 }}
      >
        <div style={{ display: "flex", gap: 2 }}>
          {[0, 1, 2].map((i) => (
            <motion.div
              key={i}
              style={{ width: 3, height: 3, borderRadius: "50%", background: "#22c55e" }}
              animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1.2, 0.8] }}
              transition={{ duration: 1, repeat: Infinity, delay: i * 0.28 }}
            />
          ))}
        </div>
        <span style={{ fontSize: 10.5, color: "rgba(255,255,255,0.62)", fontWeight: 600 }}>
          {lines[idx]}
        </span>
      </motion.div>
    </div>
  );
}

export function PaymentBgAnimation({ showAICard = false }: { showAICard?: boolean }) {
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const mouseX = useSpring(rawX, { stiffness: 45, damping: 28 });
  const mouseY = useSpring(rawY, { stiffness: 45, damping: 28 });
  const containerRef = useRef<HTMLDivElement>(null);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 480);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 480);
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  const mobileScale = isMobile ? 0.85 : 1;

  // Fade out logos as user scrolls past the hero section
  const { scrollY } = useScroll();
  const opacity = useTransform(scrollY, [0, 320, 480], [1, 0.3, 0]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      rawX.set((e.clientX - rect.left - rect.width / 2) / (rect.width / 2));
      rawY.set((e.clientY - rect.top - rect.height / 2) / (rect.height / 2));
    };
    const onLeave = () => { rawX.set(0); rawY.set(0); };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseleave", onLeave);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseleave", onLeave);
    };
  }, [rawX, rawY]);

  return (
    <motion.div
      ref={containerRef}
      aria-hidden
      className="fixed inset-0 overflow-hidden pointer-events-none"
      style={{ zIndex: 1, opacity }}
    >
      {SLOTS.map((slot, i) => (
        <LogoCard
          key={i}
          slot={slot}
          mouseX={mouseX}
          mouseY={mouseY}
          mobileScale={mobileScale}
        />
      ))}
      {false && showAICard && !isMobile && <AIFloatingCard mouseX={mouseX} mouseY={mouseY} />}
    </motion.div>
  );
}
