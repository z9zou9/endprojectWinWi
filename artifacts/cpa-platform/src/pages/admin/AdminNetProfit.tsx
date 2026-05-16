import { AppLayout } from "@/components/layout/AppLayout";
import { useState, useEffect, useCallback } from "react";
import {
  TrendingUp, DollarSign, BarChart3, Calendar, RefreshCw,
  ArrowLeftRight, AlertCircle, Info, Scissors, PenLine, Check, X,
} from "lucide-react";

const API_BASE = `${import.meta.env.BASE_URL}api`.replace(/\/+/g, "/").replace(/^\//, "/");

const NETWORK_LABELS: Record<string, { name: string; color: string }> = {
  adtowall:    { name: "AdTowall",    color: "#06b6d4" },
  offery:      { name: "Offery",      color: "#00f0c8" },
  pixylabs:    { name: "Pixylabs",    color: "#f97316" },
  adswedmedia: { name: "Adswedmedia", color: "#3b82f6" },
  ovnix:       { name: "Ovnix",       color: "#f59e0b" },
  zadfly:      { name: "Zadfly",      color: "#a855f7" },
  taskwall:    { name: "Taskwall",    color: "#1da1f2" },
  upwall:      { name: "UpWall",      color: "#22c55e" },
  playtime:    { name: "Playtime",    color: "#a855f7" },
  clickwall:   { name: "Clickwall",   color: "#f97316" },
  pubscale:    { name: "PubScale",    color: "#14b8a6" },
  gemiad:      { name: "GemiAd",      color: "#7c3aed" },
  flexwall:    { name: "FlexWall",    color: "#ec4899" },
  mmwall:      { name: "MMWall",      color: "#0ea5e9" },
  adtogame:    { name: "AdToGame",    color: "#10b981" },
};

function fmtUsd(n: number): string {
  return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

type PeriodKey = "today" | "week" | "month" | "alltime" | "custom";

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: "today",   label: "Today" },
  { key: "week",    label: "This Week" },
  { key: "month",   label: "This Month" },
  { key: "alltime", label: "All Time" },
  { key: "custom",  label: "Custom" },
];

type NetworkRow = {
  network: string;
  rate: number;
  conversions: number;
  netEarned: number;
  grossRevenue: number;
  postbackGross: number;
  manualAdj: number;
  profit: number;
  margin: number;
  deductionPct: number;
  deductionAmount: number;
  realProfit: number;
};

type ProfitData = {
  period: string;
  from: string;
  to: string;
  networks: NetworkRow[];
  totals: {
    conversions: number;
    netEarned: number;
    grossRevenue: number;
    profit: number;
    margin: number;
    totalDeduction: number;
    realProfit: number;
  };
  withdrawalsApproved: number;
  netAfterWithdrawals: number;
};

export default function AdminNetProfit() {
  const [period, setPeriod] = useState<PeriodKey>("month");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [profitData, setProfitData] = useState<ProfitData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Adjustments state
  const [adjMode, setAdjMode] = useState(false);
  const [savedAdj, setSavedAdj] = useState<Record<string, number>>({});
  const [draftAdj, setDraftAdj] = useState<Record<string, string>>({});
  const [adjSaving, setAdjSaving] = useState(false);
  const [adjError, setAdjError] = useState<string | null>(null);
  const [adjToast, setAdjToast] = useState(false);

  const fetchProfit = useCallback(async (p = period, cf = customFrom, ct = customTo) => {
    setLoading(true);
    setError(null);
    try {
      let url = `${API_BASE}/admin/net-profit?period=${p}`;
      if (p === "custom") {
        if (!cf || !ct) { setError("Select both dates for custom range"); setLoading(false); return; }
        url += `&from=${cf}&to=${ct}`;
      }
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Failed to load");
      setProfitData(await res.json() as ProfitData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load profit data");
    } finally {
      setLoading(false);
    }
  }, [period, customFrom, customTo]);

  // Load current adjustments from backend on mount
  useEffect(() => {
    fetch(`${API_BASE}/admin/offerwall-revenue-adjustments`, { credentials: "include" })
      .then(r => r.json() as Promise<{ adjustments: Record<string, number> }>)
      .then(data => { setSavedAdj(data.adjustments ?? {}); })
      .catch(() => {});
  }, []);

  useEffect(() => { fetchProfit("month"); }, []);

  function handlePeriod(p: PeriodKey) {
    setPeriod(p);
    if (p !== "custom") fetchProfit(p);
  }

  function enterAdjMode() {
    // Pre-fill draft from saved values
    const draft: Record<string, string> = {};
    for (const net of Object.keys(NETWORK_LABELS)) {
      draft[net] = (savedAdj[net] ?? 0) > 0 ? String(savedAdj[net]) : "";
    }
    setDraftAdj(draft);
    setAdjError(null);
    setAdjMode(true);
  }

  function cancelAdjMode() {
    setAdjMode(false);
    setAdjError(null);
  }

  async function saveAdj() {
    setAdjSaving(true);
    setAdjError(null);
    try {
      const payload: Record<string, number> = {};
      for (const [net, raw] of Object.entries(draftAdj)) {
        const v = raw === "" ? 0 : Number(raw);
        if (!isFinite(v) || v < 0) throw new Error(`Invalid value for ${NETWORK_LABELS[net]?.name ?? net}`);
        payload[net] = v;
      }
      const res = await fetch(`${API_BASE}/admin/offerwall-revenue-adjustments`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adjustments: payload }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))).error) ?? "Failed to save");
      const data = await res.json() as { adjustments: Record<string, number> };
      setSavedAdj(data.adjustments);
      setAdjMode(false);
      setAdjToast(true);
      setTimeout(() => setAdjToast(false), 2500);
      fetchProfit(period, customFrom, customTo);
    } catch (err) {
      setAdjError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setAdjSaving(false);
    }
  }

  const totals = profitData?.totals;
  const totalManualAdj = profitData?.networks.reduce((s, n) => s + (n.manualAdj ?? 0), 0) ?? 0;

  return (
    <AppLayout requireAdmin>
      <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">

        {/* Header */}
        <div className="flex items-center gap-3 mb-2">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
            style={{ background: "linear-gradient(135deg,#22c55e,#06b6d4)" }}
          >
            <TrendingUp size={20} />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold text-white">Net Profit</h1>
            <p className="text-sm text-white/50">Gross revenue, network deductions, user payouts and real net profit per network</p>
          </div>
          {/* Adjustment toggle */}
          {!adjMode && (
            <button
              onClick={enterAdjMode}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-amber-300 border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 transition-colors shrink-0"
            >
              <PenLine size={13} />
              Adjust Revenue
            </button>
          )}
        </div>

        {/* Info */}
        <div
          className="flex items-start gap-3 p-4 rounded-xl"
          style={{ background: "rgba(34,197,94,0.07)", border: "1px solid rgba(34,197,94,0.22)" }}
        >
          <Info size={15} className="text-emerald-400 mt-0.5 shrink-0" />
          <p className="text-xs text-white/65 leading-relaxed">
            <span className="text-white/90 font-semibold">Gross Revenue</span> = postback-recorded earnings + any manual adjustment.
            <span className="text-white/90 font-semibold"> Network Deduction</span> = platform fee the network charges (% of gross) — set in{" "}
            <a href="/admin/offerwall-rates" className="text-emerald-400 underline underline-offset-2">Offerwall Rates</a>.{" "}
            <span className="text-white/90 font-semibold">Real Net Profit</span> = Gross − User Payouts − Network Fees.
          </p>
        </div>

        {/* ── Adjustment panel ── */}
        {adjMode && (
          <div
            className="rounded-2xl overflow-hidden"
            style={{ border: "1px solid rgba(245,158,11,0.35)", background: "rgba(245,158,11,0.05)" }}
          >
            <div className="px-5 py-4 border-b border-amber-500/20 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <PenLine size={15} className="text-amber-400" />
                <span className="text-sm font-semibold text-white">Manual Revenue Adjustments</span>
              </div>
              <p className="text-xs text-white/50 hidden sm:block">
                Enter the actual gross from each network's dashboard to add unrecorded revenue
              </p>
            </div>
            <div className="p-5 grid grid-cols-2 sm:grid-cols-3 gap-3">
              {Object.keys(NETWORK_LABELS).map(net => {
                const meta = NETWORK_LABELS[net]!;
                const current = savedAdj[net] ?? 0;
                const draft = draftAdj[net] ?? "";
                const draftNum = draft === "" ? 0 : Number(draft);
                const changed = isFinite(draftNum) && draftNum !== current;
                return (
                  <div
                    key={net}
                    className="p-3 rounded-xl"
                    style={{
                      background: changed ? "rgba(245,158,11,0.08)" : "rgba(255,255,255,0.03)",
                      border: `1px solid ${changed ? "rgba(245,158,11,0.35)" : "rgba(255,255,255,0.07)"}`,
                    }}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ background: meta.color, boxShadow: `0 0 6px ${meta.color}80` }}
                      />
                      <span className="text-xs font-bold text-white truncate">{meta.name}</span>
                      {current > 0 && (
                        <span className="text-[10px] text-amber-400/80 font-mono ml-auto shrink-0">
                          +{fmtUsd(current)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-white/40 text-sm font-mono">$</span>
                      <input
                        type="number"
                        min={0}
                        step={0.01}
                        placeholder="0.00"
                        value={draft}
                        onChange={e => setDraftAdj(prev => ({ ...prev, [net]: e.target.value }))}
                        className="flex-1 w-0 min-w-0 px-2 py-1 rounded-md text-sm font-mono bg-black/40 border border-white/10 text-white focus:border-amber-400/60 focus:outline-none"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {adjError && (
              <div className="mx-5 mb-3 flex items-center gap-2 text-red-400 text-xs p-2.5 rounded-lg bg-red-500/10 border border-red-500/20">
                <AlertCircle size={12} /> {adjError}
              </div>
            )}

            <div className="px-5 pb-5 flex items-center justify-end gap-3">
              <p className="text-xs text-white/40 flex-1 hidden sm:block">
                Leave blank or 0 for no adjustment. Values are saved permanently until changed.
              </p>
              <button
                onClick={cancelAdjMode}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-white/60 hover:text-white border border-white/10 hover:bg-white/5 transition-colors"
              >
                <X size={13} /> Cancel
              </button>
              <button
                onClick={saveAdj}
                disabled={adjSaving}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white transition-all"
                style={{
                  background: "linear-gradient(135deg, #f59e0b, #d97706)",
                  boxShadow: "0 4px 16px rgba(245,158,11,0.35)",
                  opacity: adjSaving ? 0.6 : 1,
                }}
              >
                <Check size={13} />
                {adjSaving ? "Saving…" : "Save adjustments"}
              </button>
            </div>
          </div>
        )}

        {adjToast && (
          <div className="flex items-center gap-2 text-amber-400 text-xs font-bold p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
            <Check size={13} /> Revenue adjustments saved — table refreshed
          </div>
        )}

        {/* Period selector */}
        <div className="flex flex-wrap items-center gap-2">
          {PERIODS.map(p => (
            <button
              key={p.key}
              onClick={() => handlePeriod(p.key)}
              className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
                period === p.key
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                  : "bg-white/5 text-gray-400 hover:text-white border border-white/8"
              }`}
            >
              {p.label}
            </button>
          ))}

          {period === "custom" && (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
                <Calendar size={12} className="text-gray-500" />
                <input
                  type="date"
                  value={customFrom}
                  onChange={e => setCustomFrom(e.target.value)}
                  className="bg-transparent text-xs text-white outline-none [color-scheme:dark] w-28"
                />
              </div>
              <span className="text-gray-600 text-xs">→</span>
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
                <Calendar size={12} className="text-gray-500" />
                <input
                  type="date"
                  value={customTo}
                  onChange={e => setCustomTo(e.target.value)}
                  className="bg-transparent text-xs text-white outline-none [color-scheme:dark] w-28"
                />
              </div>
              <button
                onClick={() => fetchProfit("custom", customFrom, customTo)}
                className="px-4 py-2 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-sm font-medium hover:bg-emerald-500/30 transition-colors"
              >
                Apply
              </button>
            </div>
          )}

          <button
            onClick={() => fetchProfit(period, customFrom, customTo)}
            className="ml-auto p-2 rounded-xl bg-white/5 text-gray-400 hover:text-white border border-white/8 transition-colors"
            title="Refresh"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2 text-red-400 text-sm p-3 rounded-xl bg-red-500/10 border border-red-500/20">
            <AlertCircle size={14} /> {error}
          </div>
        )}

        {loading && !profitData ? (
          <div className="py-20 text-center text-gray-500 text-sm">Loading…</div>
        ) : profitData && totals ? (
          <>
            {/* Summary cards */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {/* Gross Revenue */}
              <div className="p-4 rounded-2xl" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.09)" }}>
                <div className="flex items-center gap-2 mb-2.5" style={{ color: "#06b6d4" }}>
                  <BarChart3 size={15} />
                  <span className="text-[10px] font-semibold uppercase tracking-wide">Gross Revenue</span>
                </div>
                <div className="text-xl font-bold text-white tabular-nums">{fmtUsd(totals.grossRevenue)}</div>
                <div className="text-xs text-gray-500 mt-1">
                  {totals.conversions.toLocaleString()} conversions
                  {totalManualAdj > 0 && (
                    <span className="text-amber-400/80"> · +{fmtUsd(totalManualAdj)} adj.</span>
                  )}
                </div>
              </div>

              {/* User Payouts */}
              <div className="p-4 rounded-2xl" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.09)" }}>
                <div className="flex items-center gap-2 mb-2.5" style={{ color: "#a855f7" }}>
                  <DollarSign size={15} />
                  <span className="text-[10px] font-semibold uppercase tracking-wide">User Payouts</span>
                </div>
                <div className="text-xl font-bold text-white tabular-nums">{fmtUsd(totals.netEarned)}</div>
                <div className="text-xs text-gray-500 mt-1">{(100 - totals.margin).toFixed(1)}% of gross</div>
              </div>

              {/* Network Fees */}
              <div className="p-4 rounded-2xl" style={{ background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.20)" }}>
                <div className="flex items-center gap-2 mb-2.5" style={{ color: "#f87171" }}>
                  <Scissors size={15} />
                  <span className="text-[10px] font-semibold uppercase tracking-wide">Network Fees</span>
                </div>
                <div className="text-xl font-bold text-red-300 tabular-nums">−{fmtUsd(totals.totalDeduction)}</div>
                <div className="text-xs text-gray-500 mt-1">
                  {totals.grossRevenue > 0
                    ? ((totals.totalDeduction / totals.grossRevenue) * 100).toFixed(1)
                    : "0.0"}% of gross
                </div>
              </div>

              {/* Gross Margin */}
              <div className="p-4 rounded-2xl" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.09)" }}>
                <div className="flex items-center gap-2 mb-2.5" style={{ color: "#94a3b8" }}>
                  <TrendingUp size={15} />
                  <span className="text-[10px] font-semibold uppercase tracking-wide">Gross Margin</span>
                </div>
                <div className="text-xl font-bold text-white tabular-nums">{fmtUsd(totals.profit)}</div>
                <div className="text-xs text-gray-500 mt-1">{totals.margin.toFixed(1)}% before fees</div>
              </div>

              {/* Real Net Profit */}
              <div
                className="p-4 rounded-2xl lg:col-span-1 col-span-2"
                style={{
                  background: totals.realProfit >= 0 ? "rgba(34,197,94,0.10)" : "rgba(239,68,68,0.10)",
                  border: `1px solid ${totals.realProfit >= 0 ? "rgba(34,197,94,0.30)" : "rgba(239,68,68,0.30)"}`,
                }}
              >
                <div className="flex items-center gap-2 mb-2.5" style={{ color: totals.realProfit >= 0 ? "#22c55e" : "#ef4444" }}>
                  <ArrowLeftRight size={15} />
                  <span className="text-[10px] font-semibold uppercase tracking-wide">Real Net Profit</span>
                </div>
                <div
                  className="text-xl font-bold tabular-nums"
                  style={{ color: totals.realProfit >= 0 ? "#4ade80" : "#f87171" }}
                >
                  {totals.realProfit >= 0 ? "+" : ""}{fmtUsd(totals.realProfit)}
                </div>
                <div className="text-xs text-gray-500 mt-1">
                  {totals.grossRevenue > 0
                    ? ((totals.realProfit / totals.grossRevenue) * 100).toFixed(1)
                    : "0.0"}% true margin
                </div>
              </div>
            </div>

            {/* Per-network table */}
            <div
              className="rounded-2xl overflow-hidden"
              style={{ border: "1px solid rgba(255,255,255,0.08)" }}
            >
              <div className="px-5 py-4 border-b border-white/8 flex items-center gap-2">
                <BarChart3 size={15} className="text-cyan-400" />
                <span className="text-sm font-semibold text-white">Breakdown by Network</span>
              </div>

              {profitData.networks.length === 0 ? (
                <div className="py-12 text-center text-gray-500 text-sm">
                  No conversions found in this period
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left" style={{ borderBottom: "1px solid rgba(255,255,255,0.07)" }}>
                        <th className="px-4 py-3 text-xs text-gray-400 font-medium">Network</th>
                        <th className="px-4 py-3 text-xs text-gray-400 font-medium text-right">Share</th>
                        <th className="px-4 py-3 text-xs text-gray-400 font-medium text-right">Conv.</th>
                        <th className="px-4 py-3 text-xs text-gray-400 font-medium text-right">Gross Rev.</th>
                        <th className="px-4 py-3 text-xs text-gray-400 font-medium text-right">User Earned</th>
                        <th className="px-4 py-3 text-xs text-gray-400 font-medium text-right">
                          <span className="text-red-400/80">Deduction</span>
                        </th>
                        <th className="px-4 py-3 text-xs text-gray-400 font-medium text-right">Gross Profit</th>
                        <th className="px-4 py-3 text-xs text-gray-400 font-medium text-right">
                          <span className="text-emerald-400">Real Profit</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {profitData.networks.map(row => {
                        const meta = NETWORK_LABELS[row.network] ?? { name: row.network, color: "#94a3b8" };
                        return (
                          <tr
                            key={row.network}
                            className="transition-colors hover:bg-white/[0.025]"
                            style={{ borderBottom: "1px solid rgba(255,255,255,0.05)" }}
                          >
                            {/* Network */}
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ background: meta.color, boxShadow: `0 0 6px ${meta.color}80` }}
                                />
                                <span className="font-medium text-white">{meta.name}</span>
                              </div>
                            </td>
                            {/* Share rate */}
                            <td className="px-4 py-3.5 text-right">
                              <span className="text-xs font-mono text-gray-300">{row.rate}%</span>
                            </td>
                            {/* Conversions */}
                            <td className="px-4 py-3.5 text-right text-sm text-gray-300 tabular-nums">
                              {row.conversions.toLocaleString()}
                            </td>
                            {/* Gross Revenue — shows +adj badge if there's a manual adjustment */}
                            <td className="px-4 py-3.5 text-right tabular-nums text-sm">
                              <div className="flex flex-col items-end gap-0.5">
                                <span className="font-mono text-cyan-400">{fmtUsd(row.grossRevenue)}</span>
                                {(row.manualAdj ?? 0) > 0 && (
                                  <span className="text-[10px] font-mono text-amber-400/80">
                                    +{fmtUsd(row.manualAdj)} adj.
                                  </span>
                                )}
                              </div>
                            </td>
                            {/* User Earned */}
                            <td className="px-4 py-3.5 text-right font-mono text-gray-400 tabular-nums text-sm">
                              {fmtUsd(row.netEarned)}
                            </td>
                            {/* Deduction */}
                            <td className="px-4 py-3.5 text-right tabular-nums text-sm">
                              {row.deductionPct > 0 ? (
                                <div className="flex flex-col items-end gap-0.5">
                                  <span className="font-mono text-red-400">−{fmtUsd(row.deductionAmount)}</span>
                                  <span className="text-[10px] text-red-400/60 font-mono">{row.deductionPct}%</span>
                                </div>
                              ) : (
                                <span className="text-gray-600 text-xs">—</span>
                              )}
                            </td>
                            {/* Gross Profit (before deduction) */}
                            <td className="px-4 py-3.5 text-right font-mono tabular-nums text-sm text-gray-400">
                              {fmtUsd(row.profit)}
                            </td>
                            {/* Real Profit */}
                            <td className="px-4 py-3.5 text-right font-mono tabular-nums text-sm">
                              <span className={row.realProfit >= 0 ? "text-emerald-400" : "text-red-400"}>
                                {row.realProfit >= 0 ? "+" : ""}{fmtUsd(row.realProfit)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr style={{ background: "rgba(255,255,255,0.03)", borderTop: "1px solid rgba(255,255,255,0.10)" }}>
                        <td className="px-4 py-3.5 text-sm font-bold text-white" colSpan={2}>Total</td>
                        <td className="px-4 py-3.5 text-right text-sm font-bold text-white tabular-nums">
                          {totals.conversions.toLocaleString()}
                        </td>
                        <td className="px-4 py-3.5 text-right tabular-nums text-sm">
                          <div className="flex flex-col items-end gap-0.5">
                            <span className="font-mono font-bold text-cyan-400">{fmtUsd(totals.grossRevenue)}</span>
                            {totalManualAdj > 0 && (
                              <span className="text-[10px] font-mono text-amber-400/80">+{fmtUsd(totalManualAdj)} adj.</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-bold text-gray-300 tabular-nums text-sm">
                          {fmtUsd(totals.netEarned)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-bold text-red-400 tabular-nums text-sm">
                          {totals.totalDeduction > 0 ? `−${fmtUsd(totals.totalDeduction)}` : "—"}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-bold text-gray-400 tabular-nums text-sm">
                          {fmtUsd(totals.profit)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-bold tabular-nums text-sm">
                          <span className={totals.realProfit >= 0 ? "text-emerald-400" : "text-red-400"}>
                            {totals.realProfit >= 0 ? "+" : ""}{fmtUsd(totals.realProfit)}
                          </span>
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>

            {/* Formula footnote */}
            <div
              className="flex items-start gap-3 p-4 rounded-xl text-sm"
              style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}
            >
              <ArrowLeftRight size={14} className="text-gray-500 mt-0.5 shrink-0" />
              <p className="text-gray-400 leading-relaxed">
                <span className="text-white font-semibold">Real Net Profit</span>
                {" "}= Gross Revenue − User Payouts − Network Fees ·{" "}
                <span className="text-amber-400/80 font-semibold">Manual adj.</span>
                {" "}= unrecorded revenue entered via the{" "}
                <button onClick={enterAdjMode} className="text-amber-400 underline underline-offset-2">Adjust Revenue</button>
                {" "}button ·{" "}
                <span className="text-white/50">Gross is back-calculated from current rates · Set network fees in{" "}
                  <a href="/admin/offerwall-rates" className="text-cyan-400 underline underline-offset-2">Offerwall Rates</a>
                </span>
              </p>
            </div>
          </>
        ) : null}

      </div>
    </AppLayout>
  );
}
