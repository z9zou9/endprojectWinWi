import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import { Ban, Plus, Trash2, Search, X, Wallet, ShieldAlert } from "lucide-react";
import { format } from "date-fns";
import { AppLayout } from "@/components/layout/AppLayout";
import { useToast } from "@/hooks/use-toast";

interface BannedWallet {
  id: number;
  address: string;
  reason: string | null;
  bannedBy: string | null;
  createdAt: string;
}

async function fetchBannedWallets(): Promise<{ items: BannedWallet[] }> {
  const res = await fetch("/api/admin/banned-wallets", { credentials: "include" });
  if (!res.ok) throw new Error("Failed to load");
  return res.json();
}

async function addBannedWallet(data: { address: string; reason: string }) {
  const res = await fetch("/api/admin/banned-wallets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(data),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "Failed to ban wallet");
  return json;
}

async function removeBannedWallet(id: number) {
  const res = await fetch(`/api/admin/banned-wallets/${id}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json.error ?? "Failed to remove");
  }
  return res.json();
}

export default function AdminBannedWallets() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [newReason, setNewReason] = useState("");
  const [showForm, setShowForm] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-banned-wallets"],
    queryFn: fetchBannedWallets,
    refetchInterval: 30_000,
  });

  const addMutation = useMutation({
    mutationFn: addBannedWallet,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-banned-wallets"] });
      setNewAddress("");
      setNewReason("");
      setShowForm(false);
      toast({ title: "Wallet banned", description: "The wallet address has been blocked." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const removeMutation = useMutation({
    mutationFn: removeBannedWallet,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-banned-wallets"] });
      toast({ title: "Wallet unbanned", description: "The wallet address has been unblocked." });
    },
    onError: (err: Error) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const items = data?.items ?? [];
  const filtered = search.trim()
    ? items.filter(w =>
        w.address.toLowerCase().includes(search.toLowerCase()) ||
        (w.reason ?? "").toLowerCase().includes(search.toLowerCase()) ||
        (w.bannedBy ?? "").toLowerCase().includes(search.toLowerCase())
      )
    : items;

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!newAddress.trim()) return;
    addMutation.mutate({ address: newAddress.trim(), reason: newReason.trim() });
  }

  return (
    <AppLayout requireAdmin>
      <div className="p-4 md:p-8 space-y-6 max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Ban className="w-5 h-5 text-red-400" />
              <h1 className="text-2xl font-bold text-foreground">Banned Wallets</h1>
            </div>
            <p className="text-sm text-muted-foreground">
              Wallet addresses blocked from submitting withdrawals. {items.length} address{items.length !== 1 ? "es" : ""} banned.
            </p>
          </div>
          <button
            onClick={() => setShowForm(v => !v)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/25 text-red-400 text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            Ban Wallet
          </button>
        </div>

        {/* Add form */}
        <AnimatePresence>
          {showForm && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="rounded-2xl border border-red-500/25 bg-red-500/5 p-5"
            >
              <div className="flex items-center gap-2 mb-4">
                <ShieldAlert className="w-4 h-4 text-red-400" />
                <span className="text-sm font-semibold text-red-400">Add Banned Wallet</span>
              </div>
              <form onSubmit={handleAdd} className="space-y-3">
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">Wallet Address *</label>
                  <input
                    type="text"
                    value={newAddress}
                    onChange={e => setNewAddress(e.target.value)}
                    placeholder="e.g. TXxxxxxxxxxxxx or user@example.com"
                    className="w-full px-3 py-2 rounded-xl bg-background/60 border border-border/50 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-red-500/50 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">Reason (optional)</label>
                  <input
                    type="text"
                    value={newReason}
                    onChange={e => setNewReason(e.target.value)}
                    placeholder="e.g. Fraud, multi-account abuse..."
                    className="w-full px-3 py-2 rounded-xl bg-background/60 border border-border/50 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-red-500/50"
                  />
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={addMutation.isPending || !newAddress.trim()}
                    className="px-4 py-2 rounded-xl bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white text-sm font-medium transition-colors"
                  >
                    {addMutation.isPending ? "Banning…" : "Ban Address"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowForm(false)}
                    className="px-4 py-2 rounded-xl bg-secondary hover:bg-secondary/80 text-sm text-foreground transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by address, reason, or admin…"
            className="w-full pl-9 pr-9 py-2.5 rounded-xl bg-secondary/50 border border-border/50 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/40"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Table */}
        <div className="rounded-2xl border border-border/50 bg-card/50 overflow-hidden">
          {isLoading ? (
            <div className="p-10 text-center text-muted-foreground text-sm">Loading…</div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center">
              <Wallet className="w-8 h-8 text-muted-foreground mx-auto mb-3 opacity-40" />
              <p className="text-sm text-muted-foreground">
                {search ? "No matching addresses found." : "No wallet addresses are banned yet."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border/50 bg-secondary/30">
                    <th className="px-5 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide">Address</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide">Reason</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide">Banned By</th>
                    <th className="px-5 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wide">Date</th>
                    <th className="px-5 py-3" />
                  </tr>
                </thead>
                <tbody>
                  <AnimatePresence>
                    {filtered.map(w => (
                      <motion.tr
                        key={w.id}
                        layout
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        className="border-b border-border/30 hover:bg-secondary/20 transition-colors"
                      >
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2">
                            <Ban className="w-3.5 h-3.5 text-red-400 shrink-0" />
                            <span className="font-mono text-xs text-foreground break-all max-w-[260px]">{w.address}</span>
                          </div>
                        </td>
                        <td className="px-5 py-4 text-sm text-muted-foreground">
                          {w.reason ?? <span className="italic opacity-50">No reason given</span>}
                        </td>
                        <td className="px-5 py-4 text-sm text-muted-foreground">
                          {w.bannedBy ?? "—"}
                        </td>
                        <td className="px-5 py-4 text-sm text-muted-foreground whitespace-nowrap">
                          {format(new Date(w.createdAt), "MMM d, yyyy")}
                        </td>
                        <td className="px-5 py-4 text-right">
                          <button
                            onClick={() => removeMutation.mutate(w.id)}
                            disabled={removeMutation.isPending}
                            title="Unban this wallet"
                            className="p-1.5 rounded-lg hover:bg-red-500/15 text-muted-foreground hover:text-red-400 transition-colors disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </motion.tr>
                    ))}
                  </AnimatePresence>
                </tbody>
              </table>
            </div>
          )}
        </div>

        {search && filtered.length > 0 && (
          <p className="text-xs text-muted-foreground text-center">
            Showing {filtered.length} of {items.length} banned address{items.length !== 1 ? "es" : ""}
          </p>
        )}
      </div>
    </AppLayout>
  );
}
