import { AppLayout } from "@/components/layout/AppLayout";
import { useState, useEffect } from "react";
import { Gauge, Save, RotateCcw, Info, AlertCircle, CheckCircle2, Scissors } from "lucide-react";

const API_BASE = `${import.meta.env.BASE_URL}api`.replace(/\/+/g, "/").replace(/^\//, "/");

type RatesMap = Record<string, number>;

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

function clampPct(v: number): number {
  if (!isFinite(v)) return 0;
  return Math.max(0, Math.min(100, Math.round(v * 100) / 100));
}

function SliderRow({
  net,
  value,
  saved,
  onChange,
  onReset,
  previewLine,
  accentColor,
}: {
  net: string;
  value: number;
  saved: number;
  onChange: (v: number) => void;
  onReset: () => void;
  previewLine: React.ReactNode;
  accentColor: (v: number) => string;
}) {
  const meta = NETWORK_LABELS[net] ?? { name: net, color: "#94a3b8" };
  const rowDirty = saved !== value;
  const trackColor = accentColor(value);
  return (
    <div
      className="p-3 rounded-xl transition-colors"
      style={{
        background: rowDirty ? "rgba(168,85,247,0.06)" : "rgba(255,255,255,0.03)",
        border: `1px solid ${rowDirty ? "rgba(168,85,247,0.30)" : "rgba(255,255,255,0.06)"}`,
      }}
    >
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2.5 w-36 shrink-0">
          <span
            className="w-3 h-3 rounded-full shrink-0"
            style={{ background: meta.color, boxShadow: `0 0 8px ${meta.color}80` }}
          />
          <span className="text-sm font-bold text-white truncate">{meta.name}</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={value}
          onChange={e => onChange(Number(e.target.value))}
          className="flex-1 accent-cyan-400"
          style={{ accentColor: trackColor }}
        />
        <div className="flex items-center gap-1 shrink-0">
          <input
            type="number"
            min={0}
            max={100}
            step={0.1}
            value={value}
            onChange={e => onChange(Number(e.target.value))}
            className="w-16 px-2 py-1 rounded-md text-sm font-mono text-right bg-black/40 border border-white/10 text-white focus:border-cyan-400/60 focus:outline-none"
          />
          <span className="text-sm font-bold" style={{ color: trackColor }}>%</span>
        </div>
        <button
          onClick={onReset}
          disabled={!rowDirty}
          className="shrink-0 w-8 h-8 rounded-md flex items-center justify-center text-white/50 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          title="Reset row"
        >
          <RotateCcw size={14} />
        </button>
      </div>
      <div className="ml-[156px] mt-1.5 text-[10px] text-white/40 font-mono">
        {previewLine}
        {rowDirty && (
          <span className="ml-2 text-purple-400">(was {saved}%)</span>
        )}
      </div>
    </div>
  );
}

export default function AdminOfferwallRates() {
  // ── Revenue share rates ────────────────────────────────────────────────────
  const [savedRates, setSavedRates] = useState<RatesMap>({});
  const [draftRates, setDraftRates] = useState<RatesMap>({});
  const [networks, setNetworks] = useState<string[]>([]);
  const [loadingRates, setLoadingRates] = useState(true);
  const [savingRates, setSavingRates] = useState(false);
  const [rateToast, setRateToast] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);

  // ── Deductions ─────────────────────────────────────────────────────────────
  const [savedDeductions, setSavedDeductions] = useState<RatesMap>({});
  const [draftDeductions, setDraftDeductions] = useState<RatesMap>({});
  const [loadingDeductions, setLoadingDeductions] = useState(true);
  const [savingDeductions, setSavingDeductions] = useState(false);
  const [deductionToast, setDeductionToast] = useState(false);
  const [deductionError, setDeductionError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/admin/offerwall-rates`, { credentials: "include" })
      .then(async r => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Failed to load rates");
        return r.json() as Promise<{ rates: RatesMap; networks: string[] }>;
      })
      .then(data => {
        setSavedRates(data.rates);
        setDraftRates(data.rates);
        setNetworks(data.networks);
        setLoadingRates(false);
      })
      .catch(err => {
        setRateError(err instanceof Error ? err.message : "Could not load rates");
        setLoadingRates(false);
      });

    fetch(`${API_BASE}/admin/offerwall-deductions`, { credentials: "include" })
      .then(async r => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Failed to load deductions");
        return r.json() as Promise<{ deductions: RatesMap }>;
      })
      .then(data => {
        setSavedDeductions(data.deductions);
        setDraftDeductions(data.deductions);
        setLoadingDeductions(false);
      })
      .catch(err => {
        setDeductionError(err instanceof Error ? err.message : "Could not load deductions");
        setLoadingDeductions(false);
      });
  }, []);

  const isRatesDirty = networks.some(net => (savedRates[net] ?? 100) !== (draftRates[net] ?? 100));
  const isDeductionsDirty = networks.some(net => (savedDeductions[net] ?? 0) !== (draftDeductions[net] ?? 0));

  async function handleSaveRates() {
    setSavingRates(true);
    setRateError(null);
    try {
      const changed: RatesMap = {};
      for (const net of networks) {
        const s = savedRates[net] ?? 100;
        const d = draftRates[net] ?? 100;
        if (s !== d) changed[net] = d;
      }
      if (Object.keys(changed).length === 0) { setSavingRates(false); return; }
      const res = await fetch(`${API_BASE}/admin/offerwall-rates`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rates: changed }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))).error) ?? "Failed to save");
      const data = await res.json() as { rates: RatesMap };
      setSavedRates(data.rates);
      setDraftRates(data.rates);
      setRateToast(true);
      setTimeout(() => setRateToast(false), 2500);
    } catch (err) {
      setRateError(err instanceof Error ? err.message : "Could not save rates.");
    } finally {
      setSavingRates(false);
    }
  }

  async function handleSaveDeductions() {
    setSavingDeductions(true);
    setDeductionError(null);
    try {
      const changed: RatesMap = {};
      for (const net of networks) {
        const s = savedDeductions[net] ?? 0;
        const d = draftDeductions[net] ?? 0;
        if (s !== d) changed[net] = d;
      }
      if (Object.keys(changed).length === 0) { setSavingDeductions(false); return; }
      const res = await fetch(`${API_BASE}/admin/offerwall-deductions`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deductions: changed }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))).error) ?? "Failed to save");
      const data = await res.json() as { deductions: RatesMap };
      setSavedDeductions(data.deductions);
      setDraftDeductions(data.deductions);
      setDeductionToast(true);
      setTimeout(() => setDeductionToast(false), 2500);
    } catch (err) {
      setDeductionError(err instanceof Error ? err.message : "Could not save deductions.");
    } finally {
      setSavingDeductions(false);
    }
  }

  const loading = loadingRates || loadingDeductions;

  return (
    <AppLayout requireAdmin>
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-10">

        {/* ── Section 1: Revenue Share Rates ── */}
        <section className="space-y-5">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
              style={{ background: "linear-gradient(135deg,#06b6d4,#a855f7)" }}
            >
              <Gauge size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold text-white truncate">Revenue Share Rates</h1>
              <p className="text-sm text-white/50">Set the percentage of each offerwall payout credited to users</p>
            </div>
          </div>

          <div
            className="flex items-start gap-3 p-4 rounded-xl"
            style={{ background: "rgba(56,189,248,0.08)", border: "1px solid rgba(56,189,248,0.25)" }}
          >
            <Info size={16} className="text-cyan-400 mt-0.5 shrink-0" />
            <p className="text-xs text-white/70 leading-relaxed">
              Each network's rate is applied to every postback before crediting the user. Example:
              set <span className="font-mono text-white/90">AdToGame to 70%</span> and a $1.00 conversion
              credits the user $0.70 — you keep $0.30. Default is <span className="font-mono text-white/90">100%</span>.
              Changes take effect immediately. View profit in{" "}
              <a href="/admin/net-profit" className="text-cyan-400 hover:text-cyan-300 underline underline-offset-2">Net Profit</a>.
            </p>
          </div>

          {rateError && (
            <div className="flex items-start gap-3 p-3 rounded-lg" style={{ background: "rgba(239,68,68,0.10)", border: "1px solid rgba(239,68,68,0.30)" }}>
              <AlertCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
              <p className="text-xs text-red-300">{rateError}</p>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-12 text-white/40 text-sm">Loading…</div>
          ) : (
            <>
              <div className="space-y-2">
                {networks.map(net => (
                  <SliderRow
                    key={net}
                    net={net}
                    value={draftRates[net] ?? 100}
                    saved={savedRates[net] ?? 100}
                    onChange={v => setDraftRates(prev => ({ ...prev, [net]: clampPct(v) }))}
                    onReset={() => setDraftRates(prev => ({ ...prev, [net]: savedRates[net] ?? 100 }))}
                    accentColor={v => v >= 90 ? "#22c55e" : v >= 60 ? "#06b6d4" : v >= 30 ? "#f59e0b" : "#ef4444"}
                    previewLine={
                      <>
                        $1.00 payout → user gets{" "}
                        <span className="text-white/70">${((draftRates[net] ?? 100) / 100).toFixed(2)}</span>
                        {" "}· you keep{" "}
                        <span className="text-emerald-400/70">${((100 - (draftRates[net] ?? 100)) / 100).toFixed(2)}</span>
                      </>
                    }
                  />
                ))}
              </div>

              <div className="flex items-center justify-end gap-3 pt-1">
                {rateToast && (
                  <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-bold">
                    <CheckCircle2 size={14} /> Saved
                  </div>
                )}
                <button
                  onClick={() => setDraftRates(savedRates)}
                  disabled={!isRatesDirty || savingRates}
                  className="px-3 py-2 rounded-xl text-xs font-bold text-white/70 hover:text-white border border-white/10 hover:bg-white/5 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  Discard
                </button>
                <button
                  onClick={handleSaveRates}
                  disabled={!isRatesDirty || savingRates}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white transition-all"
                  style={{
                    background: isRatesDirty ? "linear-gradient(135deg, #06b6d4, #a855f7)" : "rgba(255,255,255,0.08)",
                    opacity: !isRatesDirty || savingRates ? 0.5 : 1,
                    cursor: !isRatesDirty || savingRates ? "not-allowed" : "pointer",
                    boxShadow: isRatesDirty ? "0 4px 24px rgba(168,85,247,0.35)" : "none",
                  }}
                >
                  <Save size={15} />
                  {savingRates ? "Saving…" : "Save rates"}
                </button>
              </div>
            </>
          )}
        </section>

        {/* ── Divider ── */}
        <div style={{ borderTop: "1px solid rgba(255,255,255,0.07)" }} />

        {/* ── Section 2: Network Deductions ── */}
        <section className="space-y-5">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
              style={{ background: "linear-gradient(135deg,#ef4444,#f97316)" }}
            >
              <Scissors size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-2xl font-bold text-white truncate">Network Deductions</h2>
              <p className="text-sm text-white/50">Platform fee charged by each network — deducted from your gross revenue</p>
            </div>
          </div>

          <div
            className="flex items-start gap-3 p-4 rounded-xl"
            style={{ background: "rgba(239,68,68,0.07)", border: "1px solid rgba(239,68,68,0.22)" }}
          >
            <Info size={16} className="text-red-400 mt-0.5 shrink-0" />
            <p className="text-xs text-white/70 leading-relaxed">
              This is the fee the <span className="font-bold text-white">network</span> takes from your gross revenue
              (not from user earnings). Example: if GemiAd charges <span className="font-mono text-white/90">15%</span>{" "}
              and your gross was <span className="font-mono text-white/90">$100</span>, the network keeps{" "}
              <span className="font-mono text-red-400">$15</span> and your real profit decreases by that amount.
              Default is <span className="font-mono text-white/90">0%</span>. Reflected in the{" "}
              <a href="/admin/net-profit" className="text-red-400 hover:text-red-300 underline underline-offset-2">Net Profit</a> page.
            </p>
          </div>

          {deductionError && (
            <div className="flex items-start gap-3 p-3 rounded-lg" style={{ background: "rgba(239,68,68,0.10)", border: "1px solid rgba(239,68,68,0.30)" }}>
              <AlertCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
              <p className="text-xs text-red-300">{deductionError}</p>
            </div>
          )}

          {!loading && (
            <>
              <div className="space-y-2">
                {networks.map(net => (
                  <SliderRow
                    key={net}
                    net={net}
                    value={draftDeductions[net] ?? 0}
                    saved={savedDeductions[net] ?? 0}
                    onChange={v => setDraftDeductions(prev => ({ ...prev, [net]: clampPct(v) }))}
                    onReset={() => setDraftDeductions(prev => ({ ...prev, [net]: savedDeductions[net] ?? 0 }))}
                    accentColor={v => v === 0 ? "#22c55e" : v <= 15 ? "#f59e0b" : "#ef4444"}
                    previewLine={
                      <>
                        $1.00 gross → network fee{" "}
                        <span className="text-red-400/70">${((draftDeductions[net] ?? 0) / 100).toFixed(2)}</span>
                        {" "}· you keep{" "}
                        <span className="text-white/70">${((100 - (draftDeductions[net] ?? 0)) / 100).toFixed(2)}</span>
                      </>
                    }
                  />
                ))}
              </div>

              <div className="flex items-center justify-end gap-3 pt-1">
                {deductionToast && (
                  <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-bold">
                    <CheckCircle2 size={14} /> Saved
                  </div>
                )}
                <button
                  onClick={() => setDraftDeductions(savedDeductions)}
                  disabled={!isDeductionsDirty || savingDeductions}
                  className="px-3 py-2 rounded-xl text-xs font-bold text-white/70 hover:text-white border border-white/10 hover:bg-white/5 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                >
                  Discard
                </button>
                <button
                  onClick={handleSaveDeductions}
                  disabled={!isDeductionsDirty || savingDeductions}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white transition-all"
                  style={{
                    background: isDeductionsDirty ? "linear-gradient(135deg, #ef4444, #f97316)" : "rgba(255,255,255,0.08)",
                    opacity: !isDeductionsDirty || savingDeductions ? 0.5 : 1,
                    cursor: !isDeductionsDirty || savingDeductions ? "not-allowed" : "pointer",
                    boxShadow: isDeductionsDirty ? "0 4px 24px rgba(239,68,68,0.35)" : "none",
                  }}
                >
                  <Save size={15} />
                  {savingDeductions ? "Saving…" : "Save deductions"}
                </button>
              </div>
            </>
          )}
        </section>

      </div>
    </AppLayout>
  );
}
