import { AppLayout } from "@/components/layout/AppLayout";
import { useState, useEffect } from "react";
import { format } from "date-fns";
import { Users, Trash2, Crown, UserMinus, Search, ChevronDown, ChevronUp } from "lucide-react";

const BASE = import.meta.env.BASE_URL;
const API = `${BASE}api`.replace(/\/+/g, "/").replace(/^\//, "/");

type ClanAdmin = {
  id: number;
  name: string;
  inviteCode: string;
  adminUserId: string;
  isActive: boolean;
  createdAt: string;
  memberCount: number;
  totalEarnings: number;
  members: Array<{
    id: number;
    userId: string;
    walletId: string;
    status: string;
    role: string;
    firstName: string | null;
    lastName: string | null;
    email: string | null;
  }>;
};

export default function AdminClans() {
  const [clans, setClans] = useState<ClanAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);

  const fetchClans = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/admin/clans`, { credentials: "include" });
      if (res.ok) setClans(await res.json());
    } catch {}
    setLoading(false);
  };

  useEffect(() => { fetchClans(); }, []);

  const handleDisband = async (clanId: number) => {
    if (!confirm("Disband this clan? This action cannot be undone.")) return;
    await fetch(`${API}/admin/clans/${clanId}`, { method: "DELETE", credentials: "include" });
    fetchClans();
  };

  const handleRemoveMember = async (clanId: number, memberId: number) => {
    if (!confirm("Remove this member from the clan?")) return;
    await fetch(`${API}/admin/clans/${clanId}/members/${memberId}`, { method: "DELETE", credentials: "include" });
    fetchClans();
  };

  const filtered = clans.filter(c =>
    !search || c.name.toLowerCase().includes(search.toLowerCase()) || c.inviteCode.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <AppLayout requireAdmin>
      <div className="space-y-8 pb-10">
        <div>
          <h1 className="text-4xl font-display font-bold mb-2">Clan Management</h1>
          <p className="text-muted-foreground">View and manage all clans on the platform.</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search by clan name or invite code..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full bg-background border border-border rounded-xl py-3 pl-10 pr-4 text-sm focus:outline-none focus:border-primary"
            />
          </div>
          <div className="flex items-center gap-2 px-4 py-3 bg-secondary/50 rounded-xl border border-border text-sm">
            <Users className="w-4 h-4 text-primary" />
            <span className="text-muted-foreground">Total:</span>
            <span className="font-bold">{clans.length} clans</span>
          </div>
        </div>

        <div className="bg-card rounded-3xl border border-border overflow-hidden shadow-xl">
          {loading ? (
            <div className="p-12 text-center text-muted-foreground">Loading...</div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground">No clans found.</div>
          ) : (
            <div className="divide-y divide-border">
              {filtered.map(clan => (
                <div key={clan.id}>
                  <div
                    className="flex items-center gap-4 px-6 py-4 hover:bg-secondary/30 transition-colors cursor-pointer"
                    onClick={() => setExpanded(expanded === clan.id ? null : clan.id)}
                  >
                    <div className="w-10 h-10 rounded-xl bg-primary/15 flex items-center justify-center shrink-0">
                      <Users className="w-5 h-5 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-bold text-sm">{clan.name}</p>
                        <code className="text-[10px] font-mono text-muted-foreground bg-secondary/50 px-1.5 py-0.5 rounded">{clan.inviteCode}</code>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {clan.memberCount}/5 members · Created {format(new Date(clan.createdAt), "MMM d, yyyy")}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-primary">${clan.totalEarnings.toFixed(2)}</p>
                      <p className="text-[10px] text-muted-foreground">total earned</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={e => { e.stopPropagation(); handleDisband(clan.id); }}
                        className="p-2 text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                        title="Disband clan"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      {expanded === clan.id ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
                    </div>
                  </div>
                  {expanded === clan.id && (
                    <div className="px-6 pb-4">
                      <div className="bg-secondary/30 rounded-2xl overflow-hidden">
                        <table className="w-full text-left text-sm">
                          <thead>
                            <tr className="border-b border-border">
                              <th className="px-4 py-2 text-xs text-muted-foreground font-semibold">Member</th>
                              <th className="px-4 py-2 text-xs text-muted-foreground font-semibold">Wallet</th>
                              <th className="px-4 py-2 text-xs text-muted-foreground font-semibold">Role</th>
                              <th className="px-4 py-2 text-xs text-muted-foreground font-semibold">Status</th>
                              <th className="px-4 py-2 text-xs text-muted-foreground font-semibold text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/50">
                            {clan.members.map(m => (
                              <tr key={m.id}>
                                <td className="px-4 py-2">
                                  <p className="font-semibold text-xs">{m.firstName || m.email || "Unknown"} {m.lastName || ""}</p>
                                  <p className="text-[10px] text-muted-foreground">{m.email}</p>
                                </td>
                                <td className="px-4 py-2 font-mono text-xs text-muted-foreground">{m.walletId}</td>
                                <td className="px-4 py-2">
                                  {m.role === "admin" ? (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-yellow-500">
                                      <Crown className="w-3 h-3" /> Admin
                                    </span>
                                  ) : (
                                    <span className="text-[10px] text-muted-foreground">Member</span>
                                  )}
                                </td>
                                <td className="px-4 py-2">
                                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                    m.status === "approved" ? "bg-primary/10 text-primary" : "bg-yellow-500/10 text-yellow-500"
                                  }`}>{m.status}</span>
                                </td>
                                <td className="px-4 py-2 text-right">
                                  {m.role !== "admin" && (
                                    <button
                                      onClick={() => handleRemoveMember(clan.id, m.id)}
                                      className="p-1 text-muted-foreground hover:text-destructive transition-colors"
                                      title="Remove member"
                                    >
                                      <UserMinus className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
