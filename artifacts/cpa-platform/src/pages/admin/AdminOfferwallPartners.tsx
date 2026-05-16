import { AppLayout } from "@/components/layout/AppLayout";
import { useState, useEffect } from "react";
import {
  Layers, Save, Eye, EyeOff, ChevronUp, ChevronDown,
  Info, AlertCircle, CheckCircle2, GripVertical,
} from "lucide-react";

const API_BASE = `${import.meta.env.BASE_URL}api`.replace(/\/+/g, "/").replace(/^\//, "/");

type Setting = { isVisible: boolean; sortOrder: number };
type SettingsMap = Record<string, Setting>;

const PARTNER_LABELS: Record<string, { name: string; color: string }> = {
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
  gemiad:      { name: "GemiAd",     color: "#7c3aed" },
};

// Sort partner ids by sortOrder (stable). Returns ids in display order.
function ordered(ids: string[], settings: SettingsMap): string[] {
  return [...ids].sort((a, b) => {
    const ao = settings[a]?.sortOrder ?? 999;
    const bo = settings[b]?.sortOrder ?? 999;
    if (ao !== bo) return ao - bo;
    return ids.indexOf(a) - ids.indexOf(b); // stable on ties
  });
}

// Reassign sortOrder to be 0..n-1 based on the given id order.
function renumber(idsInOrder: string[], settings: SettingsMap): SettingsMap {
  const next: SettingsMap = { ...settings };
  idsInOrder.forEach((id, idx) => {
    next[id] = { ...(next[id] ?? { isVisible: true, sortOrder: idx }), sortOrder: idx };
  });
  return next;
}

function settingsEqual(a: SettingsMap, b: SettingsMap, ids: string[]): boolean {
  for (const id of ids) {
    const x = a[id]; const y = b[id];
    if (!x || !y) return false;
    if (x.isVisible !== y.isVisible) return false;
    if (x.sortOrder !== y.sortOrder) return false;
  }
  return true;
}

export default function AdminOfferwallPartners() {
  const [saved, setSaved] = useState<SettingsMap>({});
  const [draft, setDraft] = useState<SettingsMap>({});
  const [partnerIds, setPartnerIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/admin/offerwall-partner-settings`, { credentials: "include" })
      .then(async r => {
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Failed to load");
        return r.json() as Promise<{ settings: SettingsMap; partnerIds: string[] }>;
      })
      .then(data => {
        setSaved(data.settings);
        setDraft(data.settings);
        setPartnerIds(data.partnerIds);
        setLoading(false);
      })
      .catch(err => {
        setError(err instanceof Error ? err.message : "Could not load");
        setLoading(false);
      });
  }, []);

  const isDirty = !settingsEqual(saved, draft, partnerIds);
  const orderedIds = ordered(partnerIds, draft);

  function toggleVisible(id: string) {
    setDraft(prev => ({
      ...prev,
      [id]: { ...(prev[id] ?? { isVisible: true, sortOrder: 0 }), isVisible: !(prev[id]?.isVisible ?? true) },
    }));
  }

  function move(id: string, direction: -1 | 1) {
    setDraft(prev => {
      const ids = ordered(partnerIds, prev);
      const idx = ids.indexOf(id);
      const swapWith = idx + direction;
      if (idx < 0 || swapWith < 0 || swapWith >= ids.length) return prev;
      const next = [...ids];
      [next[idx], next[swapWith]] = [next[swapWith]!, next[idx]!];
      return renumber(next, prev);
    });
  }

  function resetAll() {
    setDraft(saved);
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      // Build a "changes only" payload to keep the wire small and the audit
      // log meaningful — but the backend merges, so partial is fine.
      const changes: SettingsMap = {};
      for (const id of partnerIds) {
        const s = saved[id]; const d = draft[id];
        if (!d) continue;
        if (!s || s.isVisible !== d.isVisible || s.sortOrder !== d.sortOrder) {
          changes[id] = d;
        }
      }
      if (Object.keys(changes).length === 0) { setSaving(false); return; }
      const res = await fetch(`${API_BASE}/admin/offerwall-partner-settings`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings: changes }),
      });
      if (!res.ok) {
        const data = await res.json() as { error?: string };
        throw new Error(data.error ?? "Failed to save");
      }
      const data = await res.json() as { settings: SettingsMap };
      setSaved(data.settings);
      setDraft(data.settings);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppLayout requireAdmin>
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">

        <div className="flex items-center gap-3 mb-2">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
            style={{ background: "linear-gradient(135deg,#06b6d4,#a855f7)" }}
          >
            <Layers size={20} />
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-white truncate">Offerwall Partners</h1>
            <p className="text-sm text-white/50">
              Show, hide, and reorder the offerwalls on the public earn page
            </p>
          </div>
        </div>

        <div
          className="flex items-start gap-3 p-4 rounded-xl"
          style={{ background: "rgba(56,189,248,0.08)", border: "1px solid rgba(56,189,248,0.25)" }}
        >
          <Info size={16} className="text-cyan-400 mt-0.5 shrink-0" />
          <p className="text-xs text-white/70 leading-relaxed">
            Use the <span className="font-bold text-white">eye icon</span> to hide an offerwall from
            users and the <span className="font-bold text-white">arrows</span> to change its position.
            Hidden walls still process postbacks normally — they just don't appear on the earn page.
          </p>
        </div>

        {loading && (
          <div className="flex items-center justify-center py-12 text-white/40 text-sm">
            Loading partners…
          </div>
        )}

        {error && (
          <div
            className="flex items-start gap-3 p-3 rounded-lg"
            style={{ background: "rgba(239,68,68,0.10)", border: "1px solid rgba(239,68,68,0.30)" }}
          >
            <AlertCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
            <p className="text-xs text-red-300">{error}</p>
          </div>
        )}

        {!loading && partnerIds.length > 0 && (
          <div className="space-y-2">
            {orderedIds.map((id, idx) => {
              const meta = PARTNER_LABELS[id] ?? { name: id, color: "#94a3b8" };
              const d = draft[id] ?? { isVisible: true, sortOrder: idx };
              const s = saved[id];
              const rowDirty = !s || s.isVisible !== d.isVisible || s.sortOrder !== d.sortOrder;
              const isFirst = idx === 0;
              const isLast = idx === orderedIds.length - 1;
              return (
                <div
                  key={id}
                  className="flex items-center gap-3 p-3 rounded-xl transition-colors"
                  style={{
                    background: rowDirty ? "rgba(168,85,247,0.06)" : "rgba(255,255,255,0.03)",
                    border: `1px solid ${rowDirty ? "rgba(168,85,247,0.30)" : "rgba(255,255,255,0.06)"}`,
                    opacity: d.isVisible ? 1 : 0.55,
                  }}
                >
                  {/* Position indicator */}
                  <div className="flex flex-col items-center w-8 shrink-0 text-white/30">
                    <GripVertical size={14} />
                    <span className="text-[10px] font-mono font-bold mt-0.5">{idx + 1}</span>
                  </div>

                  {/* Color dot + name */}
                  <div className="flex items-center gap-2.5 flex-1 min-w-0">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ background: meta.color, boxShadow: `0 0 8px ${meta.color}80` }}
                    />
                    <span className="text-sm font-bold text-white truncate">{meta.name}</span>
                    {!d.isVisible && (
                      <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/5 text-white/50 font-bold shrink-0">
                        Hidden
                      </span>
                    )}
                  </div>

                  {/* Visibility toggle */}
                  <button
                    onClick={() => toggleVisible(id)}
                    className="shrink-0 w-9 h-9 rounded-md flex items-center justify-center transition-colors"
                    style={{
                      background: d.isVisible ? "rgba(34,197,94,0.12)" : "rgba(239,68,68,0.12)",
                      color: d.isVisible ? "#22c55e" : "#ef4444",
                      border: `1px solid ${d.isVisible ? "rgba(34,197,94,0.30)" : "rgba(239,68,68,0.30)"}`,
                    }}
                    title={d.isVisible ? "Hide from users" : "Show to users"}
                  >
                    {d.isVisible ? <Eye size={15} /> : <EyeOff size={15} />}
                  </button>

                  {/* Move up/down */}
                  <div className="flex flex-col gap-0.5 shrink-0">
                    <button
                      onClick={() => move(id, -1)}
                      disabled={isFirst}
                      className="w-7 h-4 rounded flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
                      title="Move up"
                    >
                      <ChevronUp size={14} />
                    </button>
                    <button
                      onClick={() => move(id, 1)}
                      disabled={isLast}
                      className="w-7 h-4 rounded flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
                      title="Move down"
                    >
                      <ChevronDown size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!loading && (
          <div className="sticky bottom-4 flex items-center justify-end gap-3 pt-2">
            {savedToast && (
              <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-bold">
                <CheckCircle2 size={14} /> Saved
              </div>
            )}
            <button
              onClick={resetAll}
              disabled={!isDirty || saving}
              className="px-3 py-2 rounded-xl text-xs font-bold text-white/70 hover:text-white border border-white/10 hover:bg-white/5 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              Discard
            </button>
            <button
              onClick={handleSave}
              disabled={!isDirty || saving}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white transition-all"
              style={{
                background: isDirty
                  ? "linear-gradient(135deg, #06b6d4, #a855f7)"
                  : "rgba(255,255,255,0.08)",
                opacity: !isDirty || saving ? 0.5 : 1,
                cursor: !isDirty || saving ? "not-allowed" : "pointer",
                boxShadow: isDirty ? "0 4px 24px rgba(168,85,247,0.35)" : "none",
              }}
            >
              <Save size={15} />
              {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        )}

      </div>
    </AppLayout>
  );
}
