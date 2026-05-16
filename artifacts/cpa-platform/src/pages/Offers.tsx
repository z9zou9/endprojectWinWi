import { AppLayout } from "@/components/layout/AppLayout";
import { useListOffers } from "@workspace/api-client-react";
import { OfferCard } from "@/components/OfferCard";
import { useState, useRef, useCallback, useEffect } from "react";
import {
  Gamepad2, Smartphone, ClipboardList, MonitorPlay, ShoppingCart,
  Target, LayoutGrid, Layers, X, AlertCircle, ExternalLink,
  Zap, Star, ChevronRight, Gift, TrendingUp,
} from "lucide-react";
import { useAuth } from "@workspace/replit-auth-web";
import { motion, AnimatePresence } from "framer-motion";
import { Maximize2, Minimize2 } from "lucide-react";
import { useOfferwallOpen } from "@/contexts/OfferwallContext";
import { useUserLevel } from "@/hooks/useUserLevel";
import { Lock } from "lucide-react";

type NetworkAdminSettings = { isVisible: boolean; sortOrder: number };
type NetworkLock = { requiredLevel: number };
type OfferwallStatus = { adtowall: boolean; offery: boolean; pixylabs: boolean; adswedmedia: boolean; ovnix: boolean; zadfly: boolean; taskwall: boolean; upwall: boolean; playtime: boolean; clickwall: boolean; pubscale: boolean; gemiad: boolean; _settings?: Record<string, NetworkAdminSettings>; _locks?: Record<string, NetworkLock> };

function useOfferwallStatus() {
  const [status, setStatus] = useState<OfferwallStatus | null>(null);
  useEffect(() => {
    fetch(`${API_BASE}/offerwall/status`, { credentials: "include" })
      .then(r => r.json())
      .then((d: OfferwallStatus) => setStatus(d))
      .catch(() => setStatus({ adtowall: false, offery: false, pixylabs: false, adswedmedia: false, ovnix: false, zadfly: false, taskwall: false, upwall: false, playtime: false, clickwall: false, pubscale: false, gemiad: false }));
  }, []);
  return status;
}

// Eagerly fetches ALL offerwall URLs in one request so tiles have their URL
// pre-resolved at page-mount — no per-click fetch latency, especially on mobile.
function useOfferwallUrls() {
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    fetch(`${API_BASE}/offerwall/urls`, { credentials: "include" })
      .then(r => r.ok ? r.json() : {})
      .then((d: Record<string, string | null>) => {
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(d)) if (v) out[k] = v;
        setUrls(out);
      })
      .catch(() => {});
  }, []);
  return urls;
}

const BASE = import.meta.env.BASE_URL;
const API_BASE = `${import.meta.env.BASE_URL}api`.replace(/\/+/g, "/").replace(/^\//, "/");

// Open an offerwall in a centered popup window. Used for partners that block
// iframe embedding (e.g. PubScale) — the popup behaves like a floating modal
// from the user's perspective: separate window, centered, sized like a modal,
// no parent navigation chrome. Falls back to a new tab if the popup is blocked.
function openOfferwallPopup(url: string, name: string): void {
  const w = Math.min(480, window.screen.availWidth - 40);
  const h = Math.min(820, window.screen.availHeight - 80);
  const left = Math.max(0, Math.round((window.screen.availWidth  - w) / 2));
  const top  = Math.max(0, Math.round((window.screen.availHeight - h) / 2));
  const features = [
    `width=${w}`, `height=${h}`, `left=${left}`, `top=${top}`,
    "popup=yes", "scrollbars=yes", "resizable=yes",
    "menubar=no", "toolbar=no", "location=no", "status=no",
  ].join(",");
  const win = window.open(url, name, features);
  // Popup blockers / mobile browsers may refuse — fall back to a normal new tab.
  if (!win) window.open(url, "_blank", "noopener,noreferrer");
}


const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.32, ease: [0.25, 0.46, 0.45, 0.94] as const, delay },
});

const CATEGORIES = [
  { id: "", label: "All", icon: Target },
  { id: "games", label: "Games", icon: Gamepad2 },
  { id: "apps", label: "Apps", icon: Smartphone },
  { id: "surveys", label: "Surveys", icon: ClipboardList },
  { id: "videos", label: "Videos", icon: MonitorPlay },
  { id: "shopping", label: "Shopping", icon: ShoppingCart },
];

type Tab = "offerwall" | "featured";

// ── Shared floating modal ────────────────────────────────────────────────────
// The modal is ALWAYS mounted once embedUrl is known (iframe pre-loads in
// the background). `visible` controls whether the user can see it — this way
// tapping a tile reveals an already-loaded offerwall instead of waiting.
function OfferwallModal({
  embedUrl, title, logoNode, onClose, visible, defaultExpanded = false, unsandboxed = false,
}: { embedUrl: string; title: string; logoNode: React.ReactNode; onClose: () => void; visible: boolean; defaultExpanded?: boolean; unsandboxed?: boolean }) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const { setOfferwallOpen } = useOfferwallOpen();

  useEffect(() => {
    if (visible) {
      setOfferwallOpen(true);
      return () => setOfferwallOpen(false);
    }
  }, [visible, setOfferwallOpen]);

  useEffect(() => {
    if (iframeLoaded) return;
    const t = setTimeout(() => setIframeLoaded(true), 5000);
    return () => clearTimeout(t);
  }, [iframeLoaded, embedUrl]);

  const cardClass = expanded
    ? "fixed inset-0 z-[100] flex flex-col"
    : "fixed inset-x-3 bottom-3 top-16 z-[100] flex flex-col sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[480px] sm:bottom-6 sm:top-auto sm:h-[88vh]";

  // Animate backdrop & card in/out without unmounting (iframe stays alive pre-loading)
  const spring = { type: "spring" as const, stiffness: 380, damping: 30 };

  return (
    <>
      {/* Backdrop — always in DOM, animates opacity */}
      <motion.div
        className="fixed inset-0 z-[99]"
        style={{ background: "rgba(0,0,0,0.65)", backdropFilter: "blur(6px)" }}
        animate={{ opacity: visible ? 1 : 0, pointerEvents: visible ? "auto" : "none" } as object}
        initial={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={visible ? onClose : undefined}
      />

      {/* Floating card — always in DOM, animates in/out */}
      <motion.div
        className={`${cardClass} overflow-hidden`}
        style={{
          background: "rgba(10,12,18,0.98)",
          border: "1px solid rgba(255,255,255,0.10)",
          borderRadius: expanded ? 0 : 24,
          boxShadow: "0 32px 80px rgba(0,0,0,0.7)",
          pointerEvents: visible ? "auto" : "none",
        }}
        animate={{ opacity: visible ? 1 : 0, y: visible ? 0 : 40, scale: visible ? 1 : 0.96 }}
        initial={{ opacity: 0, y: 40, scale: 0.96 }}
        transition={spring}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 py-3 shrink-0"
          style={{ borderBottom: "1px solid rgba(255,255,255,0.08)", background: "rgba(15,16,22,0.95)" }}
        >
          {/* Left: logo + title */}
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0">{logoNode}</div>
            <p className="font-display font-bold text-sm">{title}</p>
          </div>

          {/* Right: action buttons */}
          <div className="flex items-center gap-1.5">
            {/* Open in new tab */}
            <motion.a
              href={embedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.10)" }}
              whileHover={{ scale: 1.08, background: "rgba(255,255,255,0.11)" }}
              whileTap={{ scale: 0.92 }}
              title="Open in new tab"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </motion.a>

            {/* Expand / collapse */}
            <motion.button
              onClick={() => setExpanded(e => !e)}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.10)" }}
              whileHover={{ scale: 1.08, background: "rgba(255,255,255,0.11)" }}
              whileTap={{ scale: 0.92 }}
              title={expanded ? "Collapse" : "Expand"}
            >
              {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </motion.button>

            {/* Close */}
            <motion.button
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.10)" }}
              whileHover={{ scale: 1.08, background: "rgba(255,255,255,0.11)" }}
              whileTap={{ scale: 0.92 }}
              title="Close"
            >
              <X className="w-3.5 h-3.5" />
            </motion.button>
          </div>
        </div>

        {/* iframe content */}
        <div className="flex-1 min-h-0 relative bg-white">
          {/* Loading overlay — disappears once iframe fires onLoad */}
          <AnimatePresence>
            {!iframeLoaded && (
              <motion.div
                className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4"
                style={{ background: "rgba(10,12,18,0.98)" }}
                initial={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <motion.div
                  className="w-10 h-10 rounded-full border-2 border-muted border-t-primary"
                  animate={{ rotate: 360 }}
                  transition={{ duration: 0.9, repeat: Infinity, ease: "linear" }}
                />
                <p className="text-sm text-muted-foreground">Loading {title}…</p>
                <motion.a
                  href={embedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border border-border text-muted-foreground hover:text-foreground transition-colors"
                  style={{ background: "rgba(255,255,255,0.05)" }}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 1.5 }}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Taking too long? Open in browser
                </motion.a>
              </motion.div>
            )}
          </AnimatePresence>

          {/* iframe — always rendered, loads in background before modal is shown.
              `unsandboxed` partners (e.g. PubScale) need full iframe permissions because
              their offer-feed page checks for cookies/postMessage that fail in sandboxed
              iframes. Trusted offerwall partners are safe to embed without sandbox. */}
          {unsandboxed ? (
            <iframe
              src={embedUrl}
              title={title}
              className="w-full h-full block"
              style={{ border: 0, padding: 0, margin: 0 }}
              scrolling="yes"
              frameBorder={0}
              loading="eager"
              allow="payment; clipboard-write; accelerometer; autoplay; camera; microphone"
              onLoad={() => setIframeLoaded(true)}
            />
          ) : (
            <iframe
              src={embedUrl}
              title={title}
              className="w-full h-full block"
              style={{ border: 0, padding: 0, margin: 0 }}
              scrolling="yes"
              frameBorder={0}
              loading="eager"
              sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-top-navigation-by-user-activation"
              allow="payment; clipboard-write; accelerometer; autoplay; camera; microphone"
              onLoad={() => setIframeLoaded(true)}
            />
          )}

          {/* Floating bottom-right button — open in new tab */}
          <motion.a
            href={embedUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute bottom-4 right-4 w-11 h-11 rounded-full flex items-center justify-center shadow-2xl"
            style={{
              background: "rgba(15,16,22,0.92)",
              border: "1.5px solid rgba(255,255,255,0.15)",
              backdropFilter: "blur(8px)",
            }}
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.5, type: "spring", stiffness: 400 }}
            whileHover={{ scale: 1.12, boxShadow: "0 8px 32px rgba(0,0,0,0.6)" }}
            whileTap={{ scale: 0.92 }}
            title="Open in new tab"
          >
            <ExternalLink className="w-4 h-4 text-muted-foreground" />
          </motion.a>
        </div>
      </motion.div>
    </>
  );
}

// ── Offerwall partner card ──────────────────────────────────────────────────
type OfferwallPartner = {
  id: string;
  name: string;
  tagline: string;
  offerCount: string;
  avgPayout: string;
  accentColor: string;
  glowColor: string;
  badgeLabel: string;
  badgeBg: string;
  badgeText: string;
  logoNode: React.ReactNode;
  bgPattern: string;
  embedUrl: string | undefined;
  apiEndpoint?: string;
  feedEndpoint?: string;
  openInNewTab?: boolean;
  popupWindow?: boolean;
  sameTab?: boolean;
  defaultExpanded?: boolean;
  unsandboxed?: boolean;
  customHtml?: string;
  setupUrl: string;
  envKey: string;
  statusKey: keyof OfferwallStatus;
};

// ── Pixylabs native feed modal ───────────────────────────────────────────────
type FeedOffer = {
  id: string;
  name: string;
  description: string;
  payout: number;
  category: string;
  imageUrl: string;
  clickUrl: string;
  country: string;
  conversionType: string;
};

function PixylabsFeedModal({
  feedEndpoint, title, logoNode, accentColor, glowColor, onClose,
}: { feedEndpoint: string; title: string; logoNode: React.ReactNode; accentColor: string; glowColor: string; onClose: () => void }) {
  const [offers, setOffers] = useState<FeedOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { setOfferwallOpen } = useOfferwallOpen();

  useEffect(() => {
    setOfferwallOpen(true);
    return () => setOfferwallOpen(false);
  }, [setOfferwallOpen]);

  useEffect(() => {
    fetch(feedEndpoint, { credentials: "include" })
      .then(r => r.json())
      .then((d: { offers?: FeedOffer[]; error?: string }) => {
        if (d.error) throw new Error(d.error);
        setOffers(d.offers ?? []);
      })
      .catch(e => setError(e.message ?? "Failed to load offers"))
      .finally(() => setLoading(false));
  }, [feedEndpoint]);

  const ptsPerDollar = 1000;

  return (
    <>
      <motion.div
        className="fixed inset-0 z-[99]"
        style={{ background: "rgba(0,0,0,0.65)", backdropFilter: "blur(6px)" }}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        className="fixed inset-x-3 bottom-3 top-16 z-[100] flex flex-col sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-[520px] sm:bottom-6 sm:top-auto sm:h-[88vh] overflow-hidden"
        style={{
          background: "rgba(10,12,18,0.98)",
          border: "1px solid rgba(255,255,255,0.10)",
          borderRadius: 24,
          boxShadow: "0 32px 80px rgba(0,0,0,0.7)",
        }}
        initial={{ opacity: 0, y: 40, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 40, scale: 0.96 }}
        transition={{ type: "spring", stiffness: 380, damping: 30 }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)", background: "rgba(15,16,22,0.95)" }}>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0">{logoNode}</div>
            <div>
              <p className="font-display font-bold text-sm">{title}</p>
              <p className="text-[10px] text-muted-foreground">Complete offers to earn points</p>
            </div>
          </div>
          <motion.button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground"
            style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.10)" }}
            whileHover={{ scale: 1.08 }} whileTap={{ scale: 0.92 }}
          >
            <X className="w-3.5 h-3.5" />
          </motion.button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading && (
            <div className="flex flex-col items-center justify-center h-48 gap-3">
              <motion.div
                className="w-9 h-9 rounded-full border-2 border-muted border-t-primary"
                animate={{ rotate: 360 }} transition={{ duration: 0.9, repeat: Infinity, ease: "linear" }}
              />
              <p className="text-sm text-muted-foreground">Loading offers…</p>
            </div>
          )}

          {error && (
            <div className="flex flex-col items-center justify-center h-48 gap-3 text-center">
              <AlertCircle className="w-10 h-10 text-red-400 opacity-60" />
              <p className="text-sm text-muted-foreground">{error}</p>
            </div>
          )}

          {!loading && !error && offers.length === 0 && (
            <div className="flex flex-col items-center justify-center h-48 gap-3 text-center">
              <Gift className="w-10 h-10 text-muted-foreground opacity-40" />
              <p className="text-sm text-muted-foreground">No offers available right now. Check back soon.</p>
            </div>
          )}

          {!loading && !error && offers.map((offer, i) => (
            <motion.a
              key={offer.id}
              href={offer.clickUrl}
              target="_blank"
              rel="noopener noreferrer"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="flex items-center gap-3 p-3 rounded-2xl cursor-pointer group"
              style={{
                background: "rgba(255,255,255,0.04)",
                border: "1px solid rgba(255,255,255,0.08)",
                textDecoration: "none",
              }}
              whileHover={{ background: `${accentColor}12`, borderColor: `${accentColor}40` }}
            >
              {/* Icon / image */}
              <div className="w-14 h-14 rounded-xl shrink-0 overflow-hidden flex items-center justify-center" style={{ background: `${accentColor}20` }}>
                {offer.imageUrl && offer.imageUrl !== "undefined" && offer.imageUrl !== "" ? (
                  <img src={offer.imageUrl} alt={offer.name} className="w-full h-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
                ) : (
                  <span className="text-xl font-black" style={{ color: accentColor }}>{offer.name[0]}</span>
                )}
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm text-white truncate group-hover:text-white">{offer.name}</p>
                {offer.description && <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2">{offer.description}</p>}
                <div className="flex items-center gap-2 mt-1.5">
                  {offer.conversionType && (
                    <span className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full" style={{ background: `${accentColor}25`, color: accentColor }}>
                      {offer.conversionType}
                    </span>
                  )}
                  {offer.category && (
                    <span className="text-[9px] text-muted-foreground">{offer.category}</span>
                  )}
                </div>
              </div>

              {/* Payout */}
              <div className="shrink-0 text-right">
                <p className="font-black text-sm" style={{ color: accentColor }}>
                  +{offer.payout > 0 ? Math.round(offer.payout * ptsPerDollar).toLocaleString() : "?"}
                </p>
                <p className="text-[9px] text-muted-foreground">pts</p>
                <ChevronRight className="w-3.5 h-3.5 text-muted-foreground mt-1 ml-auto group-hover:text-white" />
              </div>
            </motion.a>
          ))}
        </div>
      </motion.div>
    </>
  );
}

type Ripple = { id: number; x: number; y: number };

function PartnerTile({ partner, userId, delay, configured, preloadedUrl, lockedLevel, currentLevel }: { partner: OfferwallPartner; userId?: string; delay?: number; configured?: boolean; preloadedUrl?: string; lockedLevel?: number; currentLevel?: number }) {
  // Server-enforced level gate. When `lockedLevel` is set and the user hasn't
  // reached it, render a frosted overlay and intercept clicks with a friendly
  // message instead of opening the wall.
  const isLocked = !!lockedLevel && (currentLevel ?? 0) < lockedLevel;
  const [open, setOpen] = useState(false);
  const [feedOpen, setFeedOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [shine, setShine] = useState({ x: 50, y: 50 });
  const [fetchedUrl, setFetchedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const cardRef = useRef<HTMLButtonElement>(null);
  const rippleId = useRef(0);
  // Stores the in-flight prefetch promise so the click handler can await it
  // instead of starting a second parallel request.
  const prefetchPromise = useRef<Promise<string> | null>(null);

  // Apply bulk-pre-fetched URL as soon as it arrives (eliminates per-click fetch)
  useEffect(() => {
    if (preloadedUrl && !fetchedUrl) setFetchedUrl(preloadedUrl);
  }, [preloadedUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  const staticUrl = partner.embedUrl
    ? partner.embedUrl.replace("{uid}", encodeURIComponent(userId ?? "guest"))
    : undefined;

  const resolvedUrl = fetchedUrl ?? staticUrl;
  const isReady = !!(staticUrl) || (!!partner.feedEndpoint && configured !== false) || (!!partner.apiEndpoint && configured !== false) || (!!partner.customHtml);

  // ── Prefetch URL on hover (fallback if bulk fetch hasn't resolved yet) ─────
  // Skipped for openInNewTab/popupWindow networks — traffic should only start on explicit user click.
  const startPrefetch = useCallback(() => {
    if (!isReady || !partner.apiEndpoint || partner.openInNewTab || partner.popupWindow || fetchedUrl || prefetchPromise.current) return;
    prefetchPromise.current = (async () => {
      const res = await fetch(partner.apiEndpoint!, { credentials: "include" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: string };
        if (res.status === 503) throw new Error(body.error ?? "This offerwall is not configured yet");
        if (res.status === 401) throw new Error("Please log in to access this offerwall");
        throw new Error(body.error ?? "Failed to load offerwall");
      }
      const data = await res.json() as { url?: string };
      if (!data.url) throw new Error("No URL returned");
      return data.url;
    })();
    prefetchPromise.current
      .then(url => setFetchedUrl(url))
      .catch(() => { prefetchPromise.current = null; });
  }, [isReady, partner.apiEndpoint, fetchedUrl]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({ x: (py - 0.5) * -18, y: (px - 0.5) * 18 });
    setShine({ x: px * 100, y: py * 100 });
  }, []);

  const handleMouseLeave = useCallback(() => {
    setHovered(false);
    setTilt({ x: 0, y: 0 });
    setShine({ x: 50, y: 50 });
  }, []);

  const handleClick = useCallback(async (e: React.MouseEvent<HTMLButtonElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    const id = ++rippleId.current;
    setRipples(prev => [...prev, { id, x, y }]);
    setTimeout(() => setRipples(prev => prev.filter(r => r.id !== id)), 700);

    if (isLocked) {
      setFetchError(`Reach Level ${lockedLevel} to unlock ${partner.name}. You're currently Level ${currentLevel ?? 1}.`);
      setTimeout(() => setFetchError(null), 4500);
      return;
    }

    if (!isReady) return;

    // Feed-based offerwall (e.g. Pixylabs/Skylup) — no iframe, show native offer list
    if (partner.feedEndpoint) {
      setFeedOpen(true);
      return;
    }

    // Custom HTML/JS — render sandboxed srcdoc iframe
    if (partner.customHtml) {
      setOpen(true);
      return;
    }

    if (staticUrl) {
      setOpen(true);
      return;
    }

    if (partner.apiEndpoint) {
      // URL already resolved from prefetch — open immediately
      if (fetchedUrl) {
        if (partner.sameTab) { window.location.href = fetchedUrl; return; }
        if (partner.popupWindow) { openOfferwallPopup(fetchedUrl, partner.name); return; }
        if (partner.openInNewTab) { window.open(fetchedUrl, "_blank", "noopener,noreferrer"); return; }
        setOpen(true);
        return;
      }

      setLoading(true);
      setFetchError(null);

      try {
        // If a prefetch is already in flight (started on hover), await it instead
        // of making a duplicate request — avoids the double-fetch and opens faster.
        const url = prefetchPromise.current
          ? await prefetchPromise.current
          : await (async () => {
              const res = await fetch(partner.apiEndpoint!, { credentials: "include" });
              if (!res.ok) {
                const body = await res.json().catch(() => ({})) as { error?: string };
                if (res.status === 503) throw new Error(body.error ?? "This offerwall is not configured yet");
                if (res.status === 401) throw new Error("Please log in to access this offerwall");
                throw new Error(body.error ?? "Failed to load offerwall");
              }
              const data = await res.json() as { url?: string };
              if (!data.url) throw new Error("No URL returned");
              return data.url;
            })();

        setFetchedUrl(url);
        if (partner.sameTab) { window.location.href = url; return; }
        if (partner.popupWindow) { openOfferwallPopup(url, partner.name); return; }
        if (partner.openInNewTab) { window.open(url, "_blank", "noopener,noreferrer"); return; }
        setOpen(true);
      } catch (err) {
        prefetchPromise.current = null; // allow future retry
        setFetchError(err instanceof Error ? err.message : "Could not load offerwall");
      } finally {
        setLoading(false);
      }
    }
  }, [isReady, staticUrl, fetchedUrl, partner.feedEndpoint, partner.apiEndpoint]);

  return (
    <>
      <motion.button
        ref={cardRef}
        onClick={handleClick}
        onMouseMove={handleMouseMove}
        onMouseEnter={() => { setHovered(true); startPrefetch(); }}
        onMouseLeave={handleMouseLeave}
        initial={{ opacity: 0, scale: 0.88, y: 28 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 320, damping: 24, delay: delay ?? 0 }}
        whileTap={{ scale: 0.96 }}
        className="relative w-full aspect-square rounded-3xl overflow-hidden flex flex-col items-center justify-between p-5 text-left select-none"
        style={{
          background: partner.bgPattern,
          border: `1.5px solid ${hovered ? partner.accentColor + "80" : partner.accentColor + "38"}`,
          boxShadow: hovered
            ? `0 0 0 1px ${partner.accentColor}30, 0 20px 80px ${partner.glowColor}, 0 4px 24px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.10)`
            : `0 8px 40px ${partner.glowColor}, 0 2px 12px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.06)`,
          cursor: isReady ? "pointer" : "default",
          transform: `perspective(700px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
          transition: hovered
            ? "border-color 0.15s, box-shadow 0.15s, transform 0.08s"
            : "border-color 0.4s, box-shadow 0.4s, transform 0.55s cubic-bezier(0.25,0.46,0.45,0.94)",
          willChange: "transform",
        }}
      >
        {/* Static ambient top glow */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(ellipse 75% 50% at 50% -10%, ${partner.accentColor}32 0%, transparent 70%)`,
          }}
        />

        {/* Mouse-tracking specular shine */}
        <div
          className="absolute inset-0 pointer-events-none rounded-3xl transition-opacity duration-200"
          style={{
            background: `radial-gradient(circle 120px at ${shine.x}% ${shine.y}%, rgba(255,255,255,${hovered ? "0.10" : "0"}) 0%, transparent 70%)`,
            opacity: hovered ? 1 : 0,
          }}
        />

        {/* Hover sweep shimmer */}
        <div
          className="absolute inset-0 pointer-events-none rounded-3xl overflow-hidden"
          style={{ opacity: hovered ? 1 : 0, transition: "opacity 0.3s" }}
        >
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(105deg, transparent 30%, rgba(255,255,255,0.06) 50%, transparent 70%)`,
              transform: hovered ? "translateX(100%)" : "translateX(-100%)",
              transition: hovered ? "transform 0.65s ease" : "none",
            }}
          />
        </div>

        {/* Click ripples */}
        {ripples.map(r => (
          <span
            key={r.id}
            className="absolute rounded-full pointer-events-none"
            style={{
              left: `${r.x}%`,
              top: `${r.y}%`,
              width: 8,
              height: 8,
              marginLeft: -4,
              marginTop: -4,
              background: partner.accentColor + "70",
              animation: "rippleOut 0.65s ease-out forwards",
            }}
          />
        ))}

        {/* Top row: badge + status */}
        <div className="relative z-10 w-full flex items-start justify-between">
          <div
            className="tile-badge flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest"
            style={{
              background: partner.badgeBg,
              color: partner.badgeText,
              boxShadow: `0 0 12px ${partner.glowColor}`,
            }}
          >
            {partner.badgeLabel === "Premium" ? <Star className="w-2.5 h-2.5 fill-current" /> : <Zap className="w-2.5 h-2.5 fill-current" />}
            {partner.badgeLabel}
          </div>

          {isReady ? (
            <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30">
              <span className="tile-live-dot w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span className="text-[9px] font-bold text-emerald-400 uppercase tracking-wide">Live</span>
            </div>
          ) : (
            <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-yellow-500/12 border border-yellow-500/25">
              <AlertCircle className="w-3 h-3 text-yellow-400" />
              <span className="text-[9px] font-bold text-yellow-400 uppercase tracking-wide">Setup</span>
            </div>
          )}
        </div>

        {/* Center: floating logo */}
        <div className="tile-float relative z-10 flex items-center justify-center">
          <div
            className="w-24 h-24 rounded-3xl overflow-hidden"
            style={{
              boxShadow: hovered
                ? `0 0 60px ${partner.accentColor}90, 0 12px 40px rgba(0,0,0,0.5)`
                : `0 0 32px ${partner.glowColor}, 0 8px 28px rgba(0,0,0,0.4)`,
              transition: "box-shadow 0.25s",
            }}
          >
            {partner.logoNode}
          </div>
          {/* Pulsing glow halo — blur lives on parent, not the animated element */}
          <div className="absolute rounded-full pointer-events-none" style={{ width: 130, height: 130, zIndex: -1, filter: "blur(24px)" }}>
            <div
              className="tile-halo w-full h-full rounded-full"
              style={{ background: partner.accentColor + "55" }}
            />
          </div>
        </div>

        {/* Bottom: name + rate */}
        <div className="relative z-10 w-full">
          <p className="font-display font-black text-lg text-white leading-tight">{partner.name}</p>
          <div className="flex items-center gap-1.5 mt-1.5">
            <div
              className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wide"
              style={{
                background: `${partner.accentColor}1f`,
                border: `1px solid ${partner.accentColor}55`,
                color: partner.accentColor,
              }}
            >
              <span>{partner.offerCount}</span>
              <span className="opacity-70">offers</span>
            </div>
            <div
              className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wide"
              style={{
                background: "rgba(16,185,129,0.14)",
                border: "1px solid rgba(16,185,129,0.40)",
                color: "#10b981",
              }}
            >
              <span>up to {partner.avgPayout}</span>
            </div>
          </div>
          {loading && (
            <div className="flex items-center gap-1.5 mt-1">
              <motion.span animate={{ rotate: 360 }} transition={{ duration: 0.8, repeat: Infinity, ease: "linear" }} className="inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full" style={{ color: partner.accentColor }} />
              <span className="text-[10px] text-white/50">Loading…</span>
            </div>
          )}
          {fetchError && (
            <p className="text-[10px] text-red-400 mt-1">{fetchError}</p>
          )}
        </div>

        {/* Level lock overlay — frosted glass with animated lock icon */}
        {isLocked && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 rounded-3xl pointer-events-none"
            style={{
              background: "rgba(0,0,0,0.55)",
              backdropFilter: "blur(6px) saturate(0.7)",
              WebkitBackdropFilter: "blur(6px) saturate(0.7)",
            }}
          >
            <motion.div
              animate={{ y: [0, -4, 0], rotate: [0, -3, 3, 0] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
              className="w-12 h-12 rounded-2xl flex items-center justify-center"
              style={{
                background: "linear-gradient(135deg, #fbbf24, #f59e0b)",
                boxShadow: "0 0 24px rgba(251,191,36,0.55), inset 0 1px 0 rgba(255,255,255,0.4)",
              }}
            >
              <Lock size={20} className="text-black" strokeWidth={2.5} />
            </motion.div>
            <div className="text-center px-2">
              <p className="text-[10px] uppercase tracking-widest text-amber-400 font-black">Locked</p>
              <p className="text-xs text-white font-bold mt-0.5 leading-tight">
                Reach Level {lockedLevel}
              </p>
              <p className="text-[10px] text-white/60 mt-1">
                You're Lv {currentLevel ?? 1}
              </p>
            </div>
          </motion.div>
        )}
      </motion.button>

      {/* Always mount once URL is known — iframe pre-loads in background.
          `visible` flips on tap so the already-loaded content appears instantly.
          Explicitly excluded for openInNewTab networks to prevent hidden iframe loading. */}
      {resolvedUrl && !partner.feedEndpoint && !partner.customHtml && !partner.openInNewTab && !partner.popupWindow && (
        <OfferwallModal
          embedUrl={resolvedUrl}
          title={partner.name}
          logoNode={partner.logoNode}
          onClose={() => setOpen(false)}
          visible={open}
          defaultExpanded={partner.defaultExpanded}
          unsandboxed={partner.unsandboxed}
        />
      )}

      {/* Custom HTML/JS — sandboxed srcdoc iframe rendered in the same modal shell */}
      <AnimatePresence>
        {open && partner.customHtml && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex flex-col"
            style={{ background: "rgba(0,0,0,0.92)", backdropFilter: "blur(6px)" }}
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10 shrink-0">
              <div className="w-8 h-8 rounded-xl overflow-hidden">{partner.logoNode}</div>
              <span className="font-bold text-sm">{partner.name}</span>
              <button
                onClick={() => setOpen(false)}
                className="ml-auto text-xs px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
              >
                Close
              </button>
            </div>
            {/* SECURITY: allow-same-origin is intentionally omitted — combining it with
                allow-scripts would collapse the sandbox boundary and expose the parent
                page's origin to untrusted script. Scripts run in a null origin (isolated). */}
            <iframe
              title={partner.name}
              srcDoc={partner.customHtml}
              sandbox="allow-scripts allow-popups allow-forms allow-popups-to-escape-sandbox"
              className="flex-1 w-full border-0 bg-white"
              referrerPolicy="no-referrer"
            />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {feedOpen && partner.feedEndpoint && (
          <PixylabsFeedModal
            feedEndpoint={partner.feedEndpoint}
            title={partner.name}
            logoNode={partner.logoNode}
            accentColor={partner.accentColor}
            glowColor={partner.glowColor}
            onClose={() => setFeedOpen(false)}
          />
        )}
      </AnimatePresence>
    </>
  );
}

// ── Partner data ────────────────────────────────────────────────────────────
// NOTE: Other offerwall networks (FlexWall, Playtime, Zadfly, Offery, Pixylabs,
// Adswedmedia, Taskwall, UpWall, Ovnix, Clickwall, MMWall, AdToGame) were
// removed on 2026-04-22 and will be re-integrated. Branding metadata is preserved
// in `attached_assets/offerwall_reference/README.md`.
function buildPartners(): OfferwallPartner[] {
  return [
    {
      id: "adtowall",
      name: "AdTowall",
      tagline: "Top-converting offer network",
      accentColor: "#06b6d4",
      glowColor: "rgba(6,182,212,0.30)",
      badgeLabel: "Live",
      badgeBg: "linear-gradient(135deg, #0891b2, #06b6d4)",
      badgeText: "#fff",
      offerCount: "400+",
      avgPayout: "$6.50",
      bgPattern: "linear-gradient(145deg, #020f14 0%, #051e26 50%, #020f14 100%)",
      logoNode: (
        <div
          className="w-full h-full flex items-center justify-center rounded-lg p-1"
          style={{ background: "linear-gradient(145deg, #ffffff 0%, #e0f7fa 100%)", boxShadow: "inset 0 0 0 1px rgba(6,182,212,0.45), 0 4px 12px rgba(6,182,212,0.25)" }}
        >
          <img src={`${BASE}adtowall-logo.png`} alt="AdTowall" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/adtowall-url`,
      setupUrl: "https://adtowall.com",
      envKey: "ADTOWALL_API_KEY",
      statusKey: "adtowall" as const,
    },
    {
      id: "offery",
      name: "Offery",
      tagline: "Surveys, installs & high-reward tasks",
      accentColor: "#00f0c8",
      glowColor: "rgba(0,240,200,0.30)",
      badgeLabel: "New",
      badgeBg: "linear-gradient(135deg, #00b894, #00f0c8)",
      badgeText: "#001a16",
      offerCount: "100+",
      avgPayout: "$5.00",
      bgPattern: "linear-gradient(145deg, #001a16 0%, #002b22 50%, #001a16 100%)",
      logoNode: (
        <div className="w-full h-full flex items-center justify-center bg-black rounded-lg p-1">
          <img src={`${BASE}offery-logo.png`} alt="Offery" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/offery-url`,
      setupUrl: "https://offery.io",
      envKey: "OFFERY_API_KEY",
      statusKey: "offery" as const,
    },
    {
      id: "pixylabs",
      name: "Pixylabs",
      tagline: "Creative offers, real rewards",
      accentColor: "#f97316",
      glowColor: "rgba(249,115,22,0.30)",
      badgeLabel: "Hot",
      badgeBg: "linear-gradient(135deg, #ea580c, #f97316)",
      badgeText: "#fff",
      offerCount: "200+",
      avgPayout: "$4.20",
      bgPattern: "linear-gradient(145deg, #1a0a00 0%, #2d1300 50%, #1a0a00 100%)",
      logoNode: (
        <div
          className="w-full h-full flex items-center justify-center rounded-lg p-1"
          style={{ background: "radial-gradient(circle at 50% 35%, #341700 0%, #160800 100%)", boxShadow: "inset 0 0 0 1px rgba(249,115,22,0.30)" }}
        >
          <img src={`${BASE}pixylabs-logo.png`} alt="Pixylabs" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/pixylabs-url`,
      setupUrl: "https://pixylabs.co",
      envKey: "PIXYLABS_PUBLISHER_ID",
      statusKey: "pixylabs" as const,
    },
    {
      id: "adswedmedia",
      name: "AdSwedMedia",
      tagline: "Brand campaigns, global reach",
      accentColor: "#3b82f6",
      glowColor: "rgba(59,130,246,0.30)",
      badgeLabel: "Premium",
      badgeBg: "linear-gradient(135deg, #2563eb, #3b82f6)",
      badgeText: "#fff",
      offerCount: "300+",
      avgPayout: "$3.80",
      bgPattern: "linear-gradient(145deg, #00091a 0%, #001633 50%, #00091a 100%)",
      logoNode: (
        <div
          className="w-full h-full flex items-center justify-center rounded-lg p-1"
          style={{ background: "radial-gradient(circle at 50% 35%, #001a3d 0%, #00060f 100%)", boxShadow: "inset 0 0 0 1px rgba(59,130,246,0.30)" }}
        >
          <img src={`${BASE}adswedmedia-logo.png`} alt="AdSwedMedia" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/adswedmedia-url`,
      setupUrl: "https://adswedmedia.com",
      envKey: "ADSWEDMEDIA_PUBLIC_KEY",
      statusKey: "adswedmedia" as const,
    },
    {
      id: "ovnix",
      name: "Ovnix",
      tagline: "Fresh offers, fast payouts",
      accentColor: "#f59e0b",
      glowColor: "rgba(245,158,11,0.30)",
      badgeLabel: "New",
      badgeBg: "linear-gradient(135deg, #d97706, #f59e0b)",
      badgeText: "#fff",
      offerCount: "150+",
      avgPayout: "$2.90",
      bgPattern: "linear-gradient(145deg, #1a0f00 0%, #2d1c00 50%, #1a0f00 100%)",
      logoNode: (
        <div
          className="w-full h-full flex items-center justify-center rounded-lg p-1"
          style={{ background: "radial-gradient(circle at 50% 35%, #2d1c00 0%, #110a00 100%)", boxShadow: "inset 0 0 0 1px rgba(245,158,11,0.30)" }}
        >
          <img src={`${BASE}ovnix-logo.png`} alt="Ovnix" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/ovnix-url`,
      setupUrl: "https://ovnix.io",
      envKey: "OVNIX_PUBLISHER_KEY",
      statusKey: "ovnix" as const,
    },
    {
      id: "zadfly",
      name: "Zadfly",
      tagline: "Localized offers worldwide",
      accentColor: "#a855f7",
      glowColor: "rgba(168,85,247,0.30)",
      badgeLabel: "Global",
      badgeBg: "linear-gradient(135deg, #7e22ce, #a855f7)",
      badgeText: "#fff",
      offerCount: "400+",
      avgPayout: "$3.10",
      bgPattern: "linear-gradient(145deg, #14001a 0%, #260033 50%, #14001a 100%)",
      logoNode: (
        <div
          className="w-full h-full flex items-center justify-center rounded-lg p-1"
          style={{ background: "radial-gradient(circle at 50% 35%, #2a0040 0%, #100018 100%)", boxShadow: "inset 0 0 0 1px rgba(168,85,247,0.30)" }}
        >
          <img src={`${BASE}zadfly-logo.png`} alt="Zadfly" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/zadfly-url`,
      setupUrl: "https://zadfly.com",
      envKey: "ZADFLY_API_KEY",
      statusKey: "zadfly" as const,
    },
    {
      id: "taskwall",
      name: "TaskWall",
      tagline: "Tasks, surveys & quick wins",
      accentColor: "#1da1f2",
      glowColor: "rgba(29,161,242,0.30)",
      badgeLabel: "Live",
      badgeBg: "linear-gradient(135deg, #0d6db5, #1da1f2)",
      badgeText: "#fff",
      offerCount: "250+",
      avgPayout: "$3.40",
      bgPattern: "linear-gradient(145deg, #001022 0%, #002340 50%, #001022 100%)",
      logoNode: (
        <div
          className="w-full h-full flex items-center justify-center"
          style={{ filter: "drop-shadow(0 6px 14px rgba(29,161,242,0.45))" }}
        >
          <img src={`${BASE}taskwall-logo.png`} alt="TaskWall" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/taskwall-url`,
      setupUrl: "https://taskwall.io",
      envKey: "TASKWALL_APP_ID",
      statusKey: "taskwall" as const,
    },
    {
      id: "upwall",
      name: "UpWall",
      tagline: "Climb up. Earn more.",
      accentColor: "#22c55e",
      glowColor: "rgba(34,197,94,0.30)",
      badgeLabel: "Live",
      badgeBg: "linear-gradient(135deg, #15803d, #22c55e)",
      badgeText: "#fff",
      offerCount: "200+",
      avgPayout: "$3.20",
      bgPattern: "linear-gradient(145deg, #001a0d 0%, #002b14 50%, #001a0d 100%)",
      logoNode: (
        <div
          className="w-full h-full flex items-center justify-center"
          style={{ filter: "drop-shadow(0 6px 14px rgba(34,197,94,0.45))" }}
        >
          <img src={`${BASE}upwall-logo.webp`} alt="UpWall" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/upwall-url`,
      setupUrl: "https://upwall.io",
      envKey: "UPWALL_APP_ID",
      statusKey: "upwall" as const,
    },
    {
      id: "playtime",
      name: "Playtime Ads",
      tagline: "Play. Complete. Get paid.",
      accentColor: "#a855f7",
      glowColor: "rgba(168,85,247,0.30)",
      badgeLabel: "Live",
      badgeBg: "linear-gradient(135deg, #6b21a8, #a855f7)",
      badgeText: "#fff",
      offerCount: "300+",
      avgPayout: "$2.90",
      bgPattern: "linear-gradient(145deg, #190029 0%, #2b0040 50%, #190029 100%)",
      logoNode: (
        <div
          className="w-full h-full flex items-center justify-center"
          style={{ filter: "drop-shadow(0 6px 14px rgba(168,85,247,0.55))" }}
        >
          <img src={`${BASE}playtime-logo.png`} alt="Playtime Ads" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/playtime-url`,
      setupUrl: "https://playtimeads.com",
      envKey: "PLAYTIME_APP_ID",
      statusKey: "playtime" as const,
    },
    {
      id: "clickwall",
      name: "ClickWall",
      tagline: "One click. Real cash.",
      accentColor: "#f97316",
      glowColor: "rgba(249,115,22,0.30)",
      badgeLabel: "Live",
      badgeBg: "linear-gradient(135deg, #c2410c, #f97316)",
      badgeText: "#fff",
      offerCount: "180+",
      avgPayout: "$2.50",
      bgPattern: "linear-gradient(145deg, #1f0a00 0%, #331305 50%, #1f0a00 100%)",
      logoNode: (
        <div
          className="w-full h-full flex items-center justify-center rounded-2xl p-1"
          style={{
            background: "radial-gradient(circle at 30% 30%, #fed7aa 0%, #fb923c 55%, #ea580c 100%)",
            boxShadow: "inset 0 0 0 1px rgba(254,215,170,0.55), 0 6px 14px rgba(249,115,22,0.45)",
          }}
        >
          <img src={`${BASE}clickwall-logo.png`} alt="ClickWall" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/clickwall-url`,
      setupUrl: "https://clickwall.net",
      envKey: "CLICKWALL_APP_ID",
      statusKey: "clickwall" as const,
    },
    {
      id: "pubscale",
      name: "PubScale",
      tagline: "Premium global offers & rewards",
      accentColor: "#14b8a6",
      glowColor: "rgba(20,184,166,0.30)",
      badgeLabel: "New",
      badgeBg: "linear-gradient(135deg, #0d9488, #14b8a6)",
      badgeText: "#fff",
      offerCount: "500+",
      avgPayout: "$4.80",
      bgPattern: "linear-gradient(145deg, #001a17 0%, #002b25 50%, #001a17 100%)",
      logoNode: (
        <div
          className="w-full h-full flex items-center justify-center rounded-lg p-1"
          style={{ background: "linear-gradient(145deg, #ecfdf5 0%, #d1faf0 100%)", boxShadow: "inset 0 0 0 1px rgba(20,184,166,0.45), 0 4px 12px rgba(20,184,166,0.30)" }}
        >
          <img src={`${BASE}pubscale-logo.webp`} alt="PubScale" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/pubscale-url`,
      // PubScale blocks iframe embedding (anti-fraud). Navigate the current tab so
      // the browser's native back arrow (top-left) returns the user to WinWi in one tap.
      // The offers page is a SPA route so state is restored instantly on back.
      sameTab: true,
      setupUrl: "https://pubscale.com",
      envKey: "PUBSCALE_APP_ID",
      statusKey: "pubscale" as const,
    },
    {
      id: "gemiad",
      name: "GemiAd",
      tagline: "Earn big with GemiAd offers",
      accentColor: "#7c3aed",
      glowColor: "rgba(124,58,237,0.30)",
      badgeLabel: "New",
      badgeBg: "linear-gradient(135deg, #5b21b6, #7c3aed)",
      badgeText: "#fff",
      offerCount: "300+",
      avgPayout: "$3.50",
      bgPattern: "linear-gradient(145deg, #120029 0%, #1e0040 50%, #120029 100%)",
      logoNode: (
        <div
          className="w-full h-full flex items-center justify-center rounded-lg p-2"
          style={{ background: "#fff", boxShadow: "inset 0 0 0 1px rgba(124,58,237,0.30), 0 4px 12px rgba(124,58,237,0.25)" }}
        >
          <img src={`${BASE}gemiad-logo.png`} alt="GemiAd" className="w-full h-full object-contain" />
        </div>
      ),
      embedUrl: undefined,
      apiEndpoint: `${API_BASE}/offerwall/gemiad-url`,
      setupUrl: "https://dashboard.gemiad.com",
      envKey: "GEMIAD_PLACEMENT_ID",
      statusKey: "gemiad" as const,
    },
  ];
}

// ── Main Offers page ────────────────────────────────────────────────────────
export default function Offers() {
  const [tab, setTab] = useState<Tab>("offerwall");
  const [category, setCategory] = useState<string>("");
  const { data, isLoading } = useListOffers({ category, limit: 50 });
  const { user } = useAuth();
  const allBuiltInPartners = buildPartners();
  const offerwallStatus = useOfferwallStatus();
  const { data: userLevel } = useUserLevel();
  // Batch-prefetch all offerwall URLs at mount — tiles receive pre-resolved URLs
  // so there's zero fetch delay when the user taps any tile.
  const preloadedUrls = useOfferwallUrls();

  // Apply admin visibility + sort order settings to built-in partners
  const builtInPartners = (() => {
    const settings = offerwallStatus?._settings ?? {};
    return allBuiltInPartners
      .filter(p => settings[p.id]?.isVisible !== false)
      .sort((a, b) => {
        const aOrder = settings[a.id]?.sortOrder ?? 999;
        const bOrder = settings[b.id]?.sortOrder ?? 999;
        return aOrder - bOrder;
      });
  })();

  return (
    <AppLayout>
      <div className="space-y-6 pb-10">

        {/* Page Header */}
        <motion.div {...fadeUp(0)}>
          <h1 className="text-4xl font-display font-bold mb-2">Earn Money</h1>
          <p className="text-muted-foreground text-lg">Choose how you want to earn today.</p>
        </motion.div>

        {/* Tab switcher */}
        <motion.div {...fadeUp(0.06)} className="flex gap-3 flex-wrap">
          {[
            { id: "offerwall" as Tab, label: "Offerwall", icon: Layers },
            { id: "featured" as Tab, label: "Featured Offers", icon: LayoutGrid },
          ].map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2.5 px-6 py-3.5 rounded-2xl font-semibold text-sm transition-all border ${
                tab === t.id
                  ? "bg-primary text-primary-foreground border-primary shadow-[0_0_20px_rgba(16,185,129,0.35)]"
                  : "bg-card text-muted-foreground border-border hover:bg-secondary hover:text-foreground"
              }`}
            >
              <t.icon className="w-4 h-4" />
              {t.label}
            </button>
          ))}
        </motion.div>

        {/* Both tab panels stay mounted — CSS hides the inactive one instantly.
            No exit-animation delay (AnimatePresence mode="wait" caused ~250ms lag). */}

        {/* ── OFFERWALL TAB ── */}
        <div className={tab === "offerwall" ? "" : "hidden"}>
          {/* Partner tiles — responsive grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {builtInPartners.map((p, i) => {
              const lockedLevel = offerwallStatus?._locks?.[p.id]?.requiredLevel;
              return (
                <PartnerTile
                  key={p.id}
                  partner={p}
                  userId={user?.id}
                  delay={i * 0.08}
                  configured={offerwallStatus ? offerwallStatus[p.statusKey] : undefined}
                  preloadedUrl={preloadedUrls[p.id]}
                  lockedLevel={lockedLevel}
                  currentLevel={userLevel?.level}
                />
              );
            })}
          </div>
        </div>

        {/* ── FEATURED OFFERS TAB ── */}
        <div className={tab === "featured" ? "space-y-5" : "hidden"}>
          {/* Category filters */}
          <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-hide -mx-4 px-4 sm:mx-0 sm:px-0">
            {CATEGORIES.map(c => {
              const isActive = category === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => setCategory(c.id)}
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl font-medium whitespace-nowrap transition-all border
                    ${isActive
                      ? "bg-primary text-primary-foreground border-primary shadow-[0_0_15px_rgba(16,185,129,0.3)]"
                      : "bg-card text-muted-foreground border-border hover:bg-secondary hover:text-foreground"
                    }`}
                >
                  <c.icon className={`w-4 h-4 ${isActive ? "text-primary-foreground" : "text-muted-foreground"}`} />
                  {c.label}
                </button>
              );
            })}
          </div>

          {/* Offers Grid */}
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {[1,2,3,4,5,6].map(i => (
                <div key={i} className="h-48 bg-card rounded-3xl animate-pulse border border-border" />
              ))}
            </div>
          ) : data?.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 bg-card rounded-3xl border border-border text-center px-4">
              <Target className="w-14 h-14 text-muted-foreground mb-4 opacity-40" />
              <h3 className="text-xl font-bold font-display mb-2">No offers found</h3>
              <p className="text-muted-foreground max-w-md">No offers in this category right now. Try another or check back later.</p>
            </div>
          ) : (
            <motion.div
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6"
              initial="hidden"
              animate="visible"
              variants={{
                hidden: {},
                visible: { transition: { staggerChildren: 0.06 } },
              }}
            >
              {data?.items.map(offer => (
                <motion.div
                  key={offer.id}
                  variants={{
                    hidden: { opacity: 0, y: 18 },
                    visible: { opacity: 1, y: 0, transition: { duration: 0.28, ease: "easeOut" } },
                  }}
                >
                  <OfferCard offer={offer} />
                </motion.div>
              ))}
            </motion.div>
          )}
        </div>

      </div>
    </AppLayout>
  );
}
