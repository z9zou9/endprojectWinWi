import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@workspace/replit-auth-web";
import { toast } from "@/hooks/use-toast";

const SSE_URL = "/api/notifications/stream";
const QUERY_KEY = ["/api/notifications"];
const BALANCE_QUERY_KEY = ["/api/users/me/balance"];
const WITHDRAWALS_QUERY_KEY = ["/api/withdrawals"];

export function useNotificationStream(): void {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const esRef = useRef<EventSource | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryDelayRef = useRef(1_000);

  useEffect(() => {
    if (!user) return;
    if (typeof EventSource === "undefined") return;

    let destroyed = false;

    function connect() {
      if (destroyed) return;

      const es = new EventSource(SSE_URL, { withCredentials: true });
      esRef.current = es;

      es.addEventListener("connected", () => {
        retryDelayRef.current = 1_000;
      });

      es.addEventListener("notification", (e: MessageEvent) => {
        queryClient.invalidateQueries({ queryKey: QUERY_KEY });

        try {
          const data = JSON.parse(e.data) as { offerName?: string; netUsd?: number };
          if (data.offerName && data.netUsd != null) {
            toast({
              title: "🎉 Offer credited!",
              description: `You earned $${data.netUsd.toFixed(2)} from ${data.offerName}`,
              duration: 6000,
            });
          }
        } catch {
        }
      });

      es.addEventListener("balance_updated", () => {
        queryClient.invalidateQueries({ queryKey: BALANCE_QUERY_KEY });
      });

      es.addEventListener("withdrawal_updated", (e: MessageEvent) => {
        queryClient.invalidateQueries({ queryKey: WITHDRAWALS_QUERY_KEY });

        try {
          const data = JSON.parse(e.data) as { status?: string; amount?: number };
          if (data.status === "approved") {
            toast({
              title: "Withdrawal Approved",
              description: `Your withdrawal of $${data.amount?.toFixed(2) ?? "–"} has been approved.`,
              duration: 6000,
            });
          } else if (data.status === "rejected") {
            toast({
              title: "Withdrawal Rejected",
              description: `Your withdrawal of $${data.amount?.toFixed(2) ?? "–"} was rejected. Your balance has been refunded.`,
              duration: 8000,
            });
          }
        } catch {
        }
      });

      es.onerror = () => {
        es.close();
        esRef.current = null;
        if (!destroyed) {
          const delay = Math.min(retryDelayRef.current, 30_000);
          retryDelayRef.current = Math.min(delay * 2, 30_000);
          retryTimerRef.current = setTimeout(connect, delay);
        }
      };
    }

    connect();

    return () => {
      destroyed = true;
      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (esRef.current) {
        esRef.current.close();
        esRef.current = null;
      }
    };
  }, [user, queryClient]);
}
