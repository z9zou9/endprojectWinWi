import { AppLayout } from "@/components/layout/AppLayout";
import { useState, useEffect } from "react";
import { Tag, Save, RotateCcw, Info } from "lucide-react";

const API_BASE = `${import.meta.env.BASE_URL}api`.replace(/\/+/g, "/").replace(/^\//, "/");

const PRESETS = [0, 5, 10, 15, 20, 25, 30];

export default function AdminPointDiscount() {
  const [savedPct, setSavedPct] = useState(0);
  const [draftPct, setDraftPct] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/admin/point-discount`, { credentials: "include" })
      .then(r => r.json())
      .then((data: { discountPct: number }) => {
        setSavedPct(data.discountPct ?? 0);
        setDraftPct(data.discountPct ?? 0);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const isDirty = draftPct !== savedPct;

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/admin/point-discount`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ discountPct: draftPct }),
      });
      if (!res.ok) {
        const data = await res.json() as { error?: string };
        throw new Error(data.error ?? "Failed to save");
      }
      const data = await res.json() as { discountPct: number };
      setSavedPct(data.discountPct);
      setDraftPct(data.discountPct);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const exampleGross = 10;
  const exampleNet = parseFloat((exampleGross * (1 - draftPct / 100)).toFixed(2));
  const exampleFee = parseFloat((exampleGross - exampleNet).toFixed(2));

  const trackColor = draftPct === 0
    ? "rgba(255,255,255,0.12)"
    : `linear-gradient(to right, #f97316 ${draftPct * 2}%, rgba(255,255,255,0.12) ${draftPct * 2}%)`;

  return (
    <AppLayout requireAdmin>
      <div className="max-w-xl mx-auto px-4 py-8 space-y-6">

        {/* Header */}
        <div className="flex items-center gap-3 mb-2">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
            style={{ background: "linear-gradient(135deg,#f97316,#ef4444)" }}
          >
            <Tag size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Point Discount</h1>
            <p className="text-sm text-white/50">
              Set the platform withdrawal fee deducted from each payout
            </p>
          </div>
        </div>

        {loading ? (
          <div className="h-56 rounded-2xl bg-white/5 animate-pulse" />
        ) : (
          <>
            {/* Main card */}
            <div
              className="rounded-2xl border border-white/10 bg-white/5 p-6 space-y-5"
              style={{ boxShadow: draftPct > 0 ? "0 0 24px rgba(249,115,22,0.25)" : undefined }}
            >
              {/* Current value display */}
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-white/60 text-sm">Withdrawal Fee</p>
                  <p className="text-4xl font-black text-white mt-0.5">
                    {draftPct}%
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-white/40">Status</p>
                  <span
                    className="inline-block mt-1 px-3 py-1 rounded-full text-xs font-bold"
                    style={
                      draftPct === 0
                        ? { background: "rgba(34,197,94,0.15)", color: "#22c55e" }
                        : { background: "rgba(249,115,22,0.15)", color: "#f97316" }
                    }
                  >
                    {draftPct === 0 ? "No Fee" : "Fee Active"}
                  </span>
                </div>
              </div>

              {/* Slider */}
              <div className="space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={50}
                  step={1}
                  value={draftPct}
                  onChange={e => setDraftPct(Number(e.target.value))}
                  className="w-full h-2 rounded-full appearance-none cursor-pointer"
                  style={{
                    background: draftPct === 0
                      ? "rgba(255,255,255,0.12)"
                      : `linear-gradient(to right, #f97316 ${draftPct * 2}%, rgba(255,255,255,0.12) ${draftPct * 2}%)`,
                    accentColor: "#f97316",
                  }}
                />
                <div className="flex justify-between text-xs text-white/35">
                  <span>0% (no fee)</span>
                  <span>50% (max)</span>
                </div>
              </div>

              {/* Presets */}
              <div className="flex gap-2 flex-wrap">
                {PRESETS.map(p => (
                  <button
                    key={p}
                    onClick={() => setDraftPct(p)}
                    className="px-3 py-1 rounded-lg text-xs font-medium transition-all"
                    style={
                      draftPct === p
                        ? { background: "#f97316", color: "white" }
                        : { background: "rgba(255,255,255,0.06)", color: "rgba(255,255,255,0.5)" }
                    }
                  >
                    {p === 0 ? "No fee" : `${p}%`}
                  </button>
                ))}
              </div>

              {/* Impact breakdown */}
              <div className="grid grid-cols-3 gap-3 pt-1">
                <div className="rounded-xl bg-white/5 p-3 text-center">
                  <p className="text-xs text-white/40 mb-1">User requests</p>
                  <p className="text-lg font-bold text-white">${exampleGross.toFixed(2)}</p>
                  <p className="text-xs text-white/30">gross amount</p>
                </div>
                <div className="rounded-xl bg-white/5 p-3 text-center">
                  <p className="text-xs text-white/40 mb-1">Platform fee</p>
                  <p className="text-lg font-bold" style={{ color: draftPct > 0 ? "#f97316" : "#22c55e" }}>
                    ${exampleFee.toFixed(2)}
                  </p>
                  <p className="text-xs text-white/30">{draftPct}% of request</p>
                </div>
                <div className="rounded-xl bg-white/5 p-3 text-center">
                  <p className="text-xs text-white/40 mb-1">User receives</p>
                  <p className="text-lg font-bold text-white">${exampleNet.toFixed(2)}</p>
                  <p className="text-xs text-white/30">net payout</p>
                </div>
              </div>
            </div>

            {/* Info box */}
            <div className="flex gap-3 p-4 rounded-xl bg-blue-500/10 border border-blue-500/20">
              <Info size={16} className="text-blue-400 shrink-0 mt-0.5" />
              <p className="text-xs text-blue-300 leading-relaxed">
                The fee is deducted from every user withdrawal. The user's full requested amount is
                removed from their point balance; only the net amount (after fee) is sent for admin
                review and paid out. Users see the fee clearly before confirming their cashout.
              </p>
            </div>

            {/* Error */}
            {error && (
              <p className="text-sm text-red-400 text-center">{error}</p>
            )}

            {/* Buttons */}
            <div className="flex gap-3">
              <button
                onClick={() => setDraftPct(savedPct)}
                disabled={!isDirty || saving}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 text-white/60 text-sm font-medium hover:bg-white/10 hover:text-white transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <RotateCcw size={14} />
                Reset
              </button>
              <button
                onClick={handleSave}
                disabled={!isDirty || saving}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  background: isDirty ? "linear-gradient(135deg,#f97316,#ef4444)" : "rgba(255,255,255,0.08)",
                  color: isDirty ? "white" : "rgba(255,255,255,0.35)",
                }}
              >
                <Save size={14} />
                {saving ? "Saving…" : saved ? "Saved!" : "Save Changes"}
              </button>
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}
