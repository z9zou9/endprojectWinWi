import { AppLayout } from "@/components/layout/AppLayout";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, Bar, Legend, Cell,
} from "recharts";
import { MousePointerClick, CheckCircle2, Clock, TrendingUp, Network } from "lucide-react";
import { useState } from "react";
import { useAdminGetTraffic } from "@workspace/api-client-react";

const PERIODS = [
  { label: "7 Days", value: "7d", days: 7 },
  { label: "30 Days", value: "30d", days: 30 },
  { label: "90 Days", value: "90d", days: 90 },
];

const NETWORK_COLORS = [
  "#6366f1", "#10b981", "#f59e0b", "#3b82f6", "#ec4899",
  "#8b5cf6", "#14b8a6", "#f97316", "#06b6d4", "#a855f7",
];

export default function AdminTraffic() {
  const [period, setPeriod] = useState("30d");
  const currentPeriod = PERIODS.find((p) => p.value === period)!;

  const { data, isLoading } = useAdminGetTraffic({ days: currentPeriod.days });

  const dailyStats = data?.daily ?? [];
  const networkStats = (data as any)?.networkStats ?? [];

  const stats = [
    { label: "Wall Opens", value: data?.totalClicks ?? 0, icon: MousePointerClick, color: "text-blue-400", desc: "Users opened an offerwall" },
    { label: "Completed", value: data?.totalCompleted ?? 0, icon: CheckCircle2, color: "text-primary", desc: "Conversions confirmed" },
    { label: "Pending", value: data?.totalPending ?? 0, icon: Clock, color: "text-orange-400", desc: "Awaiting confirmation" },
    { label: "Conv. Rate", value: `${data?.conversionRate ?? 0}%`, icon: TrendingUp, color: "text-primary", desc: "Opens → Completions" },
    { label: "Networks", value: networkStats.length, icon: Network, color: "text-purple-400", desc: "Active this period" },
  ];

  return (
    <AppLayout requireAdmin>
      <div className="space-y-8 pb-10">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-4xl font-display font-bold mb-2">Traffic Analytics</h1>
            <p className="text-muted-foreground">Offerwall opens and conversion funnel data.</p>
          </div>
          <div className="flex gap-2">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                onClick={() => setPeriod(p.value)}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
                  period === p.value
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-muted/80"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {stats.map((stat) => (
            <div key={stat.label} className="bg-card border border-border rounded-2xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <stat.icon className={`w-4 h-4 ${stat.color}`} />
                <span className="text-xs text-muted-foreground">{stat.label}</span>
              </div>
              <div className="text-2xl font-bold font-display">{isLoading ? "—" : stat.value}</div>
              <div className="text-xs text-muted-foreground mt-1">{stat.desc}</div>
            </div>
          ))}
        </div>

        <div className="bg-card border border-border rounded-2xl p-6">
          <h2 className="text-lg font-semibold mb-6">Daily Conversion Funnel</h2>
          {isLoading ? (
            <div className="h-64 flex items-center justify-center text-muted-foreground">Loading chart...</div>
          ) : dailyStats.every((d) => (d as any).clicks === 0 && (d as any).completed === 0) ? (
            <div className="h-64 flex flex-col items-center justify-center text-muted-foreground gap-2">
              <MousePointerClick className="w-10 h-10 opacity-30" />
              <p className="text-sm">No offerwall opens recorded in this period.</p>
              <p className="text-xs opacity-60">Opens are tracked when users click on any offerwall tile.</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={dailyStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d: string) => d.slice(5)}
                  tick={{ fill: "#9ca3af", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis tick={{ fill: "#9ca3af", fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ background: "#1a2332", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "12px" }}
                  labelStyle={{ color: "#e2e8f0" }}
                />
                <Legend />
                <Area type="monotone" dataKey="clicks" stroke="#3b82f6" fill="#3b82f620" strokeWidth={2} name="Wall Opens" />
                <Area type="monotone" dataKey="completed" stroke="#10b981" fill="#10b98120" strokeWidth={2} name="Completed" />
                <Area type="monotone" dataKey="pending" stroke="#f59e0b" fill="#f59e0b20" strokeWidth={2} name="Pending" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-card border border-border rounded-2xl p-6">
            <h2 className="text-lg font-semibold mb-6">Daily Pending vs Completed</h2>
            {isLoading ? (
              <div className="h-48 flex items-center justify-center text-muted-foreground">Loading chart...</div>
            ) : dailyStats.every((d) => (d as any).completed === 0 && (d as any).pending === 0) ? (
              <div className="h-48 flex flex-col items-center justify-center text-muted-foreground gap-2">
                <CheckCircle2 className="w-8 h-8 opacity-30" />
                <p className="text-sm">No conversions in this period.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={dailyStats}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(d: string) => d.slice(5)}
                    tick={{ fill: "#9ca3af", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis tick={{ fill: "#9ca3af", fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ background: "#1a2332", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "12px" }}
                  />
                  <Legend />
                  <Bar dataKey="completed" fill="#10b981" radius={[4, 4, 0, 0]} name="Completed" />
                  <Bar dataKey="pending" fill="#f59e0b" radius={[4, 4, 0, 0]} name="Pending" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="bg-card border border-border rounded-2xl p-6">
            <h2 className="text-lg font-semibold mb-6">Conversions by Network</h2>
            {isLoading ? (
              <div className="h-48 flex items-center justify-center text-muted-foreground">Loading...</div>
            ) : networkStats.length === 0 ? (
              <div className="h-48 flex flex-col items-center justify-center text-muted-foreground gap-2">
                <Network className="w-8 h-8 opacity-30" />
                <p className="text-sm">No network data in this period.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={networkStats} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" horizontal={false} />
                  <XAxis type="number" tick={{ fill: "#9ca3af", fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="network"
                    tick={{ fill: "#9ca3af", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    width={80}
                    tickFormatter={(n: string) => n.charAt(0).toUpperCase() + n.slice(1)}
                  />
                  <Tooltip
                    contentStyle={{ background: "#1a2332", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "12px" }}
                  />
                  <Bar dataKey="completed" name="Completed" radius={[0, 4, 4, 0]}>
                    {networkStats.map((_: unknown, i: number) => (
                      <Cell key={i} fill={NETWORK_COLORS[i % NETWORK_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {networkStats.length > 0 && (
          <div className="bg-card border border-border rounded-2xl p-6">
            <h2 className="text-lg font-semibold mb-4">Network Performance</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-muted-foreground border-b border-border">
                    <th className="text-left pb-3 font-medium">Network</th>
                    <th className="text-right pb-3 font-medium">Total</th>
                    <th className="text-right pb-3 font-medium">Completed</th>
                    <th className="text-right pb-3 font-medium">Pending</th>
                    <th className="text-right pb-3 font-medium">Success Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {networkStats.map((n: any, i: number) => {
                    const rate = n.total > 0 ? ((n.completed / n.total) * 100).toFixed(1) : "0.0";
                    return (
                      <tr key={n.network} className="border-b border-border/50 hover:bg-muted/20 transition-colors">
                        <td className="py-3 flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                            style={{ background: NETWORK_COLORS[i % NETWORK_COLORS.length] }}
                          />
                          <span className="font-medium capitalize">{n.network}</span>
                        </td>
                        <td className="py-3 text-right">{n.total}</td>
                        <td className="py-3 text-right text-green-400">{n.completed}</td>
                        <td className="py-3 text-right text-yellow-400">{n.pending}</td>
                        <td className="py-3 text-right">
                          <span className={`px-2 py-0.5 rounded-full text-xs ${
                            parseFloat(rate) >= 80 ? "bg-green-400/10 text-green-400" :
                            parseFloat(rate) >= 50 ? "bg-yellow-400/10 text-yellow-400" :
                            "bg-red-400/10 text-red-400"
                          }`}>
                            {rate}%
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
