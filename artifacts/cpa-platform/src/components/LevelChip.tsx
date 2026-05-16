import { useState } from "react";
import { Trophy } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useUserLevel } from "@/hooks/useUserLevel";
import { LevelBadge } from "@/components/LevelBadge";

/**
 * Header-mounted level chip. Shows the caller's current rank as a small,
 * colour-coded pill (Trophy + "Lv N · Name"). Clicking it opens a dialog
 * containing the full Trophy Cabinet (the same `LevelBadge` widget that
 * used to live on the Dashboard).
 *
 * Polls the user level via `useUserLevel` so the chip's rank, colour, and
 * level-up animation stay in sync with the cabinet inside the dialog.
 */
export function LevelChip() {
  const { data, loading, levelUp } = useUserLevel();
  const [open, setOpen] = useState(false);

  // Skeleton placeholder while the first level fetch is in flight — keeps
  // the header layout stable instead of popping in late.
  if (loading || !data) {
    return (
      <div
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border animate-pulse"
        style={{
          background: "rgba(255,255,255,0.06)",
          borderColor: "rgba(255,255,255,0.10)",
          minWidth: 70,
          height: 30,
        }}
      />
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Level ${data.level} ${data.name} — open Trophy Cabinet`}
        title={`Level ${data.level} · ${data.name}`}
        className="group relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-transform hover:-translate-y-0.5 active:translate-y-0 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-background"
        style={{
          background: `linear-gradient(135deg, ${data.color}33, ${data.color}11)`,
          border: `1px solid ${data.color}66`,
          color: data.color,
          boxShadow: `0 0 10px ${data.glow}`,
        }}
      >
        <Trophy size={12} className="shrink-0" />
        <span className="leading-none">
          Lv {data.level}
          <span className="hidden sm:inline"> · {data.name}</span>
        </span>
        {levelUp && (
          <span
            className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full animate-pulse"
            style={{ background: data.color, boxShadow: `0 0 8px ${data.glow}` }}
            aria-hidden
          />
        )}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="max-w-md sm:max-w-lg p-0 border-0 bg-transparent shadow-none"
          aria-describedby={undefined}
        >
          {/* Visually hidden title satisfies Radix a11y requirement
              without duplicating the "Trophy Cabinet" header that the
              LevelBadge already renders. */}
          <DialogTitle className="sr-only">Trophy Cabinet</DialogTitle>
          <LevelBadge data={data} loading={loading} levelUp={levelUp} />
        </DialogContent>
      </Dialog>
    </>
  );
}
