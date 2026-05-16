import { useEffect, useState, useCallback, useRef } from "react";
import type { UserLevelInfo } from "@/lib/levels";

const API_BASE = `${import.meta.env.BASE_URL}api`.replace(/\/+/g, "/").replace(/^\//, "/");

export type UserLevelResponse = UserLevelInfo & {
  maxLevel: number;
  locks: { adtowall: { requiredLevel: number } };
  levels: { level: number; name: string; xpRequired: number; color: string }[];
};

/**
 * Fetches the caller's level info from the API. Polls every 30s while mounted
 * so the badge updates after new conversions credit. Returns null until the
 * first request resolves; callers should handle that gracefully.
 *
 * Also exposes `levelUp` — true for one render whenever the level number
 * increases — so the dashboard can fire a one-shot celebration animation.
 */
export function useUserLevel(): {
  data: UserLevelResponse | null;
  loading: boolean;
  levelUp: boolean;
  isLegend: boolean;
  dismissLegend: () => void;
  refetch: () => void;
} {
  const [data, setData] = useState<UserLevelResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [levelUp, setLevelUp] = useState(false);
  const [isLegend, setIsLegend] = useState(false);
  const lastLevelRef = useRef<number | null>(null);

  const fetchOnce = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/users/me/level`, { credentials: "include" });
      if (!res.ok) {
        setLoading(false);
        return;
      }
      const next = (await res.json()) as UserLevelResponse;
      setData(prev => {
        // Detect level-up between renders so we can pulse the badge.
        if (lastLevelRef.current !== null && next.level > lastLevelRef.current) {
          setLevelUp(true);
          setTimeout(() => setLevelUp(false), 4000);
          if (next.level === 10) {
            setIsLegend(true);
            setTimeout(() => setIsLegend(false), 12000);
          }
        }
        lastLevelRef.current = next.level;
        return next;
      });
      setLoading(false);
    } catch {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOnce();
    const id = setInterval(fetchOnce, 30_000);
    return () => clearInterval(id);
  }, [fetchOnce]);

  return { data, loading, levelUp, isLegend, dismissLegend: () => setIsLegend(false), refetch: fetchOnce };
}
