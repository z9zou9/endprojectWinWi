import { AppLayout } from "@/components/layout/AppLayout";
import { useState, useEffect, useCallback } from "react";
import {
  Ticket, Plus, Trash2, Copy, CheckCircle2, AlertCircle,
  RotateCcw, Filter, Download, ChevronDown, ChevronRight, Globe, Calendar, Crown, Pencil, X, Infinity, Sparkles,
} from "lucide-react";

const BASE = import.meta.env.BASE_URL;

type Coupon = {
  id: number;
  code: string;
  amountUsd: string;
  couponType: string;
  isRedeemed: boolean;
  redeemedBy: string | null;
  redeemedByEmail: string | null;
  redeemedIp: string | null;
  redeemedAt: string | null;
  createdAt: string;
  userRedemptionCount: number;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
};

type IpGroupCoupon = {
  id: number;
  code: string;
  amountUsd: string;
  redeemedAt: string | null;
  redeemedBy: string | null;
  redeemedByEmail: string | null;
};

type IpGroup = {
  ip: string;
  count: number;
  totalUsd: string;
  firstRedeemedAt: string | null;
  lastRedeemedAt: string | null;
  coupons: IpGroupCoupon[];
};

type RedemptionsByIp = {
  items: IpGroup[];
  date: string;
  totalRedemptions: number;
  uniqueIps: number;
};

function todayLocalIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function ipColor(count: number): string {
  if (count >= 3) return "text-red-400";
  if (count === 2) return "text-emerald-400";
  return "text-gray-400";
}

function ipBadge(count: number): string {
  if (count >= 3) return "bg-red-500/15 text-red-400 ring-1 ring-red-500/30";
  if (count === 2) return "bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30";
  return "bg-white/5 text-gray-400";
}

const EXPIRY_OPTIONS = [
  { label: "Lifetime", value: "lifetime" },
  { label: "1 Day", value: "1" },
  { label: "7 Days", value: "7" },
  { label: "30 Days", value: "30" },
  { label: "90 Days", value: "90" },
  { label: "365 Days", value: "365" },
];

function expiryToDate(val: string): string | null {
  if (val === "lifetime") return null;
  const d = new Date();
  d.setDate(d.getDate() + parseInt(val));
  return d.toISOString();
}

function formatExpiry(expiresAt: string | null): string {
  if (!expiresAt) return "Never";
  const d = new Date(expiresAt);
  const now = new Date();
  if (d < now) return "Expired";
  const diff = Math.ceil((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  return `${diff}d left`;
}

export default function AdminCoupons() {
  const [quantity, setQuantity] = useState("10");
  const [amountUsd, setAmountUsd] = useState("1.00");
  const [customCode, setCustomCode] = useState("");
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [genSuccess, setGenSuccess] = useState<string | null>(null);
  const [lastBatch, setLastBatch] = useState<{ code: string; amountUsd: string; couponType?: string }[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Level Boost coupon state
  const [boostQty, setBoostQty] = useState("1");
  const [boostCustomCode, setBoostCustomCode] = useState("");
  const [boostMaxUses, setBoostMaxUses] = useState("500");
  const [boostExpiry, setBoostExpiry] = useState("lifetime");
  const [boostGenerating, setBoostGenerating] = useState(false);
  const [boostError, setBoostError] = useState<string | null>(null);
  const [boostSuccess, setBoostSuccess] = useState<string | null>(null);
  const [boostBatch, setBoostBatch] = useState<string[]>([]);

  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<"all" | "unused" | "redeemed">("all");
  const [listLoading, setListLoading] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);

  // Edit modal state
  const [editCoupon, setEditCoupon] = useState<Coupon | null>(null);
  const [editMaxUses, setEditMaxUses] = useState("");
  const [editExpiry, setEditExpiry] = useState("lifetime");
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Mystery coupon state
  type PrizeTier = { amount: string; chance: string };
  const [mysteryTiers, setMysteryTiers] = useState<PrizeTier[]>([
    { amount: "0.50", chance: "70" },
    { amount: "2.00", chance: "30" },
  ]);
  const [mysteryCustomCode, setMysteryCustomCode] = useState("");
  const [mysteryMaxUses, setMysteryMaxUses] = useState("500");
  const [mysteryExpiry, setMysteryExpiry] = useState("lifetime");
  const [mysteryGenerating, setMysteryGenerating] = useState(false);
  const [mysteryError, setMysteryError] = useState<string | null>(null);
  const [mysterySuccess, setMysterySuccess] = useState<string | null>(null);
  const [mysteryBatch, setMysteryBatch] = useState<string[]>([]);

  const mysteryTotalChance = mysteryTiers.reduce((s, t) => s + (parseFloat(t.chance) || 0), 0);
  const mysteryChanceOk = Math.abs(mysteryTotalChance - 100) < 0.5;

  const handleMysteryGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCustom = mysteryCustomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!mysteryChanceOk) {
      setMysteryError(`Prize chances must sum to 100% (currently ${mysteryTotalChance.toFixed(1)}%)`);
      return;
    }
    if (trimmedCustom.length > 0 && !/^[A-Z0-9]{3,16}$/.test(trimmedCustom)) {
      setMysteryError("Custom code must be 3–16 letters/numbers only");
      return;
    }
    const maxUses = parseInt(mysteryMaxUses);
    if (isNaN(maxUses) || maxUses < 1 || maxUses > 100000) {
      setMysteryError("Max uses must be 1–100,000");
      return;
    }
    const validTiers = mysteryTiers
      .filter(t => parseFloat(t.amount) > 0 && parseFloat(t.chance) > 0)
      .map(t => ({ amount: parseFloat(t.amount), chance: parseFloat(t.chance) }));
    if (validTiers.length < 2) {
      setMysteryError("Add at least 2 prize tiers");
      return;
    }
    setMysteryGenerating(true);
    setMysteryError(null);
    setMysterySuccess(null);
    setMysteryBatch([]);
    try {
      const res = await fetch(`${BASE}api/admin/coupons/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          quantity: 1,
          couponType: "random_balance",
          prizeTiers: validTiers,
          maxUses,
          expiresAt: expiryToDate(mysteryExpiry),
          ...(trimmedCustom ? { customCode: trimmedCustom } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to generate");
      const expiryLabel = mysteryExpiry === "lifetime" ? "lifetime" : `${mysteryExpiry} days`;
      setMysterySuccess(`Generated mystery coupon · ${maxUses} uses · valid ${expiryLabel}`);
      setMysteryBatch((data.coupons ?? []).map((c: { code: string }) => c.code));
      fetchCoupons();
    } catch (err: unknown) {
      setMysteryError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setMysteryGenerating(false);
    }
  };

  // Today's redemptions grouped by IP
  const [byIpDate, setByIpDate] = useState<string>(todayLocalIso());
  const [byIp, setByIp] = useState<RedemptionsByIp | null>(null);
  const [byIpLoading, setByIpLoading] = useState(false);
  const [expandedIp, setExpandedIp] = useState<string | null>(null);

  const fetchByIp = useCallback(async () => {
    setByIpLoading(true);
    try {
      const [y, m, d] = byIpDate.split("-").map(Number);
      const start = new Date(y, m - 1, d, 0, 0, 0, 0);
      const end = new Date(y, m - 1, d + 1, 0, 0, 0, 0);
      const params = new URLSearchParams({
        from: start.toISOString(),
        to: end.toISOString(),
        date: byIpDate,
      });
      const res = await fetch(
        `${BASE}api/admin/coupons/redemptions-by-ip?${params.toString()}`,
        { credentials: "include" },
      );
      if (!res.ok) throw new Error("Failed");
      const data = (await res.json()) as RedemptionsByIp;
      setByIp(data);
    } catch {
      // keep stale data
    } finally {
      setByIpLoading(false);
    }
  }, [byIpDate]);

  useEffect(() => { fetchByIp(); }, [fetchByIp]);

  const fetchCoupons = useCallback(async () => {
    setListLoading(true);
    try {
      const res = await fetch(
        `${BASE}api/admin/coupons?page=${page}&limit=50&filter=${filter}`,
        { credentials: "include" }
      );
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setCoupons(data.items ?? []);
      setTotal(data.total ?? 0);
    } catch {
      // silently retain stale data
    } finally {
      setListLoading(false);
    }
  }, [page, filter]);

  useEffect(() => { fetchCoupons(); }, [fetchCoupons]);

  const handleBoostGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCustom = boostCustomCode.trim().toUpperCase().replace(/\s/g, "");
    const qty = parseInt(boostQty);
    const maxUses = parseInt(boostMaxUses);
    if (trimmedCustom.length > 0 && !/^[A-Z0-9]{3,16}$/.test(trimmedCustom)) {
      setBoostError("Custom code must be 3–16 letters/numbers only (e.g. WASSIM123)");
      return;
    }
    if (!trimmedCustom && (isNaN(qty) || qty < 1 || qty > 500)) {
      setBoostError("Quantity must be 1–500");
      return;
    }
    if (isNaN(maxUses) || maxUses < 1 || maxUses > 100000) {
      setBoostError("Max uses must be 1–100,000");
      return;
    }
    setBoostGenerating(true);
    setBoostError(null);
    setBoostSuccess(null);
    setBoostBatch([]);
    try {
      const res = await fetch(`${BASE}api/admin/coupons/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          quantity: trimmedCustom ? 1 : qty,
          couponType: "level_boost",
          maxUses,
          expiresAt: expiryToDate(boostExpiry),
          ...(trimmedCustom ? { customCode: trimmedCustom } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to generate");
      const expiryLabel = boostExpiry === "lifetime" ? "lifetime" : `${boostExpiry} days`;
      setBoostSuccess(`Generated ${data.count} Level 10 Boost coupon${data.count !== 1 ? "s" : ""} · ${maxUses} uses each · valid ${expiryLabel}`);
      setBoostBatch((data.coupons ?? []).map((c: { code: string }) => c.code));
      fetchCoupons();
    } catch (err: unknown) {
      setBoostError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setBoostGenerating(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedCustom = customCode.trim().toUpperCase().replace(/\s/g, "");
    const qty = parseInt(quantity);
    const amt = parseFloat(amountUsd);
    if (trimmedCustom.length > 0 && !/^[A-Z0-9]{3,16}$/.test(trimmedCustom)) {
      setGenError("Custom code must be 3–16 letters/numbers only (e.g. PROMO10)");
      return;
    }
    if (!trimmedCustom && (isNaN(qty) || qty < 1 || qty > 500)) {
      setGenError("Quantity must be 1–500");
      return;
    }
    if (isNaN(amt) || amt <= 0 || amt > 1000) {
      setGenError("Amount must be $0.01–$1000");
      return;
    }
    setGenerating(true);
    setGenError(null);
    setGenSuccess(null);
    setLastBatch([]);
    try {
      const res = await fetch(`${BASE}api/admin/coupons/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          quantity: trimmedCustom ? 1 : qty,
          amountUsd: amt,
          ...(trimmedCustom ? { customCode: trimmedCustom } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to generate");
      setGenSuccess(`Generated ${data.count} coupon${data.count !== 1 ? "s" : ""} worth $${amt.toFixed(2)} each`);
      setLastBatch(data.coupons ?? []);
      fetchCoupons();
    } catch (err: unknown) {
      setGenError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id: number) => {
    setDeleteId(id);
    try {
      const res = await fetch(`${BASE}api/admin/coupons/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      fetchCoupons();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Error");
    } finally {
      setDeleteId(null);
    }
  };

  const openEdit = (coupon: Coupon) => {
    setEditCoupon(coupon);
    setEditMaxUses(String(coupon.maxUses ?? 1));
    if (!coupon.expiresAt) {
      setEditExpiry("lifetime");
    } else {
      const diff = Math.ceil((new Date(coupon.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      if (diff <= 1) setEditExpiry("1");
      else if (diff <= 7) setEditExpiry("7");
      else if (diff <= 30) setEditExpiry("30");
      else if (diff <= 90) setEditExpiry("90");
      else setEditExpiry("365");
    }
    setEditError(null);
  };

  const handleEditSave = async () => {
    if (!editCoupon) return;
    const maxUses = parseInt(editMaxUses);
    if (isNaN(maxUses) || maxUses < 1 || maxUses > 100000) {
      setEditError("Max uses must be 1–100,000");
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      const res = await fetch(`${BASE}api/admin/coupons/${editCoupon.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          maxUses,
          expiresAt: expiryToDate(editExpiry),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed");
      setEditCoupon(null);
      fetchCoupons();
    } catch (err: unknown) {
      setEditError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setEditSaving(false);
    }
  };

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const exportBatchCsv = () => {
    if (!lastBatch.length) return;
    const csv = "Code,Amount\n" + lastBatch.map(c => `${c.code},${parseFloat(c.amountUsd).toFixed(2)}`).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `coupons-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalPages = Math.ceil(total / 50);

  return (
    <AppLayout title="Coupon Management">
      <div className="max-w-5xl mx-auto px-4 py-6 space-y-8">

        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-violet-500/20 ring-1 ring-violet-500/40">
            <Ticket className="w-6 h-6 text-violet-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Coupon Management</h1>
            <p className="text-sm text-gray-400">Generate, track, and manage redeemable coupon codes</p>
          </div>
        </div>

        {/* Generate Balance Coupons */}
        <div className="rounded-2xl border border-white/10 bg-white/5 backdrop-blur-sm p-6">
          <h2 className="text-base font-semibold text-white mb-4 flex items-center gap-2">
            <Plus className="w-4 h-4 text-emerald-400" /> Generate Balance Coupons
          </h2>
          <form onSubmit={handleGenerate} className="space-y-4">
            <div className="flex flex-wrap gap-4 items-end">
              <div className="flex-1 min-w-[140px]">
                <label className="block text-xs text-gray-400 mb-1.5">Quantity (max 500)</label>
                <input
                  type="number"
                  value={quantity}
                  onChange={e => setQuantity(e.target.value)}
                  min={1}
                  max={500}
                  disabled={customCode.trim().length > 0}
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500/60 focus:ring-1 focus:ring-violet-500/30 disabled:opacity-40"
                />
              </div>
              <div className="flex-1 min-w-[160px]">
                <label className="block text-xs text-gray-400 mb-1.5">Amount per Coupon (USD)</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                  <input
                    type="number"
                    value={amountUsd}
                    onChange={e => setAmountUsd(e.target.value)}
                    min={0.01}
                    max={1000}
                    step={0.01}
                    className="w-full bg-white/5 border border-white/10 rounded-lg pl-7 pr-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500/60 focus:ring-1 focus:ring-violet-500/30"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={generating}
                className="px-5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {generating ? "Generating…" : "Generate"}
              </button>
            </div>
            <div className="flex flex-wrap items-end gap-4 pt-1 border-t border-white/5">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-xs text-gray-400 mb-1.5">Custom Code <span className="text-gray-600">(optional — leave blank to auto-generate)</span></label>
                <input
                  type="text"
                  value={customCode}
                  onChange={e => setCustomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                  maxLength={16}
                  placeholder="e.g. PROMO10"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white font-mono text-sm tracking-wider focus:outline-none focus:border-violet-500/60 focus:ring-1 focus:ring-violet-500/30 placeholder:text-gray-600 placeholder:font-sans placeholder:tracking-normal"
                />
                <p className="text-xs text-gray-600 mt-1">Letters and numbers only · 3–16 chars · forces quantity to 1</p>
              </div>
            </div>
          </form>

          {genError && (
            <div className="mt-4 flex items-center gap-2 text-red-400 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" /> {genError}
            </div>
          )}

          {genSuccess && (
            <div className="mt-4 flex items-start gap-2 text-emerald-400 text-sm">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p>{genSuccess}</p>
                {lastBatch.length > 0 && (
                  <div className="mt-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-gray-400">Generated codes (click to copy)</span>
                      <button
                        onClick={exportBatchCsv}
                        className="flex items-center gap-1.5 text-xs text-violet-400 hover:text-violet-300 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" /> Export CSV
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto">
                      {lastBatch.map(c => (
                        <button
                          key={c.code}
                          onClick={() => copyCode(c.code)}
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 hover:border-violet-500/40 text-white font-mono text-xs transition-colors"
                          title="Copy code"
                        >
                          {c.code}
                          {copiedCode === c.code
                            ? <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            : <Copy className="w-3 h-3 text-gray-500" />
                          }
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ── Level 10 Boost Coupons (Multi-Use) ── */}
        <div className="rounded-2xl border border-yellow-500/30 bg-yellow-500/5 backdrop-blur-sm p-6"
          style={{ boxShadow: "0 0 40px rgba(251,191,36,0.06)" }}>
          <div className="flex items-center gap-3 mb-1">
            <div className="p-2 rounded-xl bg-yellow-500/15 ring-1 ring-yellow-500/35">
              <Crown className="w-5 h-5 text-yellow-400" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-yellow-300">Level 10 Boost Coupons</h2>
              <p className="text-xs text-yellow-500/70 mt-0.5">
                Instantly elevates users to <strong className="text-yellow-400">Level 10: Legend</strong>. One code can be used by many users — each user can only use each code once.
              </p>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-yellow-500/20 bg-yellow-500/5 px-4 py-3 text-xs text-yellow-400/80 mb-5 leading-relaxed">
            ⚡ Multi-use codes: set how many total redemptions are allowed and when the code expires. Each user can only redeem the same code once.
          </div>

          <form onSubmit={handleBoostGenerate} className="space-y-4">
            <div className="flex flex-wrap gap-4 items-end">
              <div className="min-w-[130px]">
                <label className="block text-xs text-yellow-400/70 mb-1.5">Codes to Create</label>
                <input
                  type="number"
                  value={boostQty}
                  onChange={e => setBoostQty(e.target.value)}
                  min={1}
                  max={500}
                  disabled={boostCustomCode.trim().length > 0}
                  className="w-full bg-yellow-500/5 border border-yellow-500/25 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-yellow-500/60 focus:ring-1 focus:ring-yellow-500/25 disabled:opacity-40"
                />
              </div>
              <div className="min-w-[160px]">
                <label className="block text-xs text-yellow-400/70 mb-1.5 flex items-center gap-1">
                  <Infinity className="w-3.5 h-3.5" /> Max Uses per Code
                </label>
                <input
                  type="number"
                  value={boostMaxUses}
                  onChange={e => setBoostMaxUses(e.target.value)}
                  min={1}
                  max={100000}
                  placeholder="e.g. 500"
                  className="w-full bg-yellow-500/5 border border-yellow-500/25 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-yellow-500/60 focus:ring-1 focus:ring-yellow-500/25"
                />
                <p className="text-xs text-yellow-500/50 mt-1">How many users can redeem this code</p>
              </div>
              <div className="min-w-[140px]">
                <label className="block text-xs text-yellow-400/70 mb-1.5 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> Valid For
                </label>
                <select
                  value={boostExpiry}
                  onChange={e => setBoostExpiry(e.target.value)}
                  className="w-full bg-yellow-500/5 border border-yellow-500/25 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-yellow-500/60 focus:ring-1 focus:ring-yellow-500/25 [color-scheme:dark]"
                >
                  {EXPIRY_OPTIONS.map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={boostGenerating}
                className="px-5 py-2 rounded-lg font-medium text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                style={{ background: "rgba(251,191,36,0.18)", color: "#fbbf24", border: "1px solid rgba(251,191,36,0.3)" }}
              >
                <Crown className="w-4 h-4" />
                {boostGenerating ? "Generating…" : "Generate Boost Code"}
              </button>
            </div>
            <div className="flex flex-wrap items-end gap-4 pt-1 border-t border-yellow-500/10">
              <div className="flex-1 min-w-[200px]">
                <label className="block text-xs text-yellow-400/70 mb-1.5">
                  Custom Code <span className="text-yellow-500/40">(optional — leave blank to auto-generate)</span>
                </label>
                <input
                  type="text"
                  value={boostCustomCode}
                  onChange={e => setBoostCustomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                  maxLength={16}
                  placeholder="e.g. WASSIM123"
                  className="w-full bg-yellow-500/5 border border-yellow-500/25 rounded-lg px-3 py-2 text-white font-mono text-sm tracking-wider focus:outline-none focus:border-yellow-500/60 focus:ring-1 focus:ring-yellow-500/25 placeholder:text-yellow-900/80 placeholder:font-sans placeholder:tracking-normal"
                />
                <p className="text-xs text-yellow-500/40 mt-1">Letters and numbers only · 3–16 chars · forces quantity to 1</p>
              </div>
            </div>
          </form>

          {boostError && (
            <div className="mt-3 flex items-center gap-2 text-red-400 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" /> {boostError}
            </div>
          )}

          {boostSuccess && (
            <div className="mt-4 flex items-start gap-2 text-yellow-400 text-sm">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p>{boostSuccess}</p>
                {boostBatch.length > 0 && (
                  <div className="mt-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-yellow-400/60">Click a code to copy · share with users</span>
                      <button
                        onClick={() => {
                          const csv = "Code,Type,MaxUses,Expiry\n" + boostBatch.map(c => `${c},level_boost,${boostMaxUses},${boostExpiry}`).join("\n");
                          const blob = new Blob([csv], { type: "text/csv" });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = url;
                          a.download = `boost-coupons-${Date.now()}.csv`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="flex items-center gap-1.5 text-xs text-yellow-400/70 hover:text-yellow-300 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" /> Export CSV
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto">
                      {boostBatch.map(code => (
                        <button
                          key={code}
                          onClick={() => copyCode(code)}
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono text-xs transition-colors"
                          style={{ background: "rgba(251,191,36,0.08)", border: "1px solid rgba(251,191,36,0.22)", color: "#fde68a" }}
                        >
                          <Crown className="w-3 h-3 text-yellow-500" />
                          {code}
                          {copiedCode === code
                            ? <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            : <Copy className="w-3 h-3 text-yellow-600" />
                          }
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Mystery / Random Amount Coupon */}
        <div className="rounded-2xl border border-purple-500/25 bg-white/5 backdrop-blur-sm p-6">
          <div className="flex items-center gap-2 mb-5">
            <Sparkles className="w-5 h-5 text-purple-400" />
            <h2 className="text-base font-semibold text-white">Mystery Coupon</h2>
            <span className="ml-1 px-2 py-0.5 rounded-full text-xs font-medium"
              style={{ background: "rgba(168,85,247,0.15)", color: "#c084fc", border: "1px solid rgba(168,85,247,0.28)" }}>
              Random Amount · Multi-Use
            </span>
          </div>

          <form onSubmit={handleMysteryGenerate} className="space-y-5">
            {/* Prize Tiers */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs text-purple-300/80 font-medium">Prize Tiers</label>
                <div className="flex items-center gap-3">
                  <span className={`text-xs font-medium tabular-nums ${mysteryChanceOk ? "text-emerald-400" : "text-amber-400"}`}>
                    Total: {mysteryTotalChance.toFixed(1)}% {mysteryChanceOk ? "✓" : `(need ${(100 - mysteryTotalChance).toFixed(1)}% more)`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMysteryTiers(prev => [...prev, { amount: "", chance: "" }])}
                    disabled={mysteryTiers.length >= 10}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs transition-colors disabled:opacity-40"
                    style={{ background: "rgba(168,85,247,0.12)", color: "#c084fc", border: "1px solid rgba(168,85,247,0.25)" }}
                  >
                    <Plus className="w-3 h-3" /> Add Tier
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {mysteryTiers.map((tier, idx) => {
                  const chance = parseFloat(tier.chance) || 0;
                  const barWidth = Math.min(100, chance);
                  return (
                    <div key={idx} className="flex items-center gap-2 group">
                      <div className="flex items-center gap-1.5 flex-1 min-w-0 rounded-xl border border-purple-500/20 bg-white/[0.04] px-3 py-2 focus-within:border-purple-500/50 transition-colors">
                        <span className="text-xs text-gray-500 shrink-0">$</span>
                        <input
                          type="number"
                          placeholder="Amount"
                          value={tier.amount}
                          min="0.01"
                          step="0.01"
                          onChange={e => setMysteryTiers(prev => prev.map((t, i) => i === idx ? { ...t, amount: e.target.value } : t))}
                          className="w-20 bg-transparent text-sm text-white outline-none placeholder:text-gray-600 tabular-nums"
                        />
                        <span className="text-gray-700 shrink-0 mx-1">·</span>
                        <div className="flex-1 relative">
                          <div className="flex items-center gap-1.5">
                            <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                              <div
                                className={`h-1.5 rounded-full transition-all ${chance > 0 ? "bg-purple-500" : "bg-transparent"}`}
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>
                            <input
                              type="number"
                              placeholder="Chance"
                              value={tier.chance}
                              min="0.1"
                              max="100"
                              step="0.1"
                              onChange={e => setMysteryTiers(prev => prev.map((t, i) => i === idx ? { ...t, chance: e.target.value } : t))}
                              className="w-16 bg-transparent text-sm text-white outline-none placeholder:text-gray-600 text-right tabular-nums"
                            />
                            <span className="text-xs text-gray-500 shrink-0">%</span>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setMysteryTiers(prev => prev.filter((_, i) => i !== idx))}
                        disabled={mysteryTiers.length <= 2}
                        className="p-1.5 rounded-lg text-gray-700 hover:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-30 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Distribution preview */}
              {mysteryChanceOk && (
                <div className="mt-3 flex gap-0.5 h-2 rounded-full overflow-hidden">
                  {mysteryTiers.map((tier, idx) => {
                    const chance = parseFloat(tier.chance) || 0;
                    const colors = ["#a855f7","#8b5cf6","#7c3aed","#6d28d9","#5b21b6","#4c1d95","#c084fc","#d8b4fe","#e9d5ff","#f3e8ff"];
                    return chance > 0 ? (
                      <div
                        key={idx}
                        className="h-full transition-all"
                        style={{ width: `${chance}%`, background: colors[idx % colors.length] }}
                        title={`$${parseFloat(tier.amount || "0").toFixed(2)}: ${chance}%`}
                      />
                    ) : null;
                  })}
                </div>
              )}
            </div>

            {/* Config row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-purple-300/60 mb-1.5 flex items-center gap-1">
                  <Infinity className="w-3.5 h-3.5" /> Max Uses
                </label>
                <input
                  type="number"
                  value={mysteryMaxUses}
                  onChange={e => setMysteryMaxUses(e.target.value)}
                  min={1}
                  max={100000}
                  className="w-full bg-white/5 border border-purple-500/25 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-purple-500/60"
                />
              </div>
              <div>
                <label className="block text-xs text-purple-300/60 mb-1.5 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> Valid For
                </label>
                <select
                  value={mysteryExpiry}
                  onChange={e => setMysteryExpiry(e.target.value)}
                  className="w-full bg-white/5 border border-purple-500/25 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-purple-500/60 [color-scheme:dark]"
                >
                  {EXPIRY_OPTIONS.map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-purple-300/60 mb-1.5 flex items-center gap-1">
                  <Ticket className="w-3.5 h-3.5" /> Custom Code
                </label>
                <input
                  type="text"
                  placeholder="e.g. MYSTERY50"
                  value={mysteryCustomCode}
                  onChange={e => setMysteryCustomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16))}
                  maxLength={16}
                  className="w-full bg-white/5 border border-purple-500/25 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-purple-500/60 placeholder:font-sans"
                />
                <p className="text-xs text-purple-500/40 mt-1">Optional · auto-generated if blank</p>
              </div>
            </div>

            <button
              type="submit"
              disabled={mysteryGenerating || !mysteryChanceOk}
              className="w-full py-2.5 rounded-xl font-semibold text-sm transition-all disabled:opacity-50 flex items-center justify-center gap-2"
              style={{ background: "rgba(168,85,247,0.2)", color: "#c084fc", border: "1px solid rgba(168,85,247,0.35)" }}
            >
              <Sparkles className="w-4 h-4" />
              {mysteryGenerating ? "Generating…" : "Generate Mystery Coupon"}
            </button>
          </form>

          {mysteryError && (
            <div className="mt-3 flex items-center gap-2 text-red-400 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" /> {mysteryError}
            </div>
          )}

          {mysterySuccess && (
            <div className="mt-4 flex items-start gap-2 text-purple-300 text-sm">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p>{mysterySuccess}</p>
                {mysteryBatch.length > 0 && (
                  <div className="mt-3 space-y-2">
                    <span className="text-xs text-purple-400/60">Click a code to copy · share with users</span>
                    <div className="flex flex-wrap gap-2">
                      {mysteryBatch.map(code => (
                        <button
                          key={code}
                          onClick={() => copyCode(code)}
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono text-xs transition-colors"
                          style={{ background: "rgba(168,85,247,0.1)", border: "1px solid rgba(168,85,247,0.25)", color: "#d8b4fe" }}
                        >
                          <Sparkles className="w-3 h-3 text-purple-400" />
                          {code}
                          {copiedCode === code
                            ? <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            : <Copy className="w-3 h-3 text-purple-600" />
                          }
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Today's Redemptions by IP */}
        <div className="rounded-2xl border border-white/10 bg-white/5 backdrop-blur-sm overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-violet-400" />
              <span className="text-sm font-medium text-white">Redemptions by IP</span>
              {byIp && (
                <span className="text-xs text-gray-500">
                  · {byIp.totalRedemptions} redemption{byIp.totalRedemptions !== 1 ? "s" : ""} from {byIp.uniqueIps} IP{byIp.uniqueIps !== 1 ? "s" : ""}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/5 border border-white/10">
                <Calendar className="w-3.5 h-3.5 text-gray-400" />
                <input
                  type="date"
                  value={byIpDate}
                  max={todayLocalIso()}
                  onChange={(e) => setByIpDate(e.target.value || todayLocalIso())}
                  className="bg-transparent text-xs text-white outline-none [color-scheme:dark]"
                />
              </div>
              <button
                onClick={() => setByIpDate(todayLocalIso())}
                className="px-3 py-1 rounded-lg bg-white/5 text-gray-400 hover:text-white text-xs font-medium transition-colors"
                title="Jump to today"
              >
                Today
              </button>
              <button
                onClick={fetchByIp}
                className="p-1.5 rounded-lg bg-white/5 text-gray-400 hover:text-white transition-colors"
                title="Refresh"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {byIpLoading && !byIp ? (
            <div className="p-8 text-center text-gray-500 text-sm">Loading…</div>
          ) : !byIp || byIp.items.length === 0 ? (
            <div className="p-8 text-center text-gray-500 text-sm">
              No coupon redemptions on {byIp?.date ?? byIpDate}
            </div>
          ) : (
            <ul className="divide-y divide-white/5">
              {byIp.items.map((g) => {
                const isOpen = expandedIp === g.ip;
                return (
                  <li key={g.ip}>
                    <button
                      onClick={() => setExpandedIp(isOpen ? null : g.ip)}
                      className="w-full flex items-center gap-3 px-6 py-3 hover:bg-white/5 transition-colors text-left"
                    >
                      {isOpen
                        ? <ChevronDown className="w-4 h-4 text-gray-500 shrink-0" />
                        : <ChevronRight className="w-4 h-4 text-gray-500 shrink-0" />
                      }
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-md font-mono text-xs ${ipBadge(g.count)}`}>
                        {g.ip}
                      </span>
                      <span className={`text-xs font-medium ${ipColor(g.count)}`}>
                        {g.count}× redeemed
                      </span>
                      <span className="ml-auto flex items-center gap-3 text-xs text-gray-400">
                        <span className="text-emerald-400 font-medium">${g.totalUsd}</span>
                        {g.lastRedeemedAt && (
                          <span className="hidden sm:inline text-gray-600">
                            last: {new Date(g.lastRedeemedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        )}
                      </span>
                    </button>

                    {isOpen && (
                      <div className="px-6 pb-4 pt-1 bg-black/20">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="text-left text-gray-500">
                              <th className="py-1.5 font-normal">Code</th>
                              <th className="py-1.5 font-normal">Amount</th>
                              <th className="py-1.5 font-normal">User</th>
                              <th className="py-1.5 font-normal text-right">Time</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/5">
                            {g.coupons.map((c) => (
                              <tr key={c.id}>
                                <td className="py-1.5">
                                  <button
                                    onClick={() => copyCode(c.code)}
                                    className="flex items-center gap-1.5 font-mono text-white hover:text-violet-400 transition-colors"
                                  >
                                    {c.code}
                                    {copiedCode === c.code
                                      ? <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                      : <Copy className="w-3 h-3 text-gray-600" />
                                    }
                                  </button>
                                </td>
                                <td className="py-1.5 text-emerald-400 font-medium">
                                  ${parseFloat(c.amountUsd).toFixed(2)}
                                </td>
                                <td className="py-1.5 text-gray-300">
                                  {c.redeemedByEmail
                                    ?? (c.redeemedBy ? c.redeemedBy.slice(0, 10) + "…" : "—")}
                                </td>
                                <td className="py-1.5 text-right text-gray-500">
                                  {c.redeemedAt
                                    ? new Date(c.redeemedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
                                    : "—"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Coupon List */}
        <div className="rounded-2xl border border-white/10 bg-white/5 backdrop-blur-sm overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-gray-400" />
              <span className="text-sm font-medium text-white">All Coupons</span>
              <span className="text-xs text-gray-500">({total} total)</span>
            </div>
            <div className="flex items-center gap-2">
              {(["all", "unused", "redeemed"] as const).map(f => (
                <button
                  key={f}
                  onClick={() => { setFilter(f); setPage(1); }}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                    filter === f
                      ? "bg-violet-600 text-white"
                      : "bg-white/5 text-gray-400 hover:text-white"
                  }`}
                >
                  {f.charAt(0).toUpperCase() + f.slice(1)}
                </button>
              ))}
              <button
                onClick={fetchCoupons}
                className="p-1.5 rounded-lg bg-white/5 text-gray-400 hover:text-white transition-colors"
                title="Refresh"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {listLoading ? (
            <div className="p-8 text-center text-gray-500 text-sm">Loading…</div>
          ) : coupons.length === 0 ? (
            <div className="p-8 text-center text-gray-500 text-sm">No coupons found</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-left">
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium">Code</th>
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium">Amount</th>
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium">Status / Uses</th>
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium">Expires</th>
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium">Redeemed By</th>
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium">IP Address</th>
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium">Created</th>
                    <th className="px-4 py-3 text-xs text-gray-400 font-medium"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {coupons.map(c => {
                    const isMultiUse = c.maxUses !== null && c.maxUses > 1;
                    const usePct = isMultiUse ? Math.min(100, (c.usedCount / c.maxUses!) * 100) : (c.isRedeemed ? 100 : 0);
                    const isExpired = c.expiresAt ? new Date(c.expiresAt) < new Date() : false;
                    return (
                      <tr key={c.id} className="hover:bg-white/3 transition-colors">
                        <td className="px-4 py-3">
                          <button
                            onClick={() => copyCode(c.code)}
                            className="flex items-center gap-1.5 font-mono text-xs text-white hover:text-violet-400 transition-colors"
                          >
                            {c.code}
                            {copiedCode === c.code
                              ? <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                              : <Copy className="w-3 h-3 text-gray-600" />
                            }
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          {c.couponType === "level_boost" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold"
                              style={{ background: "rgba(251,191,36,0.12)", color: "#fbbf24", border: "1px solid rgba(251,191,36,0.28)" }}>
                              <Crown className="w-3 h-3" /> Level 10
                            </span>
                          ) : c.couponType === "random_balance" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold"
                              style={{ background: "rgba(168,85,247,0.12)", color: "#c084fc", border: "1px solid rgba(168,85,247,0.28)" }}>
                              <Sparkles className="w-3 h-3" /> Mystery
                            </span>
                          ) : (
                            <span className="text-emerald-400 font-medium">${parseFloat(c.amountUsd).toFixed(2)}</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {isMultiUse ? (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className={`text-xs font-medium ${isExpired ? "text-rose-400" : c.usedCount >= c.maxUses! ? "text-rose-400" : "text-yellow-400"}`}>
                                  {c.usedCount}/{c.maxUses} uses
                                </span>
                                {c.usedCount >= c.maxUses! && (
                                  <span className="px-1.5 py-0.5 rounded text-xs bg-rose-500/15 text-rose-400">Full</span>
                                )}
                              </div>
                              <div className="w-full bg-white/10 rounded-full h-1.5">
                                <div
                                  className={`h-1.5 rounded-full transition-all ${usePct >= 100 ? "bg-rose-500" : "bg-yellow-400"}`}
                                  style={{ width: `${usePct}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            c.isRedeemed ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400 text-xs">
                                <CheckCircle2 className="w-3 h-3" /> Redeemed
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 text-xs">
                                Unused
                              </span>
                            )
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {c.expiresAt ? (
                            <span className={isExpired ? "text-rose-400" : "text-gray-400"}>
                              {formatExpiry(c.expiresAt)}
                            </span>
                          ) : (
                            <span className="text-gray-600 flex items-center gap-1">
                              <Infinity className="w-3 h-3" /> Never
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-400">
                          {c.isRedeemed && !isMultiUse ? (
                            <>
                              <div className="font-medium text-gray-300">
                                {c.redeemedByEmail ?? (c.redeemedBy ? c.redeemedBy.slice(0, 10) + "…" : "—")}
                              </div>
                              {c.redeemedAt && (
                                <div className="text-gray-600 mt-0.5">{new Date(c.redeemedAt).toLocaleDateString()}</div>
                              )}
                            </>
                          ) : isMultiUse ? (
                            <span className="text-gray-600">{c.usedCount} user{c.usedCount !== 1 ? "s" : ""}</span>
                          ) : "—"}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {c.redeemedIp && !isMultiUse ? (
                            <div className="flex flex-col gap-1">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-xs w-fit ${ipBadge(c.userRedemptionCount)}`}
                                title={`This user has redeemed ${c.userRedemptionCount} coupon${c.userRedemptionCount !== 1 ? "s" : ""}`}
                              >
                                {c.redeemedIp}
                              </span>
                              {c.userRedemptionCount >= 2 && (
                                <span className={`text-xs ${ipColor(c.userRedemptionCount)}`}>
                                  {c.userRedemptionCount}× redeemed
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-600">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500">
                          {new Date(c.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1">
                            {isMultiUse && (
                              <button
                                onClick={() => openEdit(c)}
                                className="p-1.5 rounded-lg text-gray-600 hover:text-yellow-400 hover:bg-yellow-500/10 transition-colors"
                                title="Edit uses / expiry"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {!c.isRedeemed && (
                              <button
                                onClick={() => handleDelete(c.id)}
                                disabled={deleteId === c.id}
                                className="p-1.5 rounded-lg text-gray-600 hover:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-40"
                                title="Delete coupon"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 px-6 py-4 border-t border-white/10">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-3 py-1.5 rounded-lg bg-white/5 text-gray-400 hover:text-white text-xs disabled:opacity-40 transition-colors"
              >
                Previous
              </button>
              <span className="text-xs text-gray-500">Page {page} of {totalPages}</span>
              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="px-3 py-1.5 rounded-lg bg-white/5 text-gray-400 hover:text-white text-xs disabled:opacity-40 transition-colors"
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── Edit Coupon Modal ── */}
      {editCoupon && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-yellow-500/30 bg-[#1a1a2e] shadow-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Crown className="w-5 h-5 text-yellow-400" />
                <h3 className="text-base font-semibold text-white">Edit Boost Coupon</h3>
              </div>
              <button onClick={() => setEditCoupon(null)} className="p-1.5 rounded-lg text-gray-500 hover:text-white hover:bg-white/10 transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mb-4 px-3 py-2 rounded-lg bg-white/5 border border-white/10 font-mono text-sm text-yellow-300 text-center tracking-widest">
              {editCoupon.code}
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs text-yellow-400/70 mb-1.5 flex items-center gap-1">
                  <Infinity className="w-3.5 h-3.5" /> Max Total Uses
                </label>
                <input
                  type="number"
                  value={editMaxUses}
                  onChange={e => setEditMaxUses(e.target.value)}
                  min={editCoupon.usedCount || 1}
                  max={100000}
                  className="w-full bg-white/5 border border-yellow-500/25 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-yellow-500/60 focus:ring-1 focus:ring-yellow-500/25"
                />
                <p className="text-xs text-gray-500 mt-1">Currently used {editCoupon.usedCount} time{editCoupon.usedCount !== 1 ? "s" : ""}</p>
              </div>

              <div>
                <label className="block text-xs text-yellow-400/70 mb-1.5 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> Valid For (from now)
                </label>
                <select
                  value={editExpiry}
                  onChange={e => setEditExpiry(e.target.value)}
                  className="w-full bg-white/5 border border-yellow-500/25 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-yellow-500/60 [color-scheme:dark]"
                >
                  {EXPIRY_OPTIONS.map(o => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {editError && (
              <div className="mt-3 flex items-center gap-2 text-red-400 text-xs">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {editError}
              </div>
            )}

            <div className="flex gap-3 mt-5">
              <button
                onClick={() => setEditCoupon(null)}
                className="flex-1 px-4 py-2 rounded-lg bg-white/5 text-gray-400 hover:text-white text-sm transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleEditSave}
                disabled={editSaving}
                className="flex-1 px-4 py-2 rounded-lg font-medium text-sm transition-colors disabled:opacity-50"
                style={{ background: "rgba(251,191,36,0.18)", color: "#fbbf24", border: "1px solid rgba(251,191,36,0.3)" }}
              >
                {editSaving ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
