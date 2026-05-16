import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { format, formatDistanceToNow } from "date-fns";
import {
  X, ShieldCheck, ShieldAlert, Shield, Loader2, Check, Ban,
  AlertTriangle, Info, User, Wallet, Globe, Clock, Activity,
  ChevronDown, ChevronUp, Clipboard, UserX, CheckCircle2
} from "lucide-react";

const API = `${import.meta.env.BASE_URL}api`.replace(/\/+/g, "/").replace(/^\//, "/");

// ─── Types ────────────────────────────────────────────────────────────────────

interface Completion {
  id: number;
  offerName: string;
  network: string;
  startTime: string | null;
  completionTime: string;
  completionTimeSec: number | null;
  amount: number;
  status: string;
  ip: string | null;
  userAgent: string | null;
}

interface AiAnalysis {
  riskScore: number;
  trustScore: number;
  fraudType: string;
  confidenceLevel: "low" | "medium" | "high";
  flags: string[];
  recommendation: "allow" | "monitor" | "limit" | "suspend" | "ban";
  reason: string;
}

interface ReviewData {
  withdrawal: {
    id: number;
    amount: number;
    method: string;
    address: string;
    status: string;
    adminNote: string | null;
    createdAt: string;
  };
  user: {
    id: string;
    email: string | null;
    firstName: string | null;
    lastName: string | null;
    createdAt: string | null;
    status: string;
    riskScore: number;
    trustScore: number;
    fraudFlag: boolean;
    lastIp: string | null;
    totalEarned: number;
    balance: number;
    lastAnalysisAt: string | null;
    totalWithdrawals: number;
  };
  completions: Completion[];
  ipHistory: { ip: string | null; lastSeen: string }[];
  uniqueIps24h: number;
  fraudHistory: {
    id: number;
    type: string;
    severity: string;
    details: string;
    resolved: boolean;
    createdAt: string;
  }[];
  aiAnalysis: AiAnalysis | null;
  auditLogs: {
    id: number;
    adminEmail: string;
    action: string;
    details: unknown;
    createdAt: string;
  }[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function riskLevel(score: number): "low" | "medium" | "high" {
  return score >= 60 ? "high" : score >= 30 ? "medium" : "low";
}

function fmtSec(sec: number | null) {
  if (sec === null) return "—";
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60), s = sec % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

function fmtDuration(sec: number | null): string {
  if (sec === null) return "Unknown duration";
  if (sec < 60) return `${sec} sec`;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return s > 0 ? `${h} hr ${m} min ${s} sec` : m > 0 ? `${h} hr ${m} min` : `${h} hr`;
  return s > 0 ? `${m} min ${s} sec` : `${m} min`;
}

function fmtMethod(m: string) {
  return m.replace("crypto_", "").toUpperCase();
}

const RISK_CFG = {
  low:    { color: "#34d399", bg: "rgba(52,211,153,0.10)",  border: "rgba(52,211,153,0.28)", glow: "rgba(52,211,153,0.4)",  label: "SAFE",      Icon: ShieldCheck },
  medium: { color: "#fbbf24", bg: "rgba(251,191,36,0.10)",  border: "rgba(251,191,36,0.28)", glow: "rgba(251,191,36,0.4)",  label: "SUSPICIOUS", Icon: Shield },
  high:   { color: "#f87171", bg: "rgba(248,113,113,0.10)", border: "rgba(248,113,113,0.28)", glow: "rgba(248,113,113,0.4)", label: "HIGH RISK", Icon: ShieldAlert },
};

const ACTION_CFG = {
  allow:   { color: "#34d399", label: "ALLOW",   bg: "rgba(52,211,153,0.12)"   },
  monitor: { color: "#60a5fa", label: "MONITOR", bg: "rgba(96,165,250,0.12)"   },
  limit:   { color: "#fbbf24", label: "REVIEW",  bg: "rgba(251,191,36,0.12)"   },
  suspend: { color: "#fb923c", label: "REVIEW",  bg: "rgba(251,146,60,0.12)"   },
  ban:     { color: "#f87171", label: "REJECT",  bg: "rgba(248,113,113,0.12)"  },
};

function ScoreRing({ score, label, color }: { score: number; label: string; color: string }) {
  const R = 22, SW = 4, SIZE = 56;
  const circ = 2 * Math.PI * R;
  const [displayed, setDisplayed] = useState(0);
  useEffect(() => {
    setDisplayed(0);
    const t0 = Date.now();
    const run = () => {
      const p = Math.min((Date.now() - t0) / 1200, 1);
      const ease = 1 - Math.pow(2, -10 * p);
      setDisplayed(Math.round(ease * score));
      if (p < 1) requestAnimationFrame(run);
    };
    const id = setTimeout(() => requestAnimationFrame(run), 150);
    return () => clearTimeout(id);
  }, [score]);
  const offset = circ * (1 - displayed / 100);
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative flex items-center justify-center" style={{ width: SIZE, height: SIZE }}>
        <svg width={SIZE} height={SIZE} style={{ transform: "rotate(-90deg)" }}>
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={SW} />
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke={color} strokeWidth={SW}
            strokeLinecap="round" strokeDasharray={`${circ} ${circ}`} strokeDashoffset={offset}
            style={{ filter: `drop-shadow(0 0 4px ${color})`, transition: "stroke 0.2s" }} />
        </svg>
        <span className="absolute text-xs font-black tabular-nums" style={{ color }}>{displayed}</span>
      </div>
      <span className="text-[10px] text-white/40 uppercase tracking-wider font-bold">{label}</span>
    </div>
  );
}

function Pill({ label, color, bg, border }: { label: string; color: string; bg: string; border: string }) {
  return (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
      style={{ color, background: bg, border: `1px solid ${border}` }}>
      {label}
    </span>
  );
}

function Section({ title, icon: Icon, children, defaultOpen = true }: {
  title: string; icon: React.ElementType; children: React.ReactNode; defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-white/[0.06] rounded-2xl overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-white/[0.03] transition-colors"
        style={{ background: "rgba(255,255,255,0.02)" }}>
        <div className="flex items-center gap-2">
          <Icon className="w-4 h-4 text-emerald-400/70" />
          <span className="text-sm font-semibold text-white/80">{title}</span>
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-white/30" /> : <ChevronDown className="w-4 h-4 text-white/30" />}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden">
            <div className="px-4 pb-4 pt-1">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Main Modal ───────────────────────────────────────────────────────────────

interface Props {
  withdrawalId: number;
  onClose: () => void;
  onActionComplete: () => void;
}

export function WithdrawalReviewModal({ withdrawalId, onClose, onActionComplete }: Props) {
  const [data, setData] = useState<ReviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [aiLoading, setAiLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [acting, setActing] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const runAiAnalysis = useCallback(async () => {
    setAiLoading(true);
    try {
      const r = await fetch(`${API}/admin/withdrawals/${withdrawalId}/analyze`, {
        method: "POST",
        credentials: "include",
      });
      if (r.ok) {
        const { aiAnalysis } = await r.json() as { aiAnalysis: AiAnalysis };
        setData(prev => prev ? { ...prev, aiAnalysis } : prev);
      }
    } catch {
      // silent — AI is optional
    } finally {
      setAiLoading(false);
    }
  }, [withdrawalId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`${API}/admin/withdrawals/${withdrawalId}/review`, { credentials: "include" });
      if (!r.ok) throw new Error(await r.text());
      const d = await r.json() as ReviewData;
      setData(d);
      if (d.withdrawal.adminNote) setNote(d.withdrawal.adminNote);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [withdrawalId]);

  useEffect(() => { load(); }, [load]);

  // Auto-run AI analysis after data loads (non-blocking)
  useEffect(() => {
    if (!loading && data && !data.aiAnalysis) {
      runAiAnalysis();
    }
  }, [loading, data, runAiAnalysis]);

  const handleWithdrawalAction = async (status: "approved" | "rejected") => {
    setActing(status);
    try {
      const r = await fetch(`${API}/admin/withdrawals/${withdrawalId}/status`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, note }),
      });
      if (!r.ok) throw new Error(await r.text());
      setDone(status === "approved" ? "Withdrawal approved." : "Withdrawal rejected & balance refunded.");
      onActionComplete();
      setTimeout(() => load(), 800);
    } catch (e) {
      alert("Action failed: " + String(e));
    } finally {
      setActing(null);
    }
  };

  const handleUserAction = async (action: "suspend" | "ban") => {
    if (!confirm(`Are you sure you want to ${action} this user?`)) return;
    setActing(action);
    try {
      const r = await fetch(`${API}/admin/withdrawals/${withdrawalId}/user-action`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note }),
      });
      if (!r.ok) throw new Error(await r.text());
      setDone(`User has been ${action === "ban" ? "banned" : "suspended"}.`);
      onActionComplete();
      setTimeout(() => load(), 800);
    } catch (e) {
      alert("Action failed: " + String(e));
    } finally {
      setActing(null);
    }
  };

  const ai = data?.aiAnalysis ?? null;
  const risk = ai ? riskLevel(ai.riskScore) : riskLevel(data?.user.riskScore ?? 0);
  const rc = RISK_CFG[risk];
  const ac = ai ? ACTION_CFG[ai.recommendation] : ACTION_CFG.monitor;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="absolute inset-0"
          style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(6px)" }}
          onClick={onClose} />

        {/* Panel */}
        <motion.div
          initial={{ opacity: 0, y: 40, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.97 }}
          transition={{ type: "spring", stiffness: 340, damping: 34 }}
          className="relative z-10 w-full sm:max-w-2xl flex flex-col rounded-t-3xl sm:rounded-3xl overflow-hidden"
          style={{
            maxHeight: "92dvh",
            background: "rgba(8,12,24,0.97)",
            border: "1px solid rgba(255,255,255,0.08)",
            boxShadow: "0 32px 80px rgba(0,0,0,0.8), 0 0 0 1px rgba(255,255,255,0.04)",
          }}>

          {/* Header */}
          <div className="flex-shrink-0 flex items-center justify-between px-6 py-4"
            style={{ borderBottom: "1px solid rgba(255,255,255,0.06)", background: "rgba(255,255,255,0.02)" }}>
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl flex items-center justify-center"
                style={{ background: rc.bg, border: `1px solid ${rc.border}` }}>
                <rc.Icon className="w-4 h-4" style={{ color: rc.color }} />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">Withdrawal Review #{withdrawalId}</h2>
                <p className="text-[10px] text-white/35">AI-assisted fraud analysis</p>
              </div>
            </div>
            <button onClick={onClose} className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/10 transition-colors">
              <X className="w-4 h-4 text-white/50" />
            </button>
          </div>

          {/* Scrollable body */}
          <div className="flex-1 overflow-y-auto" style={{ scrollbarWidth: "none" }}>
            {loading ? (
              <div className="flex items-center justify-center py-20 gap-3">
                <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" />
                <span className="text-white/50 text-sm">Loading review data…</span>
              </div>
            ) : error ? (
              <div className="p-8 text-center text-red-400 text-sm">{error}</div>
            ) : data && (
              <div className="p-4 space-y-3">

                {/* ── VERDICT BANNER ─────────────────────────────────────────── */}
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-2xl p-4"
                  style={{ background: rc.bg, border: `1px solid ${rc.border}`, boxShadow: `0 0 24px ${rc.glow}` }}>
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div className="flex items-center gap-3">
                      <rc.Icon className="w-6 h-6 flex-shrink-0" style={{ color: rc.color }} />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-base font-black tracking-wider" style={{ color: rc.color }}>{rc.label}</span>
                          {ai && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                              style={{ color: "rgba(255,255,255,0.5)", background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)" }}>
                              {ai.confidenceLevel} confidence
                            </span>
                          )}
                        </div>
                        <p className="text-xs mt-0.5" style={{ color: "rgba(255,255,255,0.7)" }}>
                          {ai?.reason ?? (risk === "low" ? "This withdrawal looks legitimate." : risk === "medium" ? "This user should be reviewed carefully." : "High fraud risk detected.")}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      {aiLoading ? (
                        <div className="flex items-center gap-2 text-white/40">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span className="text-[10px] font-medium">Analyzing…</span>
                        </div>
                      ) : ai ? (
                        <>
                          <ScoreRing score={ai.riskScore} label="Risk" color={rc.color} />
                          <ScoreRing score={ai.trustScore} label="Trust" color="#34d399" />
                        </>
                      ) : (
                        <button onClick={runAiAnalysis}
                          className="text-[10px] font-bold px-2.5 py-1 rounded-full transition-colors"
                          style={{ background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)", color: "rgba(255,255,255,0.5)" }}>
                          Run AI ↺
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quick decision row */}
                  <div className="mt-3 pt-3 flex items-center gap-4 flex-wrap" style={{ borderTop: "1px solid rgba(255,255,255,0.08)" }}>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-white/40 uppercase tracking-wider">Risk Level</span>
                      <span className="text-xs font-black uppercase px-2 py-0.5 rounded" style={{ color: rc.color, background: rc.bg, border: `1px solid ${rc.border}` }}>
                        {risk}
                      </span>
                    </div>
                    {ai && (
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-white/40 uppercase tracking-wider">Suggested Action</span>
                        <span className="text-xs font-black uppercase px-2 py-0.5 rounded" style={{ color: ac.color, background: ac.bg, border: `1px solid ${ac.color}40` }}>
                          {ac.label}
                        </span>
                      </div>
                    )}
                    {ai && ai.fraudType !== "none" && (
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-white/40 uppercase tracking-wider">Fraud Type</span>
                        <span className="text-[10px] font-bold text-orange-300 px-2 py-0.5 rounded"
                          style={{ background: "rgba(251,146,60,0.12)", border: "1px solid rgba(251,146,60,0.2)" }}>
                          {ai.fraudType.replace(/_/g, " ")}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* AI flags */}
                  {ai && ai.flags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {ai.flags.map((f, i) => (
                        <span key={i} className="text-[10px] px-2 py-0.5 rounded-lg font-medium"
                          style={{ background: "rgba(248,113,113,0.10)", border: "1px solid rgba(248,113,113,0.18)", color: "#fca5a5" }}>
                          ⚠ {f}
                        </span>
                      ))}
                    </div>
                  )}
                </motion.div>

                {/* Done banner */}
                <AnimatePresence>
                  {done && (
                    <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                      className="rounded-xl px-4 py-3 flex items-center gap-2 text-sm font-medium text-emerald-300"
                      style={{ background: "rgba(52,211,153,0.10)", border: "1px solid rgba(52,211,153,0.25)" }}>
                      <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                      {done}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* ── WITHDRAWAL + USER INFO ──────────────────────────────────── */}
                <Section title="Withdrawal & User Info" icon={User}>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm mt-2">
                    {[
                      ["Amount",   `$${data.withdrawal.amount.toFixed(2)}`],
                      ["Method",   fmtMethod(data.withdrawal.method)],
                      ["Address",  data.withdrawal.address],
                      ["Status",   data.withdrawal.status.toUpperCase()],
                      ["Requested", format(new Date(data.withdrawal.createdAt), "MMM d, yyyy HH:mm")],
                      ["User ID",  data.user.id.slice(0, 16) + "…"],
                      ["Email",    data.user.email ?? "—"],
                      ["Name",     [data.user.firstName, data.user.lastName].filter(Boolean).join(" ") || "—"],
                      ["Member since", data.user.createdAt ? format(new Date(data.user.createdAt), "MMM d, yyyy") : "—"],
                      ["User status", data.user.status.toUpperCase()],
                      ["Total earned", `$${data.user.totalEarned.toFixed(2)}`],
                      ["Balance",  `$${data.user.balance.toFixed(2)}`],
                      ["Total withdrawals", String(data.user.totalWithdrawals)],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <p className="text-[10px] text-white/35 uppercase tracking-wider mb-0.5">{k}</p>
                        <p className="text-[12px] font-medium text-white/85 break-all">{v}</p>
                      </div>
                    ))}
                  </div>
                </Section>

                {/* ── OFFER ACTIVITY ─────────────────────────────────────────── */}
                <Section title={`Offer Activity (${data.completions.length} completions)`} icon={Activity}>
                  {data.completions.length === 0 ? (
                    <p className="text-sm text-white/30 py-2">No completions found.</p>
                  ) : (
                    <div className="space-y-3 mt-2">
                      {data.completions.map(c => {
                        const tooFast = c.completionTimeSec !== null && c.completionTimeSec < 30;
                        const noStart = !c.startTime;
                        const borderColor = tooFast ? "rgba(248,113,113,0.35)" : "rgba(255,255,255,0.07)";
                        const bgColor    = tooFast ? "rgba(248,113,113,0.05)" : "rgba(255,255,255,0.025)";
                        return (
                          <div key={c.id} className="rounded-xl px-3.5 py-3"
                            style={{ background: bgColor, border: `1px solid ${borderColor}` }}>

                            {/* ── Top row: offer name / network / amount ── */}
                            <div className="flex items-start justify-between gap-2 mb-3">
                              <div className="min-w-0">
                                <p className="text-[12px] font-semibold text-white/85 truncate leading-tight" title={c.offerName}>
                                  {c.offerName}
                                </p>
                                <span className="text-[10px] text-white/35 capitalize">{c.network}</span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[13px] font-bold text-emerald-400">+${c.amount.toFixed(2)}</span>
                                {c.completionTimeSec !== null && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded"
                                    style={{
                                      background: tooFast ? "rgba(248,113,113,0.18)" : "rgba(52,211,153,0.10)",
                                      color: tooFast ? "#f87171" : "#34d399",
                                      border: `1px solid ${tooFast ? "rgba(248,113,113,0.3)" : "rgba(52,211,153,0.2)"}`,
                                    }}>
                                    {tooFast ? "⚡ SUSPICIOUSLY FAST" : "✓ NORMAL SPEED"}
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* ── Timeline row ── */}
                            <div className="flex items-center gap-2">
                              {/* Start block */}
                              <div className="flex-1 min-w-0">
                                <p className="text-[9px] font-bold uppercase tracking-wider mb-0.5"
                                  style={{ color: noStart ? "rgba(255,255,255,0.25)" : "#60a5fa" }}>
                                  ▶ Started
                                </p>
                                {c.startTime ? (
                                  <>
                                    <p className="text-[11px] font-mono text-white/75 leading-tight">
                                      {format(new Date(c.startTime), "MMM d, yyyy")}
                                    </p>
                                    <p className="text-[12px] font-mono font-semibold text-white/90 leading-tight">
                                      {format(new Date(c.startTime), "HH:mm:ss")}
                                    </p>
                                  </>
                                ) : (
                                  <p className="text-[11px] text-white/25 italic">No start time recorded</p>
                                )}
                              </div>

                              {/* Duration pill (center) */}
                              <div className="flex flex-col items-center gap-1 shrink-0 px-1">
                                <div className="w-10 h-px" style={{ background: "rgba(255,255,255,0.12)" }} />
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap"
                                  style={{
                                    background: tooFast ? "rgba(248,113,113,0.15)" : "rgba(255,255,255,0.06)",
                                    color: tooFast ? "#f87171" : "rgba(255,255,255,0.55)",
                                    border: `1px solid ${tooFast ? "rgba(248,113,113,0.25)" : "rgba(255,255,255,0.09)"}`,
                                  }}>
                                  {c.startTime
                                    ? fmtDuration(c.completionTimeSec)
                                    : fmtSec(c.completionTimeSec)}
                                </span>
                                <div className="w-10 h-px" style={{ background: "rgba(255,255,255,0.12)" }} />
                              </div>

                              {/* Completion block */}
                              <div className="flex-1 min-w-0 text-right">
                                <p className="text-[9px] font-bold uppercase tracking-wider mb-0.5 text-emerald-400">
                                  ✓ Completed
                                </p>
                                <p className="text-[11px] font-mono text-white/75 leading-tight">
                                  {format(new Date(c.completionTime), "MMM d, yyyy")}
                                </p>
                                <p className="text-[12px] font-mono font-semibold text-white/90 leading-tight">
                                  {format(new Date(c.completionTime), "HH:mm:ss")}
                                </p>
                              </div>
                            </div>

                            {/* ── Warning for too-fast completions ── */}
                            {tooFast && (
                              <div className="mt-2.5 flex items-center gap-1.5 text-[10px]"
                                style={{ color: "#f87171" }}>
                                <AlertTriangle size={11} />
                                <span>
                                  Completed in only <strong>{fmtDuration(c.completionTimeSec)}</strong> — typical minimum is 30 seconds. Flag for review.
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Section>

                {/* ── SECURITY / IP ──────────────────────────────────────────── */}
                <Section title="Security & IP Info" icon={Globe}>
                  <div className="space-y-3 mt-2">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-[10px] text-white/35 uppercase tracking-wider mb-1">Last Known IP</p>
                        <p className="text-sm font-mono text-white/80">{data.user.lastIp ?? "—"}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-white/35 uppercase tracking-wider mb-1">IP Changes (24h)</p>
                        <p className="text-sm font-bold" style={{ color: data.uniqueIps24h > 4 ? "#f87171" : data.uniqueIps24h > 1 ? "#fbbf24" : "#34d399" }}>
                          {data.uniqueIps24h}
                          {data.uniqueIps24h > 4 && " ⚠"}
                        </p>
                      </div>
                    </div>

                    {data.ipHistory.length > 0 && (
                      <div>
                        <p className="text-[10px] text-white/35 uppercase tracking-wider mb-2">IP History</p>
                        <div className="space-y-1 max-h-32 overflow-y-auto" style={{ scrollbarWidth: "none" }}>
                          {data.ipHistory.map((ip, i) => (
                            <div key={i} className="flex items-center justify-between text-[11px] px-2 py-1 rounded-lg"
                              style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}>
                              <span className="font-mono text-white/70">{ip.ip ?? "unknown"}</span>
                              <span className="text-white/30">{ip.lastSeen ? formatDistanceToNow(new Date(ip.lastSeen), { addSuffix: true }) : ""}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {data.fraudHistory.length > 0 && (
                      <div>
                        <p className="text-[10px] text-white/35 uppercase tracking-wider mb-2">Fraud Events ({data.fraudHistory.length})</p>
                        <div className="space-y-1 max-h-40 overflow-y-auto" style={{ scrollbarWidth: "none" }}>
                          {data.fraudHistory.map(f => (
                            <div key={f.id} className="flex items-start gap-2 text-[11px] px-2 py-1.5 rounded-lg"
                              style={{ background: f.severity === "high" ? "rgba(248,113,113,0.07)" : "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}>
                              <span className={`mt-0.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${f.severity === "high" ? "bg-red-400" : f.severity === "medium" ? "bg-yellow-400" : "bg-emerald-400"}`} />
                              <div className="flex-1 min-w-0">
                                <span className="font-bold text-white/70">{f.type.replace(/_/g, " ")}</span>
                                <span className="text-white/40 ml-2">{f.details}</span>
                              </div>
                              <span className="text-white/25 whitespace-nowrap ml-2">{format(new Date(f.createdAt), "MMM d")}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </Section>

                {/* ── TIMELINE ───────────────────────────────────────────────── */}
                <Section title="Activity Timeline" icon={Clock} defaultOpen={false}>
                  <div className="relative mt-2 pl-4">
                    <div className="absolute left-1.5 top-0 bottom-0 w-px bg-white/[0.07]" />
                    {[
                      ...data.completions.slice(0, 8).flatMap(c => [
                        c.startTime ? { ts: c.startTime, label: `Started: ${c.offerName}`, col: "#60a5fa", dot: "#3b82f6" } : null,
                        { ts: c.completionTime, label: `Completed: ${c.offerName} (+$${c.amount.toFixed(2)})`, col: "#34d399", dot: "#10b981" },
                      ]).filter(Boolean),
                      { ts: data.withdrawal.createdAt, label: `Withdrawal requested ($${data.withdrawal.amount.toFixed(2)})`, col: "#fbbf24", dot: "#f59e0b" },
                    ]
                      .filter(Boolean)
                      .sort((a, b) => new Date(a!.ts).getTime() - new Date(b!.ts).getTime())
                      .map((ev, i) => (
                        <div key={i} className="flex items-start gap-3 mb-3 relative">
                          <div className="absolute -left-4 top-1.5 w-2 h-2 rounded-full border-2 flex-shrink-0"
                            style={{ background: ev!.dot, borderColor: ev!.dot, boxShadow: `0 0 6px ${ev!.dot}` }} />
                          <div className="ml-2">
                            <p className="text-[11px] font-medium" style={{ color: ev!.col }}>{ev!.label}</p>
                            <p className="text-[10px] text-white/30 mt-0.5">{format(new Date(ev!.ts), "MMM d, yyyy HH:mm:ss")}</p>
                          </div>
                        </div>
                      ))
                    }
                  </div>
                </Section>

                {/* ── AUDIT LOG ──────────────────────────────────────────────── */}
                {data.auditLogs.length > 0 && (
                  <Section title={`Admin Audit Log (${data.auditLogs.length})`} icon={Clipboard} defaultOpen={false}>
                    <div className="space-y-1.5 mt-2">
                      {data.auditLogs.map(l => {
                        const det = l.details as Record<string, unknown> | null;
                        return (
                          <div key={l.id} className="text-[11px] px-3 py-2 rounded-xl"
                            style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-white/70">{l.action.replace(/_/g, " ")}</span>
                              <span className="text-white/30 whitespace-nowrap">{format(new Date(l.createdAt), "MMM d HH:mm")}</span>
                            </div>
                            <p className="text-white/40 mt-0.5">by {l.adminEmail}</p>
                            {det?.note && <p className="mt-1 text-white/50 italic">"{String(det.note)}"</p>}
                          </div>
                        );
                      })}
                    </div>
                  </Section>
                )}

                {/* ── ADMIN NOTE ─────────────────────────────────────────────── */}
                <div className="rounded-2xl overflow-hidden" style={{ border: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.02)" }}>
                  <div className="flex items-center gap-2 px-4 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                    <Info className="w-4 h-4 text-emerald-400/70" />
                    <span className="text-sm font-semibold text-white/80">Admin Note</span>
                  </div>
                  <div className="p-4">
                    <textarea
                      value={note}
                      onChange={e => setNote(e.target.value)}
                      placeholder="Type a note about this withdrawal before taking action…"
                      rows={3}
                      className="w-full bg-transparent text-sm text-white/80 placeholder:text-white/25 resize-none outline-none leading-relaxed"
                    />
                  </div>
                </div>

                {/* ── ACTION BUTTONS ─────────────────────────────────────────── */}
                {data.withdrawal.status === "pending" ? (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => handleWithdrawalAction("approved")}
                      disabled={!!acting}
                      className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-semibold text-sm transition-all disabled:opacity-50"
                      style={{ background: "rgba(52,211,153,0.15)", border: "1px solid rgba(52,211,153,0.35)", color: "#34d399" }}>
                      {acting === "approved" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                      Approve
                    </button>
                    <button
                      onClick={() => handleWithdrawalAction("rejected")}
                      disabled={!!acting}
                      className="flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-semibold text-sm transition-all disabled:opacity-50"
                      style={{ background: "rgba(248,113,113,0.12)", border: "1px solid rgba(248,113,113,0.28)", color: "#f87171" }}>
                      {acting === "rejected" ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />}
                      Reject
                    </button>
                    <button
                      onClick={() => handleUserAction("suspend")}
                      disabled={!!acting || data.user.status === "suspended"}
                      className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-semibold text-sm transition-all disabled:opacity-40"
                      style={{ background: "rgba(251,146,60,0.10)", border: "1px solid rgba(251,146,60,0.22)", color: "#fb923c" }}>
                      {acting === "suspend" ? <Loader2 className="w-4 h-4 animate-spin" /> : <AlertTriangle className="w-4 h-4" />}
                      Suspend User
                    </button>
                    <button
                      onClick={() => handleUserAction("ban")}
                      disabled={!!acting || data.user.status === "banned"}
                      className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-semibold text-sm transition-all disabled:opacity-40"
                      style={{ background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.20)", color: "#ef4444" }}>
                      {acting === "ban" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ban className="w-4 h-4" />}
                      Ban User
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="rounded-xl px-4 py-3 text-sm text-center font-medium"
                      style={{
                        background: data.withdrawal.status === "approved" ? "rgba(52,211,153,0.08)" : "rgba(248,113,113,0.08)",
                        border: `1px solid ${data.withdrawal.status === "approved" ? "rgba(52,211,153,0.2)" : "rgba(248,113,113,0.2)"}`,
                        color: data.withdrawal.status === "approved" ? "#34d399" : "#f87171",
                      }}>
                      This withdrawal was already <strong>{data.withdrawal.status.toUpperCase()}</strong>
                    </div>
                    {["active", "warned"].includes(data.user.status) && (
                      <div className="grid grid-cols-2 gap-2">
                        <button onClick={() => handleUserAction("suspend")} disabled={!!acting}
                          className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-semibold text-sm disabled:opacity-40"
                          style={{ background: "rgba(251,146,60,0.10)", border: "1px solid rgba(251,146,60,0.22)", color: "#fb923c" }}>
                          {acting === "suspend" ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserX className="w-4 h-4" />}
                          Suspend User
                        </button>
                        <button onClick={() => handleUserAction("ban")} disabled={!!acting}
                          className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-semibold text-sm disabled:opacity-40"
                          style={{ background: "rgba(248,113,113,0.08)", border: "1px solid rgba(248,113,113,0.20)", color: "#ef4444" }}>
                          {acting === "ban" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Ban className="w-4 h-4" />}
                          Ban User
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
