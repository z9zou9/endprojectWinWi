import { AppLayout } from "@/components/layout/AppLayout";
import { useAdminListWithdrawals, useAdminUpdateWithdrawalStatus } from "@workspace/api-client-react";
import { format } from "date-fns";
import {
  Check, X, Wallet, AlertTriangle, Clock, DollarSign, Eye,
  ArrowUpDown, ArrowUp, ArrowDown, SlidersHorizontal,
  Users, Layers, Copy, Search, ChevronDown, ChevronRight,
  ShieldAlert, ExternalLink,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import React, { useState, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { WithdrawalReviewModal } from "./WithdrawalReviewModal";

const METHODS = [
  { id: "",                   label: "All Methods" },
  { id: "binance",            label: "Binance" },
  { id: "cwallet",            label: "CWallet" },
  { id: "crypto_usdt_trc20",  label: "USDT TRC20" },
  { id: "crypto_usdt_bep20",  label: "USDT BEP20" },
  { id: "paypal",             label: "PayPal" },
  { id: "visa_gift_card",     label: "Visa Gift Card" },
];

type SortOrder = "" | "high" | "low";

type WithdrawalItem = {
  id: number;
  createdAt: string;
  userEmail?: string | null;
  userId: string;
  amount: number;
  method: string;
  address: string;
  status: string;
};

function methodLabel(method: string) {
  return METHODS.find(m => m.id === method)?.label
    ?? method.replace("crypto_", "").replace(/_/g, " ").toUpperCase();
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }, [text]);
  return (
    <button
      onClick={handleCopy}
      title="Copy address"
      className="shrink-0 p-1 rounded transition-colors hover:bg-secondary"
      style={{ color: copied ? "var(--primary)" : "rgba(255,255,255,0.3)" }}
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
}

// ── Multi-Account Review Panel (slide-over) ────────────────────────────────────
interface MultiAccountPanelProps {
  walletKey: string;
  items: WithdrawalItem[];
  onClose: () => void;
  onAction: (id: number, status: "approved" | "rejected") => Promise<void>;
  onBulkAction: (ids: number[], status: "approved" | "rejected") => Promise<void>;
  onReview: (id: number) => void;
}

function MultiAccountPanel({ walletKey, items, onClose, onAction, onBulkAction, onReview }: MultiAccountPanelProps) {
  const [method, address] = walletKey.split("::");
  const pendingItems = items.filter(r => r.status === "pending");
  const accounts = [...new Set(items.map(r => r.userId))];

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-end">
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          onClick={onClose}
        />
        <motion.div
          initial={{ x: "100%", opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: "100%", opacity: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 30 }}
          className="relative z-10 w-full sm:w-[480px] h-[90dvh] sm:h-full flex flex-col bg-card border-l border-border shadow-2xl rounded-t-3xl sm:rounded-none overflow-hidden"
        >
          {/* Header */}
          <div className="flex-shrink-0 p-5 border-b border-border bg-card">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-500/10 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5 text-red-400" />
                </div>
                <div>
                  <h2 className="font-bold text-foreground">Multi-Account Review</h2>
                  <p className="text-xs text-muted-foreground">{accounts.length} accounts · same wallet</p>
                </div>
              </div>
              <button onClick={onClose} className="p-2 rounded-xl hover:bg-secondary transition-colors">
                <X className="w-4 h-4 text-muted-foreground" />
              </button>
            </div>

            {/* Wallet info */}
            <div className="bg-secondary/50 rounded-2xl p-3 mb-4">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-1">Shared Wallet Address</p>
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold uppercase text-foreground">{methodLabel(method)}</p>
                  <div className="flex items-center gap-1">
                    <p className="text-xs font-mono text-muted-foreground truncate">{address}</p>
                    <CopyButton text={address} />
                  </div>
                </div>
              </div>
            </div>

            {/* Bulk actions */}
            {pendingItems.length > 0 && (
              <div className="flex gap-2">
                <button
                  onClick={() => onBulkAction(pendingItems.map(r => r.id), "approved")}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-primary/10 text-primary border border-primary/30 hover:bg-primary/20 transition-colors text-sm font-bold"
                >
                  <Check className="w-4 h-4" />
                  Approve All ({pendingItems.length})
                </button>
                <button
                  onClick={() => onBulkAction(pendingItems.map(r => r.id), "rejected")}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-destructive/10 text-destructive border border-destructive/30 hover:bg-destructive/20 transition-colors text-sm font-bold"
                >
                  <X className="w-4 h-4" />
                  Reject All ({pendingItems.length})
                </button>
              </div>
            )}
          </div>

          {/* Account list */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {accounts.map(userId => {
              const userItems = items.filter(r => r.userId === userId);
              const userEmail = userItems[0]?.userEmail ?? userId.substring(0, 8) + "…";
              const userPending = userItems.filter(r => r.status === "pending");
              return (
                <div key={userId} className="bg-secondary/30 rounded-2xl border border-border overflow-hidden">
                  {/* Account header */}
                  <div className="px-4 py-3 border-b border-border/50 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{userEmail}</p>
                      <p className="text-[11px] text-muted-foreground">{userItems.length} request{userItems.length > 1 ? "s" : ""} · {userPending.length} pending</p>
                    </div>
                    {userPending.length > 0 && (
                      <span className="px-2 py-1 rounded-lg bg-yellow-500/10 text-yellow-400 text-[11px] font-bold border border-yellow-500/20">
                        PENDING
                      </span>
                    )}
                  </div>

                  {/* Withdrawal rows for this account */}
                  <div className="divide-y divide-border/40">
                    {userItems.map(req => (
                      <div key={req.id} className="px-4 py-3">
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div>
                            <span className="text-base font-black text-foreground">${req.amount.toFixed(2)}</span>
                            {req.amount >= 50 && (
                              <span className="ml-2 text-[10px] font-bold text-orange-400 bg-orange-500/10 px-1.5 py-0.5 rounded border border-orange-500/20">
                                LARGE
                              </span>
                            )}
                          </div>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            req.status === "approved" ? "bg-primary/10 text-primary" :
                            req.status === "rejected" ? "bg-destructive/10 text-destructive" :
                            "bg-yellow-500/10 text-yellow-400"
                          }`}>
                            {req.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground mb-3">
                          {format(new Date(req.createdAt), "MMM d, yyyy · HH:mm")}
                        </p>
                        {/* Actions */}
                        <div className="flex gap-2">
                          <button
                            onClick={() => onReview(req.id)}
                            className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold border transition-all"
                            style={{ background: "rgba(99,102,241,0.10)", border: "1px solid rgba(99,102,241,0.25)", color: "#a5b4fc" }}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Review
                          </button>
                          {req.status === "pending" && (
                            <>
                              <button
                                onClick={() => onAction(req.id, "approved")}
                                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold bg-primary/10 text-primary border border-primary/30 hover:bg-primary/20 transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Approve
                              </button>
                              <button
                                onClick={() => onAction(req.id, "rejected")}
                                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold bg-destructive/10 text-destructive border border-destructive/30 hover:bg-destructive/20 transition-colors"
                              >
                                <X className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

// ── Withdrawal Card (mobile-first) ─────────────────────────────────────────────
interface CardProps {
  req: WithdrawalItem;
  isDuplicate?: boolean;
  onReview: (id: number) => void;
  onAction: (id: number, status: "approved" | "rejected") => void;
  onGroupOpen?: () => void;
}

function WithdrawalCard({ req, isDuplicate, onReview, onAction, onGroupOpen }: CardProps) {
  const isLarge = req.amount >= 50;
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className={`bg-card rounded-2xl border overflow-hidden transition-colors ${
        isLarge && req.status === "pending" ? "border-orange-500/30" :
        isDuplicate ? "border-red-500/30" : "border-border"
      }`}
    >
      {/* Top row */}
      <div className="px-4 pt-4 pb-3 flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <p className="text-sm font-semibold text-foreground truncate">
              {req.userEmail || req.userId.substring(0, 10) + "…"}
            </p>
            {isDuplicate && (
              <button
                onClick={onGroupOpen}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-red-500/15 text-red-400 border border-red-500/25 hover:bg-red-500/25 transition-colors"
              >
                <Users className="w-3 h-3" />
                MULTI-ACCT · View All
              </button>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {format(new Date(req.createdAt), "MMM d, yyyy · HH:mm")}
          </p>
        </div>
        <span className={`shrink-0 px-2.5 py-1 rounded-lg text-xs font-bold uppercase ${
          req.status === "approved" ? "bg-primary/10 text-primary" :
          req.status === "rejected" ? "bg-destructive/10 text-destructive" :
          "bg-yellow-500/10 text-yellow-400"
        }`}>
          {req.status}
        </span>
      </div>

      {/* Amount + Method row */}
      <div className="px-4 pb-3 flex items-center justify-between gap-3 border-b border-border/50">
        <div className="flex items-center gap-2">
          <span className="text-2xl font-black text-foreground">${req.amount.toFixed(2)}</span>
          {isLarge && req.status === "pending" && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-orange-500/15 text-orange-400 border border-orange-500/20">
              <AlertTriangle className="w-3 h-3" />
              Large
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-right">
          <Wallet className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <div>
            <p className="text-[11px] font-bold uppercase text-foreground">{methodLabel(req.method)}</p>
            <div className="flex items-center gap-0.5 justify-end">
              <p className="text-[11px] font-mono text-muted-foreground max-w-[140px] truncate">{req.address}</p>
              <CopyButton text={req.address} />
            </div>
          </div>
        </div>
      </div>

      {/* Action buttons */}
      <div className="px-3 py-3 flex gap-2">
        <button
          onClick={() => onReview(req.id)}
          className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-semibold rounded-xl border transition-all active:scale-95"
          style={{ background: "rgba(99,102,241,0.10)", border: "1px solid rgba(99,102,241,0.25)", color: "#a5b4fc" }}
        >
          <Eye className="w-3.5 h-3.5" />
          AI Review
        </button>
        {req.status === "pending" && (
          <>
            <button
              onClick={() => onAction(req.id, "approved")}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold rounded-xl bg-primary/10 text-primary border border-primary/30 hover:bg-primary/20 active:scale-95 transition-all"
            >
              <Check className="w-4 h-4" />
              Approve
            </button>
            <button
              onClick={() => onAction(req.id, "rejected")}
              className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold rounded-xl bg-destructive/10 text-destructive border border-destructive/30 hover:bg-destructive/20 active:scale-95 transition-all"
            >
              <X className="w-4 h-4" />
              Reject
            </button>
          </>
        )}
      </div>
    </motion.div>
  );
}

// ── Group Card (multi-account, collapsed) ─────────────────────────────────────
interface GroupCardProps {
  walletKey: string;
  items: WithdrawalItem[];
  expanded: boolean;
  onToggle: () => void;
  onGroupOpen: () => void;
  onBulkAction: (ids: number[], status: "approved" | "rejected") => Promise<void>;
  onReview: (id: number) => void;
  onAction: (id: number, status: "approved" | "rejected") => void;
}

function GroupCard({ walletKey, items, expanded, onToggle, onGroupOpen, onBulkAction, onReview, onAction }: GroupCardProps) {
  const [, address] = walletKey.split("::");
  const [method] = walletKey.split("::");
  const pendingItems = items.filter(r => r.status === "pending");
  const totalAmount = items.reduce((s, r) => s + r.amount, 0);

  return (
    <div className="bg-card rounded-2xl border border-red-500/30 overflow-hidden">
      {/* Group header */}
      <button
        onClick={onToggle}
        className="w-full px-4 py-4 flex items-center gap-3 text-left hover:bg-secondary/20 transition-colors"
      >
        <div className="w-9 h-9 rounded-xl bg-red-500/10 flex items-center justify-center shrink-0">
          <Users className="w-4.5 h-4.5 text-red-400" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold text-foreground">{items.length} accounts</span>
            <span className="text-[10px] font-bold text-red-400 bg-red-500/10 px-1.5 py-0.5 rounded border border-red-500/20">
              MULTI-ACCT
            </span>
          </div>
          <div className="flex items-center gap-1 mt-0.5">
            <p className="text-[11px] font-mono text-muted-foreground truncate max-w-[180px]">{address}</p>
            <CopyButton text={address} />
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="text-base font-black text-foreground">${totalAmount.toFixed(2)}</p>
          <p className="text-[11px] text-yellow-400 font-semibold">{pendingItems.length} pending</p>
        </div>
        <div className="shrink-0 ml-1">
          {expanded ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {/* Action bar */}
      <div className="px-3 pb-3 flex gap-2" onClick={e => e.stopPropagation()}>
        <button
          onClick={onGroupOpen}
          className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold rounded-xl border border-red-500/30 bg-red-500/10 text-red-300 hover:bg-red-500/20 active:scale-95 transition-all"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Review All Accounts
        </button>
        {pendingItems.length > 0 && (
          <>
            <button
              onClick={() => onBulkAction(pendingItems.map(r => r.id), "approved")}
              className="flex items-center justify-center gap-1 px-3 py-2.5 text-xs font-bold rounded-xl bg-primary/10 text-primary border border-primary/30 hover:bg-primary/20 active:scale-95 transition-all"
            >
              <Check className="w-3.5 h-3.5" />
              All
            </button>
            <button
              onClick={() => onBulkAction(pendingItems.map(r => r.id), "rejected")}
              className="flex items-center justify-center gap-1 px-3 py-2.5 text-xs font-bold rounded-xl bg-destructive/10 text-destructive border border-destructive/30 hover:bg-destructive/20 active:scale-95 transition-all"
            >
              <X className="w-3.5 h-3.5" />
              All
            </button>
          </>
        )}
      </div>

      {/* Expanded individual rows */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden border-t border-border/50"
          >
            <div className="p-3 space-y-2 bg-secondary/20">
              {items.map(req => (
                <WithdrawalCard
                  key={req.id}
                  req={req}
                  onReview={onReview}
                  onAction={onAction}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function AdminWithdrawals() {
  const queryClient = useQueryClient();
  // Default to "pending" so admins land directly on what needs attention
  const [statusFilter, setStatusFilter] = useState("pending");
  const [methodFilter, setMethodFilter] = useState("");
  const [sortOrder, setSortOrder]       = useState<SortOrder>("");
  const [groupByAddress, setGroupByAddress] = useState(true);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery]   = useState("");
  const [multiAccountKey, setMultiAccountKey] = useState<string | null>(null);

  const { data, isLoading } = useAdminListWithdrawals({ limit: 1000 });
  const updateStatus = useAdminUpdateWithdrawalStatus();
  const [reviewId, setReviewId] = useState<number | null>(null);

  const handleAction = useCallback(async (id: number, status: "approved" | "rejected") => {
    if (confirm(`Are you sure you want to mark this as ${status}?`)) {
      await updateStatus.mutateAsync({ withdrawalId: id, data: { status } });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/withdrawals"] });
    }
  }, [updateStatus, queryClient]);

  const handleBulkAction = useCallback(async (ids: number[], status: "approved" | "rejected") => {
    if (confirm(`Bulk ${status} ${ids.length} withdrawal(s) from the same address?`)) {
      await Promise.all(ids.map(id => updateStatus.mutateAsync({ withdrawalId: id, data: { status } })));
      queryClient.invalidateQueries({ queryKey: ["/api/admin/withdrawals"] });
    }
  }, [updateStatus, queryClient]);

  const filtered = useMemo(() => {
    let items = data?.items ?? [];
    if (statusFilter) items = items.filter(r => r.status === statusFilter);
    if (methodFilter) items = items.filter(r => r.method === methodFilter);
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      items = items.filter(r =>
        r.address.toLowerCase().includes(q) ||
        (r.userEmail ?? "").toLowerCase().includes(q)
      );
    }
    if (sortOrder === "high") items = [...items].sort((a, b) => b.amount - a.amount);
    if (sortOrder === "low")  items = [...items].sort((a, b) => a.amount - b.amount);
    return items;
  }, [data, statusFilter, methodFilter, searchQuery, sortOrder]);

  const duplicateAddresses = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of filtered) {
      const key = `${r.method}::${r.address}`;
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return new Set(Object.entries(counts).filter(([, c]) => c > 1).map(([k]) => k));
  }, [filtered]);

  const groups = useMemo(() => {
    const map = new Map<string, WithdrawalItem[]>();
    for (const r of filtered) {
      const key = `${r.method}::${r.address}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [filtered]);

  const allItems = data?.items ?? [];
  const pendingItems  = allItems.filter(r => r.status === "pending");
  // Use server-computed sum (covers all pages) — fall back to client-side if unavailable
  const pendingTotal  = data?.totalPendingValue ?? pendingItems.reduce((s, r) => s + r.amount, 0);
  const largeCount    = pendingItems.filter(r => r.amount >= 50).length;

  const multiAcctGroups = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of pendingItems) {
      const key = `${r.method}::${r.address}`;
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return Object.values(counts).filter(c => c > 1).length;
  }, [data]);

  const cycleSortOrder = () => setSortOrder(prev => prev === "" ? "high" : prev === "high" ? "low" : "");
  const SortIcon = sortOrder === "high" ? ArrowDown : sortOrder === "low" ? ArrowUp : ArrowUpDown;

  const toggleGroup = (key: string) =>
    setExpandedGroups(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });

  // For multi-account panel — look up all items across all filters for that wallet
  const multiAccountItems = useMemo(() => {
    if (!multiAccountKey) return [];
    const [method, address] = multiAccountKey.split("::");
    return (data?.items ?? []).filter(r => r.method === method && r.address === address);
  }, [multiAccountKey, data]);

  const statusCounts = useMemo(() => {
    const all  = allItems.length;
    const pend = allItems.filter(r => r.status === "pending").length;
    const appr = allItems.filter(r => r.status === "approved").length;
    const rej  = allItems.filter(r => r.status === "rejected").length;
    return { all, pend, appr, rej };
  }, [data]);

  return (
    <AppLayout requireAdmin>
      <div className="space-y-6 pb-10">
        <div>
          <h1 className="text-3xl sm:text-4xl font-display font-bold mb-1">Withdrawal Queue</h1>
          <p className="text-muted-foreground text-sm">Review and process user cashout requests.</p>
        </div>

        {/* Summary cards */}
        {!isLoading && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-card rounded-2xl border border-border p-3 sm:p-4 flex items-center gap-3">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-yellow-500/10 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-yellow-500" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-muted-foreground">Pending</p>
                <p className="text-xl sm:text-2xl font-bold text-foreground">{pendingItems.length}</p>
              </div>
            </div>
            <div className="bg-card rounded-2xl border border-border p-3 sm:p-4 flex items-center gap-3">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                <DollarSign className="w-4 h-4 sm:w-5 sm:h-5 text-primary" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-muted-foreground">Pending Value</p>
                <p className="text-xl sm:text-2xl font-bold text-foreground">${pendingTotal.toFixed(2)}</p>
              </div>
            </div>
            <div className={`bg-card rounded-2xl border p-3 sm:p-4 flex items-center gap-3 ${largeCount > 0 ? "border-orange-500/40 bg-orange-500/5" : "border-border"}`}>
              <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 ${largeCount > 0 ? "bg-orange-500/15" : "bg-secondary"}`}>
                <AlertTriangle className={`w-4 h-4 sm:w-5 sm:h-5 ${largeCount > 0 ? "text-orange-400" : "text-muted-foreground"}`} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-muted-foreground">Large (&gt;$50)</p>
                <p className={`text-xl sm:text-2xl font-bold ${largeCount > 0 ? "text-orange-400" : "text-foreground"}`}>{largeCount}</p>
              </div>
            </div>
            <div
              className={`bg-card rounded-2xl border p-3 sm:p-4 flex items-center gap-3 cursor-pointer transition-all ${multiAcctGroups > 0 ? "border-red-500/40 bg-red-500/5 hover:bg-red-500/10" : "border-border"}`}
              onClick={() => {
                if (multiAcctGroups > 0) {
                  setStatusFilter("pending");
                  setGroupByAddress(true);
                }
              }}
            >
              <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 ${multiAcctGroups > 0 ? "bg-red-500/15" : "bg-secondary"}`}>
                <Users className={`w-4 h-4 sm:w-5 sm:h-5 ${multiAcctGroups > 0 ? "text-red-400" : "text-muted-foreground"}`} />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] text-muted-foreground">Multi-Account</p>
                <p className={`text-xl sm:text-2xl font-bold ${multiAcctGroups > 0 ? "text-red-400" : "text-foreground"}`}>{multiAcctGroups}</p>
              </div>
            </div>
          </div>
        )}

        {/* Status tab pills */}
        <div className="flex gap-2 flex-wrap">
          {[
            { key: "pending",  label: `Pending (${statusCounts.pend})`,   active: "bg-yellow-500 text-black border-yellow-500" },
            { key: "",         label: `All (${statusCounts.all})`,         active: "bg-foreground text-background border-foreground" },
            { key: "approved", label: `Approved (${statusCounts.appr})`,  active: "bg-primary text-primary-foreground border-primary" },
            { key: "rejected", label: `Rejected (${statusCounts.rej})`,   active: "bg-destructive text-destructive-foreground border-destructive" },
          ].map(({ key, label, active }) => (
            <button
              key={key}
              onClick={() => setStatusFilter(key)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all border ${
                statusFilter === key ? active : "bg-card text-muted-foreground border-border hover:bg-secondary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Search + filters */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search by wallet address or email…"
              className="w-full pl-10 pr-10 py-3 rounded-xl bg-card border border-border text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/60 transition-all"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex gap-2 flex-wrap items-center">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1">
              <SlidersHorizontal className="w-3 h-3" /> Method
            </span>
            {METHODS.map(m => (
              <button
                key={m.id}
                onClick={() => setMethodFilter(m.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                  methodFilter === m.id
                    ? "bg-indigo-500 text-white border-indigo-500"
                    : "bg-card text-muted-foreground border-border hover:bg-secondary"
                }`}
              >
                {m.label}
              </button>
            ))}

            <div className="w-px h-5 bg-border mx-1" />

            <button
              onClick={cycleSortOrder}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                sortOrder ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/40" : "bg-card text-muted-foreground border-border hover:bg-secondary"
              }`}
            >
              <SortIcon className="w-3.5 h-3.5" />
              {sortOrder === "high" ? "High → Low" : sortOrder === "low" ? "Low → High" : "Amount"}
            </button>

            <div className="w-px h-5 bg-border mx-1" />

            <button
              onClick={() => setGroupByAddress(v => !v)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                groupByAddress ? "bg-red-500/20 text-red-300 border-red-500/40" : "bg-card text-muted-foreground border-border hover:bg-secondary"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Group by Wallet
            </button>
          </div>
        </div>

        {!isLoading && (
          <p className="text-xs text-muted-foreground -mt-2">
            Showing <span className="font-semibold text-foreground">{filtered.length}</span> of{" "}
            <span className="font-semibold text-foreground">{allItems.length}</span> withdrawals
            {groupByAddress && <span className="text-red-400 font-semibold"> · grouped by wallet</span>}
          </p>
        )}

        {/* List */}
        {isLoading ? (
          <div className="space-y-3">
            {Array(4).fill(0).map((_, i) => (
              <div key={i} className="h-40 bg-card rounded-2xl border border-border animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-20 text-center text-muted-foreground">
            <Clock className="w-10 h-10 mx-auto mb-3 opacity-30" />
            <p className="font-semibold">No withdrawals found</p>
            <p className="text-sm mt-1">Try adjusting your filters</p>
          </div>
        ) : (
          <AnimatePresence mode="popLayout">
            <div className="space-y-3">
              {groupByAddress ? (
                groups.map(([key, items]) => {
                  const isMulti = items.length > 1;
                  if (isMulti) {
                    return (
                      <GroupCard
                        key={key}
                        walletKey={key}
                        items={items}
                        expanded={expandedGroups.has(key)}
                        onToggle={() => toggleGroup(key)}
                        onGroupOpen={() => setMultiAccountKey(key)}
                        onBulkAction={handleBulkAction}
                        onReview={setReviewId}
                        onAction={handleAction}
                      />
                    );
                  }
                  const req = items[0];
                  return (
                    <WithdrawalCard
                      key={req.id}
                      req={req}
                      isDuplicate={duplicateAddresses.has(key)}
                      onReview={setReviewId}
                      onAction={handleAction}
                    />
                  );
                })
              ) : (
                filtered.map(req => {
                  const key = `${req.method}::${req.address}`;
                  return (
                    <WithdrawalCard
                      key={req.id}
                      req={req}
                      isDuplicate={duplicateAddresses.has(key)}
                      onReview={setReviewId}
                      onAction={handleAction}
                      onGroupOpen={() => setMultiAccountKey(key)}
                    />
                  );
                })
              )}
            </div>
          </AnimatePresence>
        )}
      </div>

      {/* Multi-account slide panel */}
      {multiAccountKey && (
        <MultiAccountPanel
          walletKey={multiAccountKey}
          items={multiAccountItems}
          onClose={() => setMultiAccountKey(null)}
          onAction={async (id, status) => { await handleAction(id, status); }}
          onBulkAction={handleBulkAction}
          onReview={(id) => { setReviewId(id); setMultiAccountKey(null); }}
        />
      )}

      {/* AI Review modal */}
      {reviewId !== null && (
        <WithdrawalReviewModal
          withdrawalId={reviewId}
          onClose={() => setReviewId(null)}
          onActionComplete={() => {
            queryClient.invalidateQueries({ queryKey: ["/api/admin/withdrawals"] });
          }}
        />
      )}
    </AppLayout>
  );
}
