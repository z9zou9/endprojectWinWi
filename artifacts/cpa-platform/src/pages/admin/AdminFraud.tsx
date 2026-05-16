import { AppLayout } from "@/components/layout/AppLayout";
import { useAdminListFraudEvents } from "@workspace/api-client-react";
import { format } from "date-fns";
import { useState, useEffect } from "react";
import {
  ShieldAlert, AlertOctagon, AlertTriangle, Info,
  Wifi, Wallet, Users, ChevronRight, ExternalLink,
} from "lucide-react";

const API_BASE = `${import.meta.env.BASE_URL}api`.replace(/\/+/g, "/").replace(/^\//, "/");

type SharedUser = {
  userId: string;
  email: string;
  firstName: string;
  status?: string;
  riskScore?: number;
  fraudFlag?: boolean;
};

type SharedIpGroup = {
  ip: string;
  users: SharedUser[];
  user_count: number;
};

type SharedWalletGroup = {
  address: string;
  method: string;
  users: SharedUser[];
  user_count: number;
};

type SharedSignals = {
  sharedIp: SharedIpGroup[];
  sharedWallet: SharedWalletGroup[];
};

function StatusBadge({ status }: { status?: string }) {
  const color =
    status === "banned"    ? "bg-red-500/20 text-red-400" :
    status === "suspended" ? "bg-orange-500/20 text-orange-400" :
    status === "warned"    ? "bg-yellow-500/20 text-yellow-400" :
    "bg-white/8 text-gray-400";
  return (
    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${color}`}>
      {status ?? "active"}
    </span>
  );
}

function UserPill({ user }: { user: SharedUser }) {
  return (
    <a
      href={`/admin/users?q=${encodeURIComponent(user.email)}`}
      className="flex items-center gap-2 px-3 py-2 rounded-xl transition-colors group"
      style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.08)" }}
    >
      <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
        style={{ background: "rgba(239,68,68,0.18)", color: "#fca5a5", border: "1px solid rgba(239,68,68,0.30)" }}>
        {(user.firstName?.[0] ?? user.email[0]).toUpperCase()}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-white truncate">{user.firstName || "—"}</p>
        <p className="text-[10px] text-gray-500 truncate">{user.email}</p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {user.fraudFlag && (
          <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-red-500/20 text-red-400">FLAGGED</span>
        )}
        {user.riskScore != null && user.riskScore > 50 && (
          <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-orange-500/20 text-orange-400">
            RISK {user.riskScore}
          </span>
        )}
        <StatusBadge status={user.status} />
        <ExternalLink size={10} className="text-gray-600 group-hover:text-gray-400 transition-colors" />
      </div>
    </a>
  );
}

export default function AdminFraud() {
  const [tab, setTab] = useState<"events" | "signals">("signals");
  const { data, isLoading } = useAdminListFraudEvents({ limit: 50 });
  const [signals, setSignals] = useState<SharedSignals | null>(null);
  const [signalsLoading, setSignalsLoading] = useState(false);

  useEffect(() => {
    setSignalsLoading(true);
    fetch(`${API_BASE}/admin/fraud/shared-signals`, { credentials: "include" })
      .then(r => r.json() as Promise<SharedSignals>)
      .then(setSignals)
      .catch(() => {})
      .finally(() => setSignalsLoading(false));
  }, []);

  const totalSignals = (signals?.sharedIp.length ?? 0) + (signals?.sharedWallet.length ?? 0);

  const getSeverityIcon = (severity: string) => {
    switch (severity) {
      case "high":   return <AlertOctagon className="w-5 h-5 text-destructive" />;
      case "medium": return <AlertTriangle className="w-5 h-5 text-yellow-500" />;
      default:       return <Info className="w-5 h-5 text-blue-400" />;
    }
  };

  const getSeverityBadge = (severity: string) => {
    switch (severity) {
      case "high":   return "bg-destructive/10 text-destructive";
      case "medium": return "bg-yellow-500/10 text-yellow-500";
      default:       return "bg-blue-500/10 text-blue-400";
    }
  };

  return (
    <AppLayout requireAdmin>
      <div className="space-y-6 pb-10">
        {/* Header */}
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-destructive/10 flex items-center justify-center">
            <ShieldAlert className="w-6 h-6 text-destructive" />
          </div>
          <div>
            <h1 className="text-4xl font-display font-bold mb-1">Fraud Monitoring</h1>
            <p className="text-muted-foreground">Detected fraud signals and suspicious activity.</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-2">
          {[
            { key: "signals" as const, label: "Multi-Account Signals", count: totalSignals },
            { key: "events"  as const, label: "Fraud Events",          count: data?.total ?? 0 },
          ].map(t => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
                tab === t.key
                  ? "bg-red-500/20 text-red-300 border border-red-500/40"
                  : "bg-white/5 text-gray-400 hover:text-white border border-white/8"
              }`}
            >
              {t.label}
              {t.count > 0 && (
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                  tab === t.key ? "bg-red-500/30 text-red-300" : "bg-white/10 text-gray-400"
                }`}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ── Multi-Account Signals tab ── */}
        {tab === "signals" && (
          <div className="space-y-6">
            {signalsLoading ? (
              <div className="py-16 text-center text-gray-500 text-sm">Scanning for shared signals…</div>
            ) : totalSignals === 0 ? (
              <div className="p-12 text-center rounded-3xl border border-border bg-card">
                <ShieldAlert className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
                <p className="text-muted-foreground">No shared IPs or wallets detected.</p>
              </div>
            ) : (
              <>
                {/* Shared IP */}
                {(signals?.sharedIp.length ?? 0) > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <Wifi size={15} className="text-red-400" />
                      <h2 className="text-sm font-bold text-white uppercase tracking-wide">
                        Shared IP Address
                      </h2>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-400">
                        {signals!.sharedIp.length} group{signals!.sharedIp.length !== 1 ? "s" : ""}
                      </span>
                    </div>
                    <div className="space-y-3">
                      {signals!.sharedIp.map(group => (
                        <div
                          key={group.ip}
                          className="rounded-2xl overflow-hidden"
                          style={{ border: "1px solid rgba(239,68,68,0.30)", background: "rgba(239,68,68,0.05)" }}
                        >
                          <div
                            className="flex items-center gap-3 px-4 py-3"
                            style={{ borderBottom: "1px solid rgba(239,68,68,0.15)" }}
                          >
                            <div
                              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                              style={{ background: "rgba(239,68,68,0.18)", border: "1px solid rgba(239,68,68,0.35)" }}
                            >
                              <Wifi size={14} className="text-red-400" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-bold text-white font-mono">{group.ip}</p>
                              <p className="text-xs text-red-400/70">
                                {group.user_count} accounts share this IP
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Users size={12} className="text-red-400/60" />
                              <span className="text-xs font-bold text-red-400">{group.user_count}</span>
                            </div>
                          </div>
                          <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {group.users.map(u => (
                              <UserPill key={u.userId} user={u} />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Shared Wallet */}
                {(signals?.sharedWallet.length ?? 0) > 0 && (
                  <div>
                    <div className="flex items-center gap-2 mb-3">
                      <Wallet size={15} className="text-emerald-400" />
                      <h2 className="text-sm font-bold text-white uppercase tracking-wide">
                        Shared Wallet / Payout Address
                      </h2>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400">
                        {signals!.sharedWallet.length} group{signals!.sharedWallet.length !== 1 ? "s" : ""}
                      </span>
                    </div>
                    <div className="space-y-3">
                      {signals!.sharedWallet.map(group => (
                        <div
                          key={`${group.method}:${group.address}`}
                          className="rounded-2xl overflow-hidden"
                          style={{ border: "1px solid rgba(34,197,94,0.30)", background: "rgba(34,197,94,0.05)" }}
                        >
                          <div
                            className="flex items-center gap-3 px-4 py-3"
                            style={{ borderBottom: "1px solid rgba(34,197,94,0.15)" }}
                          >
                            <div
                              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                              style={{ background: "rgba(34,197,94,0.18)", border: "1px solid rgba(34,197,94,0.35)" }}
                            >
                              <Wallet size={14} className="text-emerald-400" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-bold text-white font-mono truncate">{group.address}</p>
                              <p className="text-xs text-emerald-400/70">
                                {group.user_count} accounts · {group.method}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Users size={12} className="text-emerald-400/60" />
                              <span className="text-xs font-bold text-emerald-400">{group.user_count}</span>
                            </div>
                          </div>
                          <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {group.users.map(u => (
                              <UserPill key={u.userId} user={u} />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ── Fraud Events tab ── */}
        {tab === "events" && (
          isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => <div key={i} className="h-24 bg-card rounded-2xl animate-pulse border border-border" />)}
            </div>
          ) : data?.items.length === 0 ? (
            <div className="p-12 text-center bg-card rounded-3xl border border-border">
              <ShieldAlert className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-50" />
              <p className="text-muted-foreground">No fraud events detected.</p>
            </div>
          ) : (
            <div className="bg-card rounded-3xl border border-border overflow-hidden shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-secondary/50 border-b border-border">
                      <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">Event</th>
                      <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">User</th>
                      <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">Severity</th>
                      <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">Details</th>
                      <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                      <th className="px-6 py-4 text-sm font-semibold text-muted-foreground uppercase tracking-wider">Detected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data?.items.map(event => (
                      <tr key={event.id} className="hover:bg-secondary/30 transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            {getSeverityIcon(event.severity)}
                            <span className="font-medium text-sm capitalize">{event.type.replace(/_/g, ' ')}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-sm font-medium text-foreground">{event.userEmail ?? "Unknown"}</p>
                          <p className="text-xs text-muted-foreground font-mono">{event.userId.slice(0, 12)}...</p>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 rounded text-xs font-bold uppercase ${getSeverityBadge(event.severity)}`}>
                            {event.severity}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm text-muted-foreground max-w-[280px]">
                          <p className="line-clamp-2">{event.details}</p>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 rounded text-xs font-bold uppercase ${event.resolved ? 'bg-primary/10 text-primary' : 'bg-destructive/10 text-destructive'}`}>
                            {event.resolved ? 'Resolved' : 'Open'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm text-muted-foreground">
                          {format(new Date(event.createdAt), "MMM d, yyyy HH:mm")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data && (
                <div className="px-6 py-4 border-t border-border text-sm text-muted-foreground">
                  {data.total} total events
                </div>
              )}
            </div>
          )
        )}
      </div>
    </AppLayout>
  );
}
