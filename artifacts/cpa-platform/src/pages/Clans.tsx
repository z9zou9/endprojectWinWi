import { AppLayout } from "@/components/layout/AppLayout";
import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Users, Plus, LogIn, Crown, Copy, RefreshCw, Send, Trophy,
  UserPlus, UserMinus, Check, X, Shield, MessageSquare, TrendingUp,
  Star, Zap, Award, Hash, ChevronLeft, ChevronRight, BarChart3,
  Settings, Edit3, Power, Trash2, ArrowRightLeft, LogOut, AlertTriangle,
} from "lucide-react";
import { useAuth } from "@workspace/replit-auth-web";

const BASE = import.meta.env.BASE_URL;
const API = `${BASE}api`.replace(/\/+/g, "/").replace(/^\//, "/");

interface ClanInfo {
  id: number;
  name: string;
  inviteCode: string;
  isAdmin: boolean;
  isActive: boolean;
  maxMembers: number;
  adminUserId: string;
  createdAt: string;
}

interface ClanMember {
  id: number;
  userId: string;
  walletId: string;
  status: string;
  role: string;
  joinedAt: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  earnings: number;
}

interface ClanConversion {
  id: number;
  userId: string;
  amount: number;
  offerName: string;
  createdAt: string;
}

interface ClanMessage {
  id: number;
  userId: string;
  message: string;
  createdAt: string;
  firstName: string | null;
  lastName: string | null;
}

type ClanData =
  | { status: "none" }
  | { status: "pending"; clan: { id: number; name: string } }
  | {
      status: "member";
      clan: ClanInfo;
      members: ClanMember[];
      pendingMembers: ClanMember[];
      totalEarnings: number;
      conversions: { data: ClanConversion[]; page: number; pageSize: number; total: number };
      recentConversions: ClanConversion[];
    };

interface LeaderboardEntry {
  rank: number;
  id: number;
  name: string;
  memberCount: number;
  rate: number;
  totalEarnings?: number;
  isMyClan: boolean;
}

type MainTab = "clan" | "leaderboard";
type ClanSection = "overview" | "members" | "chat" | "offers" | "settings";

function maskWallet(w: string): string {
  if (!w || w.length <= 4) return "***";
  if (w.length <= 8) return w.slice(0, 2) + "***" + w.slice(-2);
  return w.slice(0, 4) + "***" + w.slice(-4);
}

function timeAgo(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diff = Math.floor((now - then) / 1000);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

interface ClanStatus {
  status: "member" | "pending" | "none";
  clanName?: string;
  walletHint?: string;
}

export default function Clans() {
  const { user } = useAuth();
  const [mainTab, setMainTab] = useState<MainTab>("clan");
  const [clanSection, setClanSection] = useState<ClanSection>("overview");
  const [clanData, setClanData] = useState<ClanData | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [clanStatus, setClanStatus] = useState<ClanStatus | null>(null);
  const [verified, setVerified] = useState(false);
  const [loginWallet, setLoginWallet] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);

  const [createName, setCreateName] = useState("");
  const [createWallet, setCreateWallet] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [joinWallet, setJoinWallet] = useState("");
  const [joinPassword, setJoinPassword] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [messages, setMessages] = useState<ClanMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);
  const [copied, setCopied] = useState(false);
  const [convPage, setConvPage] = useState(1);
  const [convLoading, setConvLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [editName, setEditName] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [transferTarget, setTransferTarget] = useState<number | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API}/clans/status`, { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        setClanStatus(data);
        if (data.status === "pending") {
          setClanData({ status: "pending", clan: { id: 0, name: data.clanName || "" } });
        }
      }
    } catch {}
    setLoading(false);
  }, []);

  const fetchClan = useCallback(async (page = 1) => {
    try {
      const res = await fetch(`${API}/clans/my?page=${page}&pageSize=50`, { credentials: "include" });
      const data = await res.json();
      setClanData(data);
      setConvPage(page);
      if (data.status === "member") {
        const msgRes = await fetch(`${API}/clans/messages`, { credentials: "include" });
        if (msgRes.ok) setMessages(await msgRes.json());
      }
    } catch { setError("Failed to load clan data"); }
  }, []);

  const loadConversionsPage = useCallback(async (page: number) => {
    setConvLoading(true);
    try {
      const res = await fetch(`${API}/clans/my?page=${page}&pageSize=50`, { credentials: "include" });
      const data = await res.json();
      if (data.status === "member") {
        setClanData(data);
        setConvPage(page);
      }
    } catch {}
    setConvLoading(false);
  }, []);

  const fetchLeaderboard = useCallback(async () => {
    try {
      const res = await fetch(`${API}/clans/leaderboard`, { credentials: "include" });
      if (res.ok) setLeaderboard(await res.json());
    } catch {}
  }, []);

  useEffect(() => { fetchStatus(); fetchLeaderboard(); }, [fetchStatus, fetchLeaderboard]);

  const handleClanLogin = async () => {
    if (!loginWallet.trim() || !loginPassword) return;
    setLoginLoading(true); setLoginError(null);
    try {
      const res = await fetch(`${API}/clans/verify-identity`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ walletId: loginWallet, password: loginPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setVerified(true);
      setLoginPassword("");
      await fetchClan();
    } catch (e) { setLoginError(e instanceof Error ? e.message : "Login failed"); }
    setLoginLoading(false);
  };

  const handleClanLogout = () => {
    setVerified(false);
    setClanData(null);
    setMessages([]);
    setClanSection("overview");
    setLoginWallet("");
    setLoginPassword("");
  };

  useEffect(() => {
    if (chatEndRef.current && clanSection === "chat") {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, clanSection]);

  useEffect(() => {
    if (clanSection !== "chat" || clanData?.status !== "member") return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`${API}/clans/messages`, { credentials: "include" });
        if (res.ok) setMessages(await res.json());
      } catch {}
    }, 10000);
    return () => clearInterval(interval);
  }, [clanSection, clanData?.status]);

  const clearActionState = () => { setActionError(null); setActionSuccess(null); };

  const handleCreate = async () => {
    setActionLoading(true); clearActionState();
    try {
      const res = await fetch(`${API}/clans`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: createName, walletId: createWallet, password: createPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setCreateName(""); setCreateWallet(""); setCreatePassword("");
      setShowCreate(false);
      setVerified(true);
      setClanStatus({ status: "member", clanName: data.name });
      await fetchClan();
      fetchLeaderboard();
    } catch (e) { setActionError(e instanceof Error ? e.message : "Failed to create clan"); }
    setActionLoading(false);
  };

  const handleJoin = async () => {
    setActionLoading(true); clearActionState();
    try {
      const res = await fetch(`${API}/clans/join`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode: joinCode, walletId: joinWallet, password: joinPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setJoinCode(""); setJoinWallet(""); setJoinPassword("");
      setShowJoin(false);
      setActionSuccess(`Request sent to join ${data.clanName}!`);
      setClanStatus({ status: "pending", clanName: data.clanName });
    } catch (e) { setActionError(e instanceof Error ? e.message : "Failed to join clan"); }
    setActionLoading(false);
  };

  const handleApprove = async (memberId: number) => {
    await fetch(`${API}/clans/members/${memberId}/approve`, { method: "POST", credentials: "include" });
    fetchClan(); fetchLeaderboard();
  };

  const handleReject = async (memberId: number) => {
    await fetch(`${API}/clans/members/${memberId}/reject`, { method: "POST", credentials: "include" });
    fetchClan();
  };

  const handleKick = async (memberId: number) => {
    if (!confirm("Remove this member from the clan?")) return;
    await fetch(`${API}/clans/members/${memberId}/kick`, { method: "POST", credentials: "include" });
    fetchClan(); fetchLeaderboard();
  };

  const handleLeave = async () => {
    const isAdmin = clanData?.status === "member" && clanData.clan.isAdmin;
    if (!confirm(isAdmin ? "This will disband the clan and remove all members. Continue?" : "Are you sure you want to leave this clan?")) return;
    await fetch(`${API}/clans/leave`, { method: "POST", credentials: "include" });
    setClanSection("overview");
    setVerified(false);
    setClanData(null);
    setClanStatus({ status: "none" });
    setMessages([]);
    fetchLeaderboard();
  };

  const handleRegenCode = async () => {
    const res = await fetch(`${API}/clans/regenerate-code`, { method: "POST", credentials: "include" });
    if (res.ok) fetchClan();
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleEditName = async () => {
    if (!editName.trim() || editName.trim().length < 2) return;
    setActionLoading(true); clearActionState();
    try {
      const res = await fetch(`${API}/clans/edit`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: editName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setEditingName(false);
      setActionSuccess("Clan name updated!");
      fetchClan(); fetchLeaderboard();
    } catch (e) { setActionError(e instanceof Error ? e.message : "Failed to update name"); }
    setActionLoading(false);
  };

  const handleToggleActive = async () => {
    const isActive = clanData?.status === "member" && clanData.clan.isActive;
    if (!confirm(isActive ? "Deactivate your clan? It will be hidden from the leaderboard and no one can join." : "Reactivate your clan?")) return;
    setActionLoading(true); clearActionState();
    try {
      const res = await fetch(`${API}/clans/toggle-active`, { method: "POST", credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setActionSuccess(data.isActive ? "Clan reactivated!" : "Clan deactivated");
      fetchClan(); fetchLeaderboard();
    } catch (e) { setActionError(e instanceof Error ? e.message : "Failed"); }
    setActionLoading(false);
  };

  const handleTransferAdmin = async (memberId: number) => {
    if (!confirm("Transfer admin role to this member? You will become a regular member.")) return;
    setActionLoading(true); clearActionState();
    try {
      const res = await fetch(`${API}/clans/transfer-admin`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setTransferTarget(null);
      setActionSuccess("Admin role transferred!");
      fetchClan(); fetchLeaderboard();
    } catch (e) { setActionError(e instanceof Error ? e.message : "Failed"); }
    setActionLoading(false);
  };

  const handleClearChat = async () => {
    if (!confirm("Delete all chat messages? This cannot be undone.")) return;
    setActionLoading(true); clearActionState();
    try {
      const res = await fetch(`${API}/clans/clear-chat`, { method: "POST", credentials: "include" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setMessages([]);
      setActionSuccess("Chat cleared!");
    } catch (e) { setActionError(e instanceof Error ? e.message : "Failed"); }
    setActionLoading(false);
  };

  const handleSendMessage = async () => {
    if (!newMessage.trim() || sendingMsg) return;
    setSendingMsg(true);
    try {
      const res = await fetch(`${API}/clans/messages`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: newMessage }),
      });
      if (res.ok) {
        const msg = await res.json();
        setMessages(prev => [...prev, msg]);
        setNewMessage("");
      }
    } catch {}
    setSendingMsg(false);
  };

  const fadeUp = (delay = 0) => ({
    initial: { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.32, delay },
  });

  const sectionTabs: { key: ClanSection; label: string; icon: typeof Users; badge?: number }[] = [
    { key: "overview", label: "Overview", icon: BarChart3 },
    { key: "members", label: "Members", icon: Users, badge: clanData?.status === "member" ? clanData.members.length : 0 },
    { key: "chat", label: "Chat", icon: MessageSquare },
    { key: "offers", label: "Offers", icon: TrendingUp, badge: clanData?.status === "member" ? clanData.conversions.total : 0 },
    { key: "settings", label: "Settings", icon: Settings },
  ];

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-4 pb-24">
        <motion.div {...fadeUp()}>
          <h1 className="text-2xl md:text-3xl font-display font-bold mb-1">Clans</h1>
          <p className="text-muted-foreground text-xs">Team up, compete, and earn together</p>
        </motion.div>

        <motion.div {...fadeUp(0.05)} className="flex gap-2">
          {([["clan", "My Clan", Users], ["leaderboard", "Rankings", Trophy]] as [MainTab, string, typeof Users][]).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setMainTab(key)}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                mainTab === key
                  ? "bg-primary/15 text-primary border border-primary/30 shadow-sm"
                  : "bg-secondary/50 text-muted-foreground border border-border hover:bg-secondary"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </motion.div>

        {actionError && (
          <motion.div {...fadeUp()} className="bg-destructive/10 border border-destructive/20 rounded-xl p-3 text-sm text-destructive flex items-center justify-between">
            <span>{actionError}</span>
            <button onClick={clearActionState} className="p-1"><X className="w-4 h-4" /></button>
          </motion.div>
        )}
        {actionSuccess && (
          <motion.div {...fadeUp()} className="bg-primary/10 border border-primary/20 rounded-xl p-3 text-sm text-primary flex items-center justify-between">
            <span>{actionSuccess}</span>
            <button onClick={clearActionState} className="p-1"><X className="w-4 h-4" /></button>
          </motion.div>
        )}

        {/* ──── LEADERBOARD ──── */}
        {mainTab === "leaderboard" && (
          <motion.div {...fadeUp(0.1)} className="space-y-3">
            <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-lg">
              <div className="p-4 border-b border-border bg-gradient-to-r from-yellow-500/5 to-transparent">
                <h2 className="text-base font-bold font-display flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-yellow-500" /> Clan Rankings
                </h2>
                <p className="text-[10px] text-muted-foreground mt-0.5">Ranked by total team earnings</p>
              </div>
              {leaderboard.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground">
                  <Users className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p className="text-sm font-medium">No clans yet</p>
                  <p className="text-xs mt-1">Be the first to create one!</p>
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {leaderboard.map((entry, i) => {
                    const rankColors = ["text-yellow-500", "text-gray-400", "text-amber-700"];
                    const rankBgs = ["rgba(234,179,8,0.12)", "rgba(156,163,175,0.12)", "rgba(180,83,9,0.12)"];
                    const rankIcons = [Crown, Award, Star];
                    const RankIcon = i < 3 ? rankIcons[i] : Hash;
                    return (
                      <motion.div
                        key={entry.id}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.04 }}
                        className={`flex items-center gap-3 px-4 py-3 transition-colors ${
                          entry.isMyClan ? "bg-primary/5 border-l-2 border-l-primary" : "hover:bg-secondary/30"
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-sm shrink-0 ${
                            i < 3 ? rankColors[i] : "text-muted-foreground"
                          }`}
                          style={{ background: i < 3 ? rankBgs[i] : "rgba(255,255,255,0.03)" }}
                        >
                          {i < 3 ? <RankIcon className="w-4 h-4" /> : <span className="text-xs">#{entry.rank}</span>}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="font-bold text-sm truncate">{entry.name}</p>
                            {entry.isMyClan && (
                              <span className="text-[8px] font-bold px-1.5 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/25">YOU</span>
                            )}
                          </div>
                          <p className="text-[10px] text-muted-foreground">{entry.memberCount}/5 members</p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="w-16 md:w-24 h-1.5 rounded-full bg-secondary/50 overflow-hidden">
                            <motion.div
                              className="h-full rounded-full"
                              style={{
                                background: i === 0 ? "linear-gradient(90deg, #eab308, #f59e0b)"
                                  : i === 1 ? "linear-gradient(90deg, #9ca3af, #d1d5db)"
                                  : i === 2 ? "linear-gradient(90deg, #b45309, #d97706)"
                                  : "linear-gradient(90deg, hsl(var(--primary)), hsl(var(--primary) / 0.7))",
                              }}
                              initial={{ width: 0 }}
                              animate={{ width: `${entry.rate}%` }}
                              transition={{ duration: 0.6, delay: i * 0.04 }}
                            />
                          </div>
                          {entry.isMyClan && entry.totalEarnings !== undefined ? (
                            <span className="text-xs font-bold text-primary min-w-[52px] text-right">${entry.totalEarnings.toFixed(2)}</span>
                          ) : (
                            <span className="text-[10px] font-mono text-muted-foreground min-w-[52px] text-right">{entry.rate}%</span>
                          )}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* ──── LOADING ──── */}
        {mainTab === "clan" && loading && (
          <div className="flex items-center justify-center py-20">
            <RefreshCw className="w-6 h-6 animate-spin text-primary" />
          </div>
        )}

        {/* ──── NO CLAN / LOGIN ──── */}
        {mainTab === "clan" && !loading && (clanStatus?.status === "none" || (clanStatus?.status === "member" && !verified)) && (
          <motion.div {...fadeUp(0.1)} className="space-y-4">
            <div className="bg-card rounded-2xl border border-border p-6 shadow-lg text-center">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <Users className="w-8 h-8 text-primary" />
              </div>
              <h2 className="text-xl font-bold font-display mb-2">Clans</h2>
              <p className="text-sm text-muted-foreground mb-6 max-w-md mx-auto">
                {clanStatus?.status === "member"
                  ? <>Log in to access <span className="font-bold text-foreground">{clanStatus.clanName}</span></>
                  : "Team up with up to 5 members, track earnings together, chat with your team, and compete on the leaderboard."
                }
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <button
                  onClick={() => { setShowLogin(true); setShowCreate(false); setShowJoin(false); }}
                  className={`flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-bold transition-all ${
                    showLogin ? "bg-blue-500 text-white shadow-lg" : "bg-blue-500/10 text-blue-500 border border-blue-500/20 hover:bg-blue-500/20"
                  }`}
                >
                  <Shield className="w-4 h-4" /> Login to My Clan
                </button>
                <button
                  onClick={() => { setShowJoin(true); setShowCreate(false); setShowLogin(false); }}
                  className={`flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-bold transition-all ${
                    showJoin ? "bg-orange-500 text-white shadow-lg" : "bg-orange-500/10 text-orange-500 border border-orange-500/20 hover:bg-orange-500/20"
                  }`}
                >
                  <LogIn className="w-4 h-4" /> Join with Code
                </button>
                <button
                  onClick={() => { setShowCreate(true); setShowJoin(false); setShowLogin(false); }}
                  className={`flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-sm font-bold transition-all ${
                    showCreate ? "bg-primary text-primary-foreground shadow-lg" : "bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20"
                  }`}
                >
                  <Plus className="w-4 h-4" /> Create a Clan
                </button>
              </div>
            </div>

            <AnimatePresence mode="wait">
              {showCreate && (
                <motion.div
                  key="create"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="bg-card rounded-2xl border border-primary/20 p-5 shadow-lg space-y-3">
                    <h3 className="font-bold text-sm flex items-center gap-2">
                      <Plus className="w-4 h-4 text-primary" /> Create Your Clan
                    </h3>
                    <input
                      type="text"
                      value={createName}
                      onChange={e => setCreateName(e.target.value)}
                      placeholder="Clan name (2-50 characters)"
                      maxLength={50}
                      className="w-full bg-background border border-border rounded-xl py-3 px-4 text-sm focus:outline-none focus:border-primary transition-colors"
                    />
                    <input
                      type="text"
                      value={createWallet}
                      onChange={e => setCreateWallet(e.target.value)}
                      placeholder="Your wallet ID (Binance, CWallet, etc.)"
                      className="w-full bg-background border border-border rounded-xl py-3 px-4 text-sm focus:outline-none focus:border-primary transition-colors"
                    />
                    <input
                      type="password"
                      value={createPassword}
                      onChange={e => setCreatePassword(e.target.value)}
                      placeholder="Clan password (min 4 chars)"
                      className="w-full bg-background border border-border rounded-xl py-3 px-4 text-sm focus:outline-none focus:border-primary transition-colors"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={handleCreate}
                        disabled={actionLoading || createName.trim().length < 2 || createWallet.trim().length < 2 || createPassword.length < 4}
                        className="flex-1 py-3 rounded-xl bg-primary text-primary-foreground font-bold text-sm hover:opacity-90 disabled:opacity-50 transition-opacity"
                      >
                        {actionLoading ? "Creating..." : "Create Clan"}
                      </button>
                      <button
                        onClick={() => setShowCreate(false)}
                        className="px-4 py-3 rounded-xl border border-border text-sm font-semibold text-muted-foreground hover:bg-secondary transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}

              {showJoin && (
                <motion.div
                  key="join"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="bg-card rounded-2xl border border-orange-500/20 p-5 shadow-lg space-y-3">
                    <h3 className="font-bold text-sm flex items-center gap-2">
                      <LogIn className="w-4 h-4 text-orange-500" /> Join a Clan
                    </h3>
                    <input
                      type="text"
                      value={joinCode}
                      onChange={e => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="Enter invite code"
                      maxLength={16}
                      className="w-full bg-background border border-border rounded-xl py-3 px-4 text-sm font-mono uppercase tracking-wider focus:outline-none focus:border-orange-500 transition-colors"
                    />
                    <input
                      type="text"
                      value={joinWallet}
                      onChange={e => setJoinWallet(e.target.value)}
                      placeholder="Your wallet ID (Binance, CWallet, etc.)"
                      className="w-full bg-background border border-border rounded-xl py-3 px-4 text-sm focus:outline-none focus:border-orange-500 transition-colors"
                    />
                    <input
                      type="password"
                      value={joinPassword}
                      onChange={e => setJoinPassword(e.target.value)}
                      placeholder="Create a password (min 4 chars)"
                      className="w-full bg-background border border-border rounded-xl py-3 px-4 text-sm focus:outline-none focus:border-orange-500 transition-colors"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={handleJoin}
                        disabled={actionLoading || !joinCode || !joinWallet || joinPassword.length < 4}
                        className="flex-1 py-3 rounded-xl bg-orange-500 text-white font-bold text-sm hover:opacity-90 disabled:opacity-50 transition-opacity"
                      >
                        {actionLoading ? "Sending..." : "Request to Join"}
                      </button>
                      <button
                        onClick={() => setShowJoin(false)}
                        className="px-4 py-3 rounded-xl border border-border text-sm font-semibold text-muted-foreground hover:bg-secondary transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
              {showLogin && (
                <motion.div
                  key="login"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="bg-card rounded-2xl border border-blue-500/20 p-5 shadow-lg space-y-3">
                    <h3 className="font-bold text-sm flex items-center gap-2">
                      <Shield className="w-4 h-4 text-blue-500" /> Login to My Clan
                    </h3>
                    {clanStatus?.status === "member" && clanStatus.walletHint && (
                      <p className="text-xs text-muted-foreground">
                        Wallet hint: <span className="font-mono font-bold text-blue-500">{clanStatus.walletHint}</span>
                      </p>
                    )}
                    <input
                      type="text"
                      value={loginWallet}
                      onChange={e => setLoginWallet(e.target.value)}
                      placeholder="Your wallet ID"
                      className="w-full bg-background border border-border rounded-xl py-3 px-4 text-sm focus:outline-none focus:border-blue-500 transition-colors"
                    />
                    <input
                      type="password"
                      value={loginPassword}
                      onChange={e => setLoginPassword(e.target.value)}
                      onKeyDown={e => e.key === "Enter" && handleClanLogin()}
                      placeholder="Your clan password"
                      className="w-full bg-background border border-border rounded-xl py-3 px-4 text-sm focus:outline-none focus:border-blue-500 transition-colors"
                    />
                    {loginError && (
                      <div className="bg-destructive/10 border border-destructive/20 rounded-xl p-2.5 text-xs text-destructive text-center">
                        {loginError}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button
                        onClick={handleClanLogin}
                        disabled={loginLoading || !loginWallet.trim() || !loginPassword}
                        className="flex-1 py-3 rounded-xl bg-blue-500 text-white font-bold text-sm hover:opacity-90 disabled:opacity-50 transition-opacity"
                      >
                        {loginLoading ? "Verifying..." : "Enter Clan"}
                      </button>
                      <button
                        onClick={() => setShowLogin(false)}
                        className="px-4 py-3 rounded-xl border border-border text-sm font-semibold text-muted-foreground hover:bg-secondary transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {/* ──── PENDING ──── */}
        {mainTab === "clan" && !loading && clanStatus?.status === "pending" && (
          <motion.div {...fadeUp(0.1)} className="bg-card rounded-2xl border border-yellow-500/20 p-6 shadow-lg text-center">
            <div className="w-14 h-14 rounded-2xl bg-yellow-500/15 flex items-center justify-center mx-auto mb-4">
              <Shield className="w-7 h-7 text-yellow-500" />
            </div>
            <h2 className="text-lg font-bold font-display mb-2">Waiting for Approval</h2>
            <p className="text-muted-foreground text-sm mb-1">
              Your request to join <span className="font-bold text-foreground">{clanStatus?.clanName || "a clan"}</span>
            </p>
            <p className="text-muted-foreground text-xs mb-5">The clan admin needs to approve your request</p>
            <button
              onClick={handleLeave}
              className="px-6 py-2.5 rounded-xl border border-border text-sm font-semibold text-muted-foreground hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30 transition-all"
            >
              Cancel Request
            </button>
          </motion.div>
        )}

        {/* ──── CLAN MEMBER VIEW ──── */}
        {mainTab === "clan" && !loading && verified && clanData?.status === "member" && (
          <motion.div {...fadeUp(0.1)} className="space-y-4">
            {/* Clan Header */}
            <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-lg">
              <div className="p-4 flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-primary/15 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h2 className="text-lg font-bold font-display truncate">{clanData.clan.name}</h2>
                      {clanData.clan.isAdmin && (
                        <span className="text-[8px] font-bold px-1.5 py-0.5 rounded-full bg-yellow-500/15 text-yellow-500 border border-yellow-500/25 shrink-0">ADMIN</span>
                      )}
                    </div>
                    <p className="text-[10px] text-muted-foreground">{clanData.members.length}/{clanData.clan.maxMembers} members</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={handleClanLogout}
                    className="p-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted/50 transition-all"
                    title="Lock clan"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={handleLeave}
                    className="px-3 py-1.5 rounded-lg border border-border text-[10px] font-semibold text-muted-foreground hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30 transition-all"
                  >
                    {clanData.clan.isAdmin ? "Disband" : "Leave"}
                  </button>
                </div>
              </div>

              {/* Invite Code Bar (admin only) */}
              {clanData.clan.isAdmin && (
                <div className="px-4 py-2.5 bg-secondary/30 border-t border-border flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-muted-foreground">Invite:</span>
                    <code className="font-mono font-bold text-xs text-primary tracking-wider">{clanData.clan.inviteCode}</code>
                    <button onClick={() => handleCopy(clanData.clan.inviteCode)} className="p-1 rounded hover:bg-primary/10 transition-colors">
                      {copied ? <Check className="w-3 h-3 text-primary" /> : <Copy className="w-3 h-3 text-muted-foreground" />}
                    </button>
                  </div>
                  <button
                    onClick={handleRegenCode}
                    className="text-[10px] text-muted-foreground hover:text-primary flex items-center gap-1 transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" /> New Code
                  </button>
                </div>
              )}

              {/* Section Tabs */}
              <div className="border-t border-border flex overflow-x-auto scrollbar-hide">
                {sectionTabs.map(({ key, label, icon: Icon, badge }) => (
                  <button
                    key={key}
                    onClick={() => setClanSection(key)}
                    className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold whitespace-nowrap transition-all border-b-2 ${
                      clanSection === key
                        ? "border-b-primary text-primary bg-primary/5"
                        : "border-b-transparent text-muted-foreground hover:text-foreground hover:bg-secondary/30"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                    {badge !== undefined && badge > 0 && (
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                        clanSection === key ? "bg-primary/15 text-primary" : "bg-secondary text-muted-foreground"
                      }`}>{badge}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* ── OVERVIEW ── */}
            {clanSection === "overview" && (
              <motion.div {...fadeUp()} className="space-y-4">
                {/* Stats */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-card rounded-2xl border border-border p-4 text-center">
                    <TrendingUp className="w-4 h-4 text-primary mx-auto mb-1.5" />
                    <p className="text-xl font-black text-primary">${clanData.totalEarnings.toFixed(2)}</p>
                    <p className="text-[9px] text-muted-foreground mt-0.5">Total Earnings</p>
                  </div>
                  <div className="bg-card rounded-2xl border border-border p-4 text-center">
                    <Users className="w-4 h-4 text-blue-500 mx-auto mb-1.5" />
                    <p className="text-xl font-black text-blue-500">{clanData.members.length}</p>
                    <p className="text-[9px] text-muted-foreground mt-0.5">Members</p>
                  </div>
                  <div className="bg-card rounded-2xl border border-border p-4 text-center">
                    <Zap className="w-4 h-4 text-yellow-500 mx-auto mb-1.5" />
                    <p className="text-xl font-black text-yellow-500">{clanData.conversions.total}</p>
                    <p className="text-[9px] text-muted-foreground mt-0.5">Offers Done</p>
                  </div>
                </div>

                {/* Pending Requests (admin) */}
                {clanData.clan.isAdmin && clanData.pendingMembers.length > 0 && (
                  <div className="bg-card rounded-2xl border border-yellow-500/30 overflow-hidden shadow-lg">
                    <div className="px-4 py-3 border-b border-yellow-500/20 bg-yellow-500/5">
                      <h3 className="text-xs font-bold flex items-center gap-2">
                        <UserPlus className="w-3.5 h-3.5 text-yellow-500" />
                        Pending Requests ({clanData.pendingMembers.length})
                      </h3>
                    </div>
                    <div className="divide-y divide-border">
                      {clanData.pendingMembers.map(m => (
                        <div key={m.id} className="flex items-center justify-between px-4 py-3">
                          <div>
                            <p className="text-sm font-semibold">{m.firstName || m.email || "User"}</p>
                            <p className="text-[10px] text-muted-foreground font-mono">{maskWallet(m.walletId)}</p>
                          </div>
                          <div className="flex gap-1.5">
                            <button onClick={() => handleApprove(m.id)} className="p-2 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-colors">
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => handleReject(m.id)} className="p-2 rounded-lg bg-destructive/10 text-destructive hover:bg-destructive/20 transition-colors">
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Top Earners */}
                <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-lg">
                  <div className="px-4 py-3 border-b border-border">
                    <h3 className="text-xs font-bold flex items-center gap-2">
                      <Award className="w-3.5 h-3.5 text-yellow-500" /> Top Earners
                    </h3>
                  </div>
                  <div className="divide-y divide-border">
                    {[...clanData.members].sort((a, b) => (b.earnings ?? 0) - (a.earnings ?? 0)).map((m, i) => (
                      <div key={m.id} className="flex items-center justify-between px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-[10px] font-bold shrink-0 ${
                            i === 0 ? "bg-yellow-500/15 text-yellow-500" : "bg-secondary/50 text-muted-foreground"
                          }`}>
                            {i === 0 ? <Crown className="w-3.5 h-3.5" /> : `#${i + 1}`}
                          </div>
                          <p className="text-sm font-semibold truncate">{m.firstName || m.email || "User"}</p>
                        </div>
                        <span className="text-sm font-bold text-primary">${(m.earnings ?? 0).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Recent Activity */}
                {clanData.recentConversions.length > 0 && (
                  <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-lg">
                    <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                      <h3 className="text-xs font-bold flex items-center gap-2">
                        <Zap className="w-3.5 h-3.5 text-primary" /> Recent Activity
                      </h3>
                      <button onClick={() => setClanSection("offers")} className="text-[10px] text-primary font-semibold flex items-center gap-0.5 hover:underline">
                        View All <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="divide-y divide-border">
                      {clanData.recentConversions.slice(0, 5).map(c => {
                        const member = clanData.members.find(m => m.userId === c.userId);
                        return (
                          <div key={c.id} className="flex items-center justify-between px-4 py-2.5">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{c.offerName}</p>
                              <p className="text-[10px] text-muted-foreground">{member?.firstName || "Member"} · {timeAgo(c.createdAt)}</p>
                            </div>
                            <span className="text-xs font-bold text-primary shrink-0 ml-2">+${c.amount.toFixed(2)}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </motion.div>
            )}

            {/* ── MEMBERS ── */}
            {clanSection === "members" && (
              <motion.div {...fadeUp()} className="space-y-4">
                {clanData.clan.isAdmin && clanData.pendingMembers.length > 0 && (
                  <div className="bg-card rounded-2xl border border-yellow-500/30 overflow-hidden shadow-lg">
                    <div className="px-4 py-3 border-b border-yellow-500/20 bg-yellow-500/5">
                      <h3 className="text-xs font-bold flex items-center gap-2">
                        <UserPlus className="w-3.5 h-3.5 text-yellow-500" />
                        Pending Requests ({clanData.pendingMembers.length})
                      </h3>
                    </div>
                    <div className="divide-y divide-border">
                      {clanData.pendingMembers.map(m => (
                        <div key={m.id} className="flex items-center justify-between px-4 py-3">
                          <div>
                            <p className="text-sm font-semibold">{m.firstName || m.email || "User"}</p>
                            <p className="text-[10px] text-muted-foreground font-mono">Wallet: {maskWallet(m.walletId)}</p>
                          </div>
                          <div className="flex gap-1.5">
                            <button onClick={() => handleApprove(m.id)} className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20 transition-colors">
                              <Check className="w-3 h-3" /> Accept
                            </button>
                            <button onClick={() => handleReject(m.id)} className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-destructive/10 text-destructive text-xs font-semibold hover:bg-destructive/20 transition-colors">
                              <X className="w-3 h-3" /> Deny
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-lg">
                  <div className="px-4 py-3 border-b border-border">
                    <h3 className="text-xs font-bold flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 text-blue-500" /> Active Members ({clanData.members.length}/{clanData.clan.maxMembers})
                    </h3>
                  </div>
                  <div className="divide-y divide-border">
                    {clanData.members.map(m => (
                      <div key={m.id} className="flex items-center justify-between px-4 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0"
                            style={{
                              background: m.role === "admin" ? "rgba(234,179,8,0.15)" : "rgba(59,130,246,0.1)",
                              color: m.role === "admin" ? "#eab308" : "#3b82f6",
                            }}
                          >
                            {m.role === "admin" ? <Crown className="w-4 h-4" /> : (m.firstName?.[0]?.toUpperCase() || "?")}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="text-sm font-semibold truncate">{m.firstName || m.email || "User"} {m.lastName || ""}</p>
                              {m.role === "admin" && (
                                <span className="text-[8px] font-bold px-1 py-0.5 rounded bg-yellow-500/15 text-yellow-500 shrink-0">Admin</span>
                              )}
                            </div>
                            <p className="text-[10px] text-muted-foreground font-mono">{maskWallet(m.walletId)}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-sm font-bold text-primary">${(m.earnings ?? 0).toFixed(2)}</span>
                          {clanData.clan.isAdmin && m.userId !== user?.id && (
                            <button onClick={() => handleKick(m.id)} className="p-1.5 rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors" title="Remove member">
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* ── CHAT ── */}
            {clanSection === "chat" && (
              <motion.div {...fadeUp()} className="bg-card rounded-2xl border border-border overflow-hidden shadow-lg flex flex-col" style={{ height: "min(500px, 60vh)" }}>
                <div className="px-4 py-3 border-b border-border bg-secondary/20 shrink-0">
                  <h3 className="text-xs font-bold flex items-center gap-2">
                    <MessageSquare className="w-3.5 h-3.5 text-violet-500" /> Clan Chat
                  </h3>
                  <p className="text-[10px] text-muted-foreground">Share tips, links, and coordinate with your team</p>
                </div>
                <div ref={chatContainerRef} className="flex-1 overflow-y-auto p-4 space-y-2.5">
                  {messages.length === 0 && (
                    <div className="flex flex-col items-center justify-center h-full text-center">
                      <MessageSquare className="w-10 h-10 text-muted-foreground/20 mb-3" />
                      <p className="text-sm text-muted-foreground font-medium">No messages yet</p>
                      <p className="text-xs text-muted-foreground/60 mt-1">Start the conversation!</p>
                    </div>
                  )}
                  {messages.map(msg => (
                    <div key={msg.id} className={`flex gap-2 ${msg.userId === user?.id ? "justify-end" : ""}`}>
                      {msg.userId !== user?.id && (
                        <div className="w-7 h-7 rounded-full bg-violet-500/15 flex items-center justify-center text-[10px] font-bold text-violet-500 shrink-0 mt-0.5">
                          {msg.firstName?.[0]?.toUpperCase() || "?"}
                        </div>
                      )}
                      <div className={`max-w-[80%] rounded-2xl px-3 py-2 ${
                        msg.userId === user?.id
                          ? "bg-primary/15 text-foreground rounded-br-md"
                          : "bg-secondary/50 text-foreground rounded-bl-md"
                      }`}>
                        {msg.userId !== user?.id && (
                          <p className="text-[10px] font-bold text-muted-foreground mb-0.5">{msg.firstName || "Member"}</p>
                        )}
                        <p className="text-sm break-words leading-relaxed">{msg.message}</p>
                        <p className="text-[9px] text-muted-foreground/60 mt-1 text-right">{timeAgo(msg.createdAt)}</p>
                      </div>
                    </div>
                  ))}
                  <div ref={chatEndRef} />
                </div>
                <div className="p-3 border-t border-border flex gap-2 shrink-0 bg-card">
                  <input
                    type="text"
                    value={newMessage}
                    onChange={e => setNewMessage(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && handleSendMessage()}
                    placeholder="Type a message..."
                    maxLength={500}
                    className="flex-1 bg-background border border-border rounded-xl py-2.5 px-3 text-sm focus:outline-none focus:border-primary transition-colors"
                  />
                  <button
                    onClick={handleSendMessage}
                    disabled={sendingMsg || !newMessage.trim()}
                    className="w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center hover:opacity-90 disabled:opacity-50 transition-opacity shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            )}

            {/* ── OFFERS ── */}
            {clanSection === "offers" && (
              <motion.div {...fadeUp()} className="bg-card rounded-2xl border border-border overflow-hidden shadow-lg">
                <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                  <h3 className="text-xs font-bold flex items-center gap-2">
                    <TrendingUp className="w-3.5 h-3.5 text-primary" /> All Completed Offers
                  </h3>
                  <span className="text-[10px] text-muted-foreground">{clanData.conversions.total} total</span>
                </div>
                {clanData.conversions.data.length === 0 ? (
                  <div className="p-10 text-center text-muted-foreground">
                    <TrendingUp className="w-8 h-8 mx-auto mb-3 opacity-20" />
                    <p className="text-sm font-medium">No offers completed yet</p>
                    <p className="text-xs mt-1">Complete offers to see them here</p>
                  </div>
                ) : (
                  <>
                    <div className="divide-y divide-border">
                      {clanData.conversions.data.map(c => {
                        const member = clanData.members.find(m => m.userId === c.userId);
                        return (
                          <div key={c.id} className="flex items-center justify-between px-4 py-2.5">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">{c.offerName}</p>
                              <p className="text-[10px] text-muted-foreground">{member?.firstName || "Member"} · {timeAgo(c.createdAt)}</p>
                            </div>
                            <span className="text-xs font-bold text-primary shrink-0 ml-2">+${c.amount.toFixed(2)}</span>
                          </div>
                        );
                      })}
                    </div>
                    {clanData.conversions.total > clanData.conversions.pageSize && (
                      <div className="flex items-center justify-center gap-3 px-4 py-3 border-t border-border">
                        <button
                          onClick={() => loadConversionsPage(convPage - 1)}
                          disabled={convPage <= 1 || convLoading}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-secondary/50 border border-border hover:bg-secondary disabled:opacity-30 transition-all"
                        >
                          <ChevronLeft className="w-3 h-3" /> Prev
                        </button>
                        <span className="text-[10px] text-muted-foreground">
                          {convPage} / {Math.ceil(clanData.conversions.total / clanData.conversions.pageSize)}
                        </span>
                        <button
                          onClick={() => loadConversionsPage(convPage + 1)}
                          disabled={convPage >= Math.ceil(clanData.conversions.total / clanData.conversions.pageSize) || convLoading}
                          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-secondary/50 border border-border hover:bg-secondary disabled:opacity-30 transition-all"
                        >
                          Next <ChevronRight className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </>
                )}
              </motion.div>
            )}
            {/* ── SETTINGS ── */}
            {clanSection === "settings" && (
              <motion.div {...fadeUp()} className="space-y-4">
                {/* Clan Info */}
                <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-lg">
                  <div className="px-4 py-3 border-b border-border">
                    <h3 className="text-xs font-bold flex items-center gap-2">
                      <Settings className="w-3.5 h-3.5 text-muted-foreground" /> Clan Settings
                    </h3>
                  </div>
                  <div className="divide-y divide-border">
                    {/* Status indicator */}
                    <div className="px-4 py-3 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className={`w-2 h-2 rounded-full ${clanData.clan.isActive ? "bg-green-500" : "bg-red-500"}`} />
                        <span className="text-sm font-medium">Status</span>
                      </div>
                      <span className={`text-xs font-bold px-2 py-1 rounded-lg ${clanData.clan.isActive ? "bg-green-500/10 text-green-500" : "bg-red-500/10 text-red-500"}`}>
                        {clanData.clan.isActive ? "Active" : "Deactivated"}
                      </span>
                    </div>

                    {/* Clan name */}
                    <div className="px-4 py-3">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs text-muted-foreground">Clan Name</span>
                        {clanData.clan.isAdmin && !editingName && (
                          <button
                            onClick={() => { setEditingName(true); setEditName(clanData.clan.name); }}
                            className="text-[10px] text-primary font-semibold flex items-center gap-1 hover:underline"
                          >
                            <Edit3 className="w-3 h-3" /> Edit
                          </button>
                        )}
                      </div>
                      {editingName ? (
                        <div className="flex gap-2 mt-1">
                          <input
                            type="text"
                            value={editName}
                            onChange={e => setEditName(e.target.value)}
                            maxLength={50}
                            className="flex-1 bg-background border border-border rounded-lg py-2 px-3 text-sm focus:outline-none focus:border-primary transition-colors"
                          />
                          <button onClick={handleEditName} disabled={actionLoading || editName.trim().length < 2} className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold hover:opacity-90 disabled:opacity-50">
                            Save
                          </button>
                          <button onClick={() => setEditingName(false)} className="px-3 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:bg-secondary">
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <p className="text-sm font-semibold">{clanData.clan.name}</p>
                      )}
                    </div>

                    {/* Invite Code */}
                    <div className="px-4 py-3">
                      <span className="text-xs text-muted-foreground">Invite Code</span>
                      <div className="flex items-center gap-2 mt-1">
                        <code className="font-mono font-bold text-sm text-primary tracking-wider">{clanData.clan.inviteCode}</code>
                        <button onClick={() => handleCopy(clanData.clan.inviteCode)} className="p-1 rounded hover:bg-primary/10 transition-colors">
                          {copied ? <Check className="w-3 h-3 text-primary" /> : <Copy className="w-3 h-3 text-muted-foreground" />}
                        </button>
                        {clanData.clan.isAdmin && (
                          <button onClick={handleRegenCode} className="text-[10px] text-muted-foreground hover:text-primary flex items-center gap-1 ml-2">
                            <RefreshCw className="w-3 h-3" /> Regenerate
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Member count */}
                    <div className="px-4 py-3 flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">Members</span>
                      <span className="text-sm font-semibold">{clanData.members.length} / {clanData.clan.maxMembers}</span>
                    </div>

                    {/* Created */}
                    <div className="px-4 py-3 flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">Created</span>
                      <span className="text-sm font-semibold">{new Date(clanData.clan.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>

                {/* Admin Actions */}
                {clanData.clan.isAdmin && (
                  <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-lg">
                    <div className="px-4 py-3 border-b border-border">
                      <h3 className="text-xs font-bold flex items-center gap-2">
                        <Crown className="w-3.5 h-3.5 text-yellow-500" /> Admin Actions
                      </h3>
                    </div>
                    <div className="divide-y divide-border">
                      {/* Transfer Admin */}
                      <div className="px-4 py-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm font-medium flex items-center gap-1.5">
                              <ArrowRightLeft className="w-3.5 h-3.5 text-blue-500" /> Transfer Admin
                            </p>
                            <p className="text-[10px] text-muted-foreground mt-0.5">Hand over admin role to another member</p>
                          </div>
                          {clanData.members.filter(m => m.userId !== user?.id).length > 0 && (
                            <button
                              onClick={() => setTransferTarget(transferTarget ? null : -1)}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-500/10 text-blue-500 border border-blue-500/20 hover:bg-blue-500/20 transition-all"
                            >
                              {transferTarget !== null ? "Cancel" : "Transfer"}
                            </button>
                          )}
                        </div>
                        {transferTarget !== null && (
                          <div className="mt-3 space-y-2">
                            {clanData.members.filter(m => m.userId !== user?.id).map(m => (
                              <button
                                key={m.id}
                                onClick={() => handleTransferAdmin(m.id)}
                                disabled={actionLoading}
                                className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-secondary/30 border border-border hover:bg-blue-500/10 hover:border-blue-500/20 transition-all"
                              >
                                <div className="flex items-center gap-2">
                                  <div className="w-7 h-7 rounded-lg bg-blue-500/10 flex items-center justify-center text-[10px] font-bold text-blue-500">
                                    {m.firstName?.[0]?.toUpperCase() || "?"}
                                  </div>
                                  <span className="text-sm font-medium">{m.firstName || m.email || "User"}</span>
                                </div>
                                <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
                              </button>
                            ))}
                          </div>
                        )}
                        {clanData.members.filter(m => m.userId !== user?.id).length === 0 && (
                          <p className="text-[10px] text-muted-foreground mt-1">No other members to transfer to</p>
                        )}
                      </div>

                      {/* Deactivate / Reactivate */}
                      <div className="px-4 py-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm font-medium flex items-center gap-1.5">
                              <Power className={`w-3.5 h-3.5 ${clanData.clan.isActive ? "text-yellow-500" : "text-green-500"}`} />
                              {clanData.clan.isActive ? "Deactivate Clan" : "Reactivate Clan"}
                            </p>
                            <p className="text-[10px] text-muted-foreground mt-0.5">
                              {clanData.clan.isActive ? "Hide from leaderboard and block new joins" : "Make the clan visible and allow joins again"}
                            </p>
                          </div>
                          <button
                            onClick={handleToggleActive}
                            disabled={actionLoading}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                              clanData.clan.isActive
                                ? "bg-yellow-500/10 text-yellow-500 border-yellow-500/20 hover:bg-yellow-500/20"
                                : "bg-green-500/10 text-green-500 border-green-500/20 hover:bg-green-500/20"
                            }`}
                          >
                            {clanData.clan.isActive ? "Deactivate" : "Reactivate"}
                          </button>
                        </div>
                      </div>

                      {/* Clear Chat */}
                      <div className="px-4 py-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm font-medium flex items-center gap-1.5">
                              <Trash2 className="w-3.5 h-3.5 text-orange-500" /> Clear Chat
                            </p>
                            <p className="text-[10px] text-muted-foreground mt-0.5">Delete all chat messages</p>
                          </div>
                          <button
                            onClick={handleClearChat}
                            disabled={actionLoading}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-orange-500/10 text-orange-500 border border-orange-500/20 hover:bg-orange-500/20 transition-all"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Danger Zone */}
                <div className="bg-card rounded-2xl border border-destructive/20 overflow-hidden shadow-lg">
                  <div className="px-4 py-3 border-b border-destructive/20 bg-destructive/5">
                    <h3 className="text-xs font-bold flex items-center gap-2 text-destructive">
                      <AlertTriangle className="w-3.5 h-3.5" /> Danger Zone
                    </h3>
                  </div>
                  <div className="divide-y divide-border">
                    {/* Leave Clan */}
                    {!clanData.clan.isAdmin && (
                      <div className="px-4 py-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm font-medium flex items-center gap-1.5">
                              <LogOut className="w-3.5 h-3.5 text-destructive" /> Leave Clan
                            </p>
                            <p className="text-[10px] text-muted-foreground mt-0.5">Leave this clan. You can join another one after.</p>
                          </div>
                          <button
                            onClick={handleLeave}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-destructive/10 text-destructive border border-destructive/20 hover:bg-destructive/20 transition-all"
                          >
                            Leave
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Disband Clan (admin only) */}
                    {clanData.clan.isAdmin && (
                      <div className="px-4 py-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm font-medium flex items-center gap-1.5">
                              <Trash2 className="w-3.5 h-3.5 text-destructive" /> Disband Clan
                            </p>
                            <p className="text-[10px] text-muted-foreground mt-0.5">
                              {clanData.members.length > 1
                                ? "Kick or transfer admin before disbanding"
                                : "Permanently delete this clan and all data"}
                            </p>
                          </div>
                          <button
                            onClick={handleLeave}
                            disabled={clanData.members.length > 1}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-destructive/10 text-destructive border border-destructive/20 hover:bg-destructive/20 disabled:opacity-40 transition-all"
                          >
                            Disband
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </motion.div>
        )}
      </div>
    </AppLayout>
  );
}
