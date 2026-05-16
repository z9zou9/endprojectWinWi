import { AppLayout } from "@/components/layout/AppLayout";
import {
  useAdminListLiveCompletions,
  useAdminWalletLookup,
  type AdminListLiveCompletionsRange,
} from "@workspace/api-client-react";
import { format } from "date-fns";
import {
  Flame, RefreshCw, Search, CheckCircle2, DollarSign, FileText, Users as UsersIcon, Wallet,
} from "lucide-react";
import { useState } from "react";

type Tab = "live" | "wallet";

const RANGES: { value: AdminListLiveCompletionsRange; label: string }[] = [
  { value: "all",   label: "All Time" },
  { value: "today", label: "Today" },
  { value: "week",  label: "This Week" },
  { value: "month", label: "This Month" },
];

const NETWORK_COLORS: Record<string, string> = {
  clickwall:    "bg-orange-500/15 text-orange-400 border-orange-500/30",
  playtime:     "bg-amber-500/15 text-amber-400 border-amber-500/30",
  taskwall:     "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  upwall:       "bg-cyan-500/15 text-cyan-400 border-cyan-500/30",
  adtowall:     "bg-violet-500/15 text-violet-400 border-violet-500/30",
  ovnix:        "bg-blue-500/15 text-blue-400 border-blue-500/30",
  zadfly:       "bg-rose-500/15 text-rose-400 border-rose-500/30",
  offery:       "bg-pink-500/15 text-pink-400 border-pink-500/30",
  pixylabs:     "bg-indigo-500/15 text-indigo-400 border-indigo-500/30",
  adswedmedia:  "bg-teal-500/15 text-teal-400 border-teal-500/30",
  gemiad:       "bg-violet-500/15 text-violet-400 border-violet-500/30",
};

function networkBadge(network: string) {
  const cls = NETWORK_COLORS[network] ?? "bg-secondary text-muted-foreground border-border";
  return (
    <span className={`px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wider border ${cls}`}>
      {network}
    </span>
  );
}

export default function AdminLiveOffers() {
  const [tab, setTab]     = useState<Tab>("live");
  const [range, setRange] = useState<AdminListLiveCompletionsRange>("all");
  const [page, setPage]   = useState(1);

  const { data, isLoading, refetch, isFetching } = useAdminListLiveCompletions(
    { range, page, limit: 20 },
    { query: { refetchInterval: tab === "live" ? 5000 : false } },
  );

  return (
    <AppLayout requireAdmin>
      <div className="space-y-6 pb-10">
        {/* Header */}
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-orange-500/20 to-amber-500/10 border border-orange-500/30 flex items-center justify-center shadow-lg shadow-orange-500/10">
              <Flame className="w-7 h-7 text-orange-400" />
            </div>
            <div>
              <h1 className="text-4xl font-display font-bold mb-1">Live Offers</h1>
              <p className="text-muted-foreground text-sm">
                Every completed offer · wallet address search · real-time tracking
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={range}
              onChange={(e) => { setRange(e.target.value as AdminListLiveCompletionsRange); setPage(1); }}
              className="bg-background border border-border rounded-xl py-2.5 px-4 text-sm focus:outline-none focus:border-primary"
            >
              {RANGES.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
            <button
              onClick={() => refetch()}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-white text-sm font-semibold hover:shadow-lg hover:shadow-orange-500/25 transition-all"
            >
              <RefreshCw className={`w-4 h-4 ${isFetching ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="border-b border-border flex items-center gap-6">
          <TabButton active={tab === "live"}   onClick={() => setTab("live")}   icon={<Flame className="w-4 h-4" />}   color="text-emerald-400">
            Live Completions
          </TabButton>
          <TabButton active={tab === "wallet"} onClick={() => setTab("wallet")} icon={<Search className="w-4 h-4" />} color="text-foreground">
            Wallet Address Search
          </TabButton>
        </div>

        {tab === "live" ? (
          <LiveCompletions
            data={data}
            isLoading={isLoading}
            page={page}
            setPage={setPage}
          />
        ) : (
          <WalletSearch />
        )}
      </div>
    </AppLayout>
  );
}

function TabButton({
  active, onClick, icon, color, children,
}: { active: boolean; onClick: () => void; icon: React.ReactNode; color: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`relative flex items-center gap-2 py-3 text-sm font-semibold transition-colors ${
        active ? color : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {icon}
      {children}
      {active && (
        <span className="absolute bottom-[-1px] left-0 right-0 h-0.5 bg-current rounded-full" />
      )}
    </button>
  );
}

function StatCard({
  icon, label, value, color,
}: { icon: React.ReactNode; label: string; value: string | number; color: string }) {
  return (
    <div className="bg-card rounded-2xl border border-border p-5">
      <div className="flex items-center gap-3 mb-3">
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${color}`}>
          {icon}
        </div>
        <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
          {label}
        </span>
      </div>
      <p className="text-3xl font-display font-bold">{value}</p>
    </div>
  );
}

function LiveCompletions({
  data, isLoading, page, setPage,
}: {
  data: ReturnType<typeof useAdminListLiveCompletions>["data"];
  isLoading: boolean;
  page: number;
  setPage: (p: number) => void;
}) {
  const items = data?.items ?? [];
  const totalPages = data?.totalPages ?? 1;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          icon={<CheckCircle2 className="w-5 h-5 text-emerald-400" />}
          label="Total Completions"
          value={data?.total ?? 0}
          color="bg-emerald-500/15"
        />
        <StatCard
          icon={<DollarSign className="w-5 h-5 text-emerald-400" />}
          label="Revenue (Range)"
          value={`$${(data?.totalRevenue ?? 0).toFixed(2)}`}
          color="bg-emerald-500/15"
        />
        <StatCard
          icon={<FileText className="w-5 h-5 text-orange-400" />}
          label="Page"
          value={`${data?.page ?? 1} / ${totalPages}`}
          color="bg-orange-500/15"
        />
      </div>

      <div className="bg-card rounded-2xl border border-border overflow-hidden">
        <div className="px-5 py-3 border-b border-border flex items-center justify-between bg-secondary/30">
          <div className="flex items-center gap-2 text-sm">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            </span>
            <span className="text-muted-foreground">
              Showing {items.length} of {data?.total ?? 0} completions · auto-refreshes every 5s
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-secondary/40 border-b border-border">
                <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">ID</th>
                <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Offer</th>
                <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">User</th>
                <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Network</th>
                <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">Amount</th>
                <th className="px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Date &amp; Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">Loading...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={6} className="p-12 text-center text-muted-foreground">No completed offers found for this period.</td></tr>
              ) : items.map((c) => (
                <tr key={c.id} className="hover:bg-secondary/20 transition-colors">
                  <td className="px-5 py-3 text-sm font-mono text-muted-foreground">#{c.id}</td>
                  <td className="px-5 py-3 text-sm font-medium">{c.offerTitle}</td>
                  <td className="px-5 py-3 text-xs">
                    <div className="font-medium text-foreground">{c.userEmail ?? "—"}</div>
                    <div className="font-mono text-muted-foreground">{c.userId.slice(0, 13)}…</div>
                  </td>
                  <td className="px-5 py-3">{networkBadge(c.network)}</td>
                  <td className="px-5 py-3 text-sm font-bold text-emerald-400 text-right">${c.amount.toFixed(4)}</td>
                  <td className="px-5 py-3 text-sm text-muted-foreground whitespace-nowrap">
                    {format(new Date(c.createdAt), "MMM d, yyyy HH:mm:ss")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-border flex items-center justify-between bg-secondary/20">
            <button
              onClick={() => setPage(Math.max(1, page - 1))}
              disabled={page <= 1}
              className="px-4 py-1.5 rounded-lg bg-secondary text-sm font-medium disabled:opacity-40 hover:bg-secondary/80"
            >
              ← Previous
            </button>
            <span className="text-sm text-muted-foreground">Page {page} of {totalPages}</span>
            <button
              onClick={() => setPage(Math.min(totalPages, page + 1))}
              disabled={page >= totalPages}
              className="px-4 py-1.5 rounded-lg bg-secondary text-sm font-medium disabled:opacity-40 hover:bg-secondary/80"
            >
              Next →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function WalletSearch() {
  const [query, setQuery]     = useState("");
  const [address, setAddress] = useState("");
  const enabled = address.length > 0;
  const { data, isFetching } = useAdminWalletLookup(
    { address },
    { query: { enabled } },
  );

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => { e.preventDefault(); setAddress(query.trim()); }}
        className="bg-card rounded-2xl border border-border p-5 flex items-center gap-3"
      >
        <Wallet className="w-5 h-5 text-muted-foreground shrink-0" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Paste wallet / payout address (BTC, PayPal email, CWallet, etc.)"
          className="flex-1 bg-transparent border-none outline-none text-sm placeholder:text-muted-foreground"
        />
        <button
          type="submit"
          disabled={!query.trim()}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50"
        >
          <Search className="w-4 h-4" />
          Search
        </button>
      </form>

      {!enabled ? (
        <div className="bg-card rounded-2xl border border-dashed border-border p-12 text-center text-muted-foreground">
          Enter a wallet address above to look up users and pending payouts.
        </div>
      ) : isFetching && !data ? (
        <div className="bg-card rounded-2xl border border-border p-8 text-center text-muted-foreground">Searching…</div>
      ) : !data || data.users.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border p-12 text-center text-muted-foreground">
          No users found for this address.
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <StatCard icon={<UsersIcon className="w-5 h-5 text-violet-400" />}    label="Users"             value={data.users.length} color="bg-violet-500/15" />
            <StatCard icon={<DollarSign className="w-5 h-5 text-amber-400" />}    label="Pending Payout"    value={`$${data.totalPendingPayout.toFixed(2)}`} color="bg-amber-500/15" />
            <StatCard icon={<DollarSign className="w-5 h-5 text-emerald-400" />}  label="Credited Offers"   value={`$${data.totalOffersValue.toFixed(2)}`} color="bg-emerald-500/15" />
          </div>

          <div className="bg-card rounded-2xl border border-border overflow-hidden">
            <div className="px-5 py-3 border-b border-border bg-secondary/30 text-sm font-semibold">Users</div>
            <div className="divide-y divide-border">
              {data.users.map((u) => (
                <div key={u.id} className="px-5 py-3 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-medium">{u.email ?? "—"}</div>
                    <div className="font-mono text-xs text-muted-foreground">{u.id}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {data.pendingWithdrawals.length > 0 && (
            <div className="bg-card rounded-2xl border border-border overflow-hidden">
              <div className="px-5 py-3 border-b border-border bg-secondary/30 text-sm font-semibold">Pending Withdrawals</div>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-secondary/30 text-xs uppercase text-muted-foreground tracking-wider">
                    <th className="px-5 py-2">ID</th>
                    <th className="px-5 py-2">User</th>
                    <th className="px-5 py-2">Method</th>
                    <th className="px-5 py-2 text-right">Amount</th>
                    <th className="px-5 py-2">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.pendingWithdrawals.map((w) => (
                    <tr key={w.id}>
                      <td className="px-5 py-2 font-mono text-muted-foreground">#{w.id}</td>
                      <td className="px-5 py-2">{w.email ?? w.user_id.slice(0, 13) + "…"}</td>
                      <td className="px-5 py-2 uppercase text-xs">{w.method}</td>
                      <td className="px-5 py-2 text-right font-bold text-amber-400">${w.amount.toFixed(2)}</td>
                      <td className="px-5 py-2 text-muted-foreground">{format(new Date(w.created_at), "MMM d, HH:mm")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {data.pendingOffers.length > 0 && (
            <div className="bg-card rounded-2xl border border-border overflow-hidden">
              <div className="px-5 py-3 border-b border-border bg-secondary/30 text-sm font-semibold">Credited Offers (backing pending payouts)</div>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-secondary/30 text-xs uppercase text-muted-foreground tracking-wider">
                    <th className="px-5 py-2">Offer</th>
                    <th className="px-5 py-2">Source</th>
                    <th className="px-5 py-2 text-right">Times Done</th>
                    <th className="px-5 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.pendingOffers.map((o, i) => (
                    <tr key={i}>
                      <td className="px-5 py-2">{o.offer_name}</td>
                      <td className="px-5 py-2">{networkBadge(o.source)}</td>
                      <td className="px-5 py-2 text-right">{o.times_done}</td>
                      <td className="px-5 py-2 text-right font-bold text-emerald-400">${o.total_amount.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
