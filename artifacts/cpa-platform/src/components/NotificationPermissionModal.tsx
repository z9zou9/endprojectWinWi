import { useEffect, useRef, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Bell, X } from "lucide-react";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const DISMISS_KEY = "winwi_notif_dismissed";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)));
}

async function registerPush(): Promise<void> {
  try {
    const res = await fetch(`${BASE}/api/push/vapid-public-key`);
    if (!res.ok) return;
    const { publicKey } = await res.json();
    if (!publicKey) return;
    const reg = await navigator.serviceWorker.register(`${BASE}/sw.js`, { scope: `${BASE}/` });
    await navigator.serviceWorker.ready;
    const existing = await reg.pushManager.getSubscription();
    const sub = existing ?? await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
    await fetch(`${BASE}/api/push/subscribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(sub.toJSON()),
    });
  } catch {
    // silently fail
  }
}

function FireParticle({ delay, x, size }: { delay: number; x: number; size: number }) {
  return (
    <motion.div
      className="absolute pointer-events-none select-none"
      style={{ left: `${x}%`, bottom: "0%", fontSize: size }}
      initial={{ y: 0, opacity: 1, scale: 1 }}
      animate={{ y: -80, opacity: 0, scale: 0.3 }}
      transition={{ duration: 1.4, delay, ease: "easeOut", repeat: Infinity, repeatDelay: Math.random() * 1 }}
    >
      🔥
    </motion.div>
  );
}

interface NotificationPermissionModalProps {
  onClose: (allowed: boolean) => void;
}

function NotificationPermissionModal({ onClose }: NotificationPermissionModalProps) {
  const [loading, setLoading] = useState(false);
  const [granted, setGranted] = useState(false);

  async function handleAllow() {
    setLoading(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission === "granted") {
        setGranted(true);
        localStorage.setItem(DISMISS_KEY, "granted");
        await registerPush();
        setTimeout(() => onClose(true), 1500);
      } else {
        localStorage.setItem(DISMISS_KEY, "denied");
        onClose(false);
      }
    } catch {
      onClose(false);
    }
  }

  function handleDismiss() {
    sessionStorage.setItem(DISMISS_KEY, "dismissed");
    onClose(false);
  }

  const fires = [
    { delay: 0,    x: 20, size: 14 },
    { delay: 0.3,  x: 35, size: 18 },
    { delay: 0.6,  x: 50, size: 22 },
    { delay: 0.15, x: 65, size: 16 },
    { delay: 0.45, x: 80, size: 13 },
  ];

  return (
    <motion.div
      className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <motion.div
        className="absolute inset-0"
        style={{ background: "rgba(0,0,0,0.75)", backdropFilter: "blur(8px)" }}
        onClick={handleDismiss}
      />

      <motion.div
        className="relative w-full max-w-sm rounded-3xl overflow-visible"
        style={{
          background: "linear-gradient(145deg, #0a120a 0%, #0d1f10 60%, #081508 100%)",
          border: "1px solid rgba(34,197,94,0.25)",
          boxShadow: "0 0 60px rgba(34,197,94,0.15), 0 32px 80px rgba(0,0,0,0.8), inset 0 1px 0 rgba(255,255,255,0.05)",
        }}
        initial={{ y: 60, opacity: 0, scale: 0.92 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 40, opacity: 0, scale: 0.95 }}
        transition={{ type: "spring", stiffness: 400, damping: 28 }}
      >
        <motion.div
          className="absolute inset-0 rounded-3xl pointer-events-none"
          style={{ border: "1px solid transparent" }}
          animate={{ boxShadow: ["0 0 0px rgba(34,197,94,0)", "0 0 30px rgba(34,197,94,0.3)", "0 0 0px rgba(34,197,94,0)"] }}
          transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
        />

        <button
          onClick={handleDismiss}
          className="absolute top-4 right-4 z-10 w-8 h-8 rounded-full flex items-center justify-center transition-colors"
          style={{ background: "rgba(255,255,255,0.07)", color: "rgba(255,255,255,0.5)" }}
        >
          <X className="w-4 h-4" />
        </button>

        <div className="relative flex justify-center pt-10 pb-2">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-28 h-20 overflow-visible pointer-events-none">
            {fires.map((f, i) => <FireParticle key={i} {...f} />)}
          </div>

          <motion.div
            className="absolute top-6 left-1/2 -translate-x-1/2 w-28 h-28 rounded-full pointer-events-none"
            style={{ background: "radial-gradient(circle, rgba(34,197,94,0.20) 0%, transparent 70%)" }}
            animate={{ scale: [1, 1.15, 1], opacity: [0.7, 1, 0.7] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          />

          <motion.div
            className="relative z-10 w-20 h-20 rounded-full overflow-hidden"
            style={{
              boxShadow: "0 0 30px rgba(34,197,94,0.4), 0 8px 24px rgba(0,0,0,0.6)",
              border: "2px solid rgba(34,197,94,0.35)",
            }}
            animate={{ y: [0, -4, 0] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
          >
            <img src={`${BASE}/logo.png?v=4`} alt="WinWi" className="w-full h-full object-contain" />
          </motion.div>
        </div>

        <div className="px-6 pb-7 pt-3 text-center">
          {granted ? (
            <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} className="py-4">
              <div className="text-4xl mb-3">🎉</div>
              <p className="font-bold text-lg text-emerald-400">You're all set!</p>
              <p className="text-sm text-muted-foreground mt-1">We'll notify you the moment you earn rewards.</p>
            </motion.div>
          ) : (
            <>
              <motion.div
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold mb-3"
                style={{ background: "linear-gradient(135deg, rgba(34,197,94,0.2), rgba(74,222,128,0.15))", color: "#4ade80", border: "1px solid rgba(34,197,94,0.3)" }}
                animate={{ scale: [1, 1.04, 1] }}
                transition={{ duration: 1.8, repeat: Infinity }}
              >
                <Bell className="w-3 h-3" />
                Instant Rewards Alerts
              </motion.div>

              <h2 className="text-xl font-display font-black text-white mb-2 leading-tight">
                Never Miss a{" "}
                <span
                  className="font-black"
                  style={{ background: "linear-gradient(90deg, #4ade80, #22c55e, #86efac)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}
                >
                  Reward
                </span>{" "}
                🔥
              </h2>

              <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
                Get instant alerts when your offers complete, rewards land in your wallet, and exclusive bonuses drop — <span style={{ color: "#4ade80" }}>before anyone else.</span>
              </p>

              <motion.button
                onClick={handleAllow}
                disabled={loading}
                className="w-full py-4 rounded-2xl font-black text-sm tracking-wide relative overflow-hidden mb-3 disabled:opacity-70"
                style={{
                  background: "linear-gradient(135deg, #16a34a 0%, #22c55e 50%, #4ade80 100%)",
                  color: "#021a08",
                  boxShadow: "0 0 30px rgba(34,197,94,0.45), 0 8px 24px rgba(0,0,0,0.4)",
                }}
                whileTap={{ scale: 0.97 }}
                animate={{ boxShadow: loading ? "0 0 0px rgba(0,0,0,0)" : ["0 0 20px rgba(34,197,94,0.3)", "0 0 40px rgba(34,197,94,0.6)", "0 0 20px rgba(34,197,94,0.3)"] }}
                transition={{ duration: 1.8, repeat: Infinity }}
              >
                <motion.div
                  className="absolute inset-0 pointer-events-none"
                  style={{ background: "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.25) 50%, transparent 100%)" }}
                  animate={{ x: ["-100%", "200%"] }}
                  transition={{ duration: 2, repeat: Infinity, repeatDelay: 1.5, ease: "easeInOut" }}
                />
                <span className="relative z-10 flex items-center justify-center gap-2">
                  <Bell className="w-4 h-4" />
                  {loading ? "Enabling…" : "🔔 Enable Notifications"}
                </span>
              </motion.button>

              <button
                onClick={handleDismiss}
                className="w-full py-2.5 rounded-xl text-xs font-medium transition-colors"
                style={{ color: "rgba(255,255,255,0.35)" }}
              >
                Maybe Later
              </button>
            </>
          )}
        </div>

        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-1/2 h-px"
          style={{ background: "linear-gradient(90deg, transparent, rgba(34,197,94,0.5), transparent)" }} />
      </motion.div>
    </motion.div>
  );
}

export function useNotificationPrompt() {
  const [visible, setVisible] = useState(false);
  const shownRef = useRef(false);

  const shouldShow = useCallback(() => {
    if (!("Notification" in window)) return false;
    if (Notification.permission !== "default") return false;
    try {
      const permanent = localStorage.getItem(DISMISS_KEY);
      if (permanent === "dismissed") {
        localStorage.removeItem(DISMISS_KEY);
      } else if (permanent === "granted" || permanent === "denied") {
        return false;
      }
      const session = sessionStorage.getItem(DISMISS_KEY);
      if (session === "dismissed") return false;
    } catch {}
    return true;
  }, []);

  const show = useCallback(() => {
    if (!shouldShow() || shownRef.current) return;
    shownRef.current = true;
    setVisible(true);
  }, [shouldShow]);

  const handleClose = useCallback((_allowed: boolean) => {
    setVisible(false);
    shownRef.current = true;
  }, []);

  useEffect(() => {
    if (!shouldShow()) return;

    function onInteraction() {
      setTimeout(() => show(), 800);
      document.removeEventListener("click", onInteraction);
      document.removeEventListener("touchstart", onInteraction);
    }

    document.addEventListener("click", onInteraction, { once: true });
    document.addEventListener("touchstart", onInteraction, { once: true });

    return () => {
      document.removeEventListener("click", onInteraction);
      document.removeEventListener("touchstart", onInteraction);
    };
  }, [shouldShow, show]);

  return { visible, show, handleClose, sessionDismissed: () => {
    const permanent = localStorage.getItem(DISMISS_KEY);
    if (permanent === "granted" || permanent === "denied") return true;
    return sessionStorage.getItem(DISMISS_KEY) === "dismissed";
  } };
}

export default NotificationPermissionModal;
