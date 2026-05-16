import { useState, useEffect } from "react";
import { Link, useLocation } from "wouter";
import {
  Home, Gift, Activity, CreditCard, User, Bell,
  ShieldAlert, Users, Briefcase, LineChart, ListOrdered,
  LogOut, ScrollText, BarChart3, MessageSquare, Percent, Globe, Coins, Tag, Flame, Ban, Ticket, Swords, RotateCcw, Gauge, Layers, TrendingUp,
  ChevronDown,
} from "lucide-react";
import { useAuth } from "@workspace/replit-auth-web";
import { WinWiLogo } from "../WinWiLogo";
import { useTheme } from "@/lib/theme";
import { useAdminGetStats } from "@workspace/api-client-react";

const NAV_ITEMS = [
  {
    label: "Dashboard", href: "/dashboard", icon: Home,
    color: "#a855f7", glow: "rgba(168,85,247,0.55)",
    grad: "from-violet-500/15 to-purple-500/5",
    bar: "from-violet-400 to-purple-500",
    badge: null,
  },
  {
    label: "Earn", href: "/offers", icon: Gift,
    color: "#f97316", glow: "rgba(249,115,22,0.55)",
    grad: "from-orange-500/15 to-red-500/5",
    bar: "from-orange-400 to-red-500",
    badge: "🔥",
  },
  {
    label: "Activity", href: "/activity", icon: Activity,
    color: "#f59e0b", glow: "rgba(245,158,11,0.55)",
    grad: "from-amber-500/15 to-yellow-500/5",
    bar: "from-amber-400 to-yellow-500",
    badge: "⚡",
  },
  {
    label: "Cashout", href: "/withdrawals", icon: CreditCard,
    color: "#10b981", glow: "rgba(16,185,129,0.55)",
    grad: "from-emerald-500/15 to-green-500/5",
    bar: "from-emerald-400 to-green-500",
    badge: "💸",
  },
];

const PERSONAL_ITEMS = [
  {
    label: "Clans", href: "/clans", icon: Swords,
    color: "#ec4899", glow: "rgba(236,72,153,0.55)",
    grad: "from-pink-500/15 to-rose-500/5",
    bar: "from-pink-400 to-rose-500",
    badge: "⚔️",
  },
  {
    label: "Profile", href: "/profile", icon: User,
    color: "#3b82f6", glow: "rgba(59,130,246,0.55)",
    grad: "from-blue-500/15 to-sky-500/5",
    bar: "from-blue-400 to-sky-500",
    badge: null,
  },
  {
    label: "Notifications", href: "/notifications", icon: Bell,
    color: "#8b5cf6", glow: "rgba(139,92,246,0.55)",
    grad: "from-violet-500/15 to-indigo-500/5",
    bar: "from-violet-400 to-indigo-500",
    badge: null,
  },
];

const PRIORITY_ADMIN_ITEMS = [
  { label: "Overview",    href: "/admin",              icon: LineChart   },
  { label: "Withdrawals", href: "/admin/withdrawals",  icon: ListOrdered },
  { label: "Live Offers", href: "/admin/live-offers",  icon: Flame       },
  { label: "Net Profit",  href: "/admin/net-profit",   icon: TrendingUp  },
];

const OTHER_ADMIN_ITEMS = [
  { label: "Users",         href: "/admin/users",        icon: Users          },
  { label: "Offers",        href: "/admin/offers",       icon: Briefcase      },
  { label: "Conversions",   href: "/admin/conversions",  icon: Activity       },
  { label: "Fraud Monitor", href: "/admin/fraud",        icon: ShieldAlert    },
  { label: "Traffic",       href: "/admin/traffic",      icon: BarChart3      },
  { label: "Messages",      href: "/admin/messages",     icon: MessageSquare  },
  { label: "System Logs",   href: "/admin/logs",         icon: ScrollText     },
  { label: "Send Points",   href: "/admin/send-points",     icon: Coins      },
  { label: "Point Discount", href: "/admin/point-discount",  icon: Tag        },
  { label: "Offerwall Partners", href: "/admin/offerwall-partners", icon: Layers },
  { label: "Offerwall Rates", href: "/admin/offerwall-rates", icon: Gauge     },
  { label: "Push Notifications", href: "/admin/push-notifications", icon: Bell },
  { label: "Banned Wallets",    href: "/admin/banned-wallets",      icon: Ban  },
  { label: "Manual Refund",     href: "/admin/manual-refund",        icon: RotateCcw },
  { label: "Coupons",           href: "/admin/coupons",              icon: Ticket },
  { label: "Clans",             href: "/admin/clans",                icon: Swords },
];

type ThemedItem = (typeof NAV_ITEMS)[number];
type PlainItem  = (typeof PRIORITY_ADMIN_ITEMS)[number];

function ThemedLink({ item, location, isGlass }: { item: ThemedItem; location: string; isGlass: boolean }) {
  const isActive =
    location === item.href ||
    (item.href !== "/dashboard" && location.startsWith(item.href));

  return (
    <Link
      href={item.href}
      className="group relative flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 overflow-hidden"
      style={{
        background: isActive
          ? isGlass ? `${item.color}18` : undefined
          : "transparent",
      }}
    >
      {isActive && !isGlass && (
        <span
          className={`absolute inset-0 rounded-xl bg-gradient-to-r ${item.grad} opacity-100`}
          aria-hidden
        />
      )}
      <span
        className={`absolute inset-0 rounded-xl bg-gradient-to-r ${item.grad} opacity-0 group-hover:opacity-60 transition-opacity duration-200`}
        aria-hidden
      />

      {isActive && (
        <span
          className={`absolute left-0 top-1/2 -translate-y-1/2 w-1 h-7 rounded-r-full bg-gradient-to-b ${item.bar}`}
          style={{ boxShadow: `0 0 12px ${item.glow}` }}
          aria-hidden
        />
      )}

      <span
        className="relative z-10 w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200"
        style={{
          background: isActive ? `${item.color}20` : "transparent",
          border: isActive ? `1px solid ${item.color}30` : "1px solid transparent",
          boxShadow: isActive ? `0 0 16px ${item.glow}` : "none",
        }}
      >
        <item.icon
          className="w-4.5 h-4.5"
          style={{
            width: 18, height: 18,
            color: isActive ? item.color : isGlass ? "hsl(225 12% 48%)" : "hsl(var(--muted-foreground))",
            filter: isActive ? `drop-shadow(0 0 6px ${item.color})` : "none",
            transition: "all 0.2s",
          }}
        />
      </span>

      <span className="relative z-10 flex items-center gap-2 flex-1 min-w-0">
        <span
          className="font-medium text-sm truncate transition-colors duration-200"
          style={{ color: isActive ? item.color : isGlass ? "hsl(225 20% 28%)" : undefined }}
        >
          {item.label}
        </span>
        {item.badge && (
          <span
            className="text-[10px] leading-none opacity-70 group-hover:opacity-100 transition-opacity"
          >
            {item.badge}
          </span>
        )}
      </span>

      {isActive && (
        <span
          className="absolute right-2 w-6 h-6 rounded-full blur-xl pointer-events-none"
          style={{ background: item.color, opacity: 0.35 }}
          aria-hidden
        />
      )}
    </Link>
  );
}

function PlainLink({ item, location, badge }: { item: PlainItem; location: string; badge?: number }) {
  const isActive =
    location === item.href ||
    (item.href !== "/admin" && location.startsWith(item.href + "/"));
  return (
    <Link
      href={item.href}
      className={`flex items-center gap-3 px-3 py-2 rounded-xl text-sm transition-all duration-150 ${
        isActive
          ? "bg-accent/10 text-accent font-medium"
          : "text-muted-foreground hover:bg-secondary hover:text-foreground"
      }`}
    >
      <item.icon className="w-4 h-4 shrink-0" />
      <span className="flex-1 truncate">{item.label}</span>
      {badge != null && badge > 0 && (
        <span className="flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-none">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </Link>
  );
}

function PriorityLink({ item, location, badge }: { item: PlainItem; location: string; badge?: number }) {
  const isActive =
    location === item.href ||
    (item.href !== "/admin" && location.startsWith(item.href + "/"));

  const PRIORITY_COLORS: Record<string, { color: string; bg: string; border: string }> = {
    "/admin":             { color: "#a78bfa", bg: "rgba(167,139,250,0.12)", border: "rgba(167,139,250,0.25)" },
    "/admin/withdrawals": { color: "#f87171", bg: "rgba(248,113,113,0.12)", border: "rgba(248,113,113,0.25)" },
    "/admin/live-offers": { color: "#fb923c", bg: "rgba(251,146,60,0.12)",  border: "rgba(251,146,60,0.25)"  },
  };

  const cfg = PRIORITY_COLORS[item.href] ?? { color: "#94a3b8", bg: "transparent", border: "transparent" };

  const hasAlert = badge != null && badge > 0;

  return (
    <Link
      href={item.href}
      className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all duration-150 group relative overflow-hidden"
      style={{
        background: hasAlert
          ? "rgba(239,68,68,0.10)"
          : isActive ? cfg.bg : "transparent",
        border: hasAlert
          ? "1px solid rgba(239,68,68,0.45)"
          : isActive ? `1px solid ${cfg.border}` : "1px solid transparent",
        boxShadow: hasAlert
          ? "0 0 0 0 rgba(239,68,68,0.55)"
          : undefined,
        animation: hasAlert ? "winwiAlertPulse 1.6s ease-in-out infinite" : undefined,
      }}
    >
      <span
        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-all duration-150 relative"
        style={{
          background: hasAlert
            ? "rgba(239,68,68,0.18)"
            : isActive ? cfg.bg : "transparent",
          border: `1px solid ${hasAlert ? "rgba(239,68,68,0.45)" : isActive ? cfg.border : "transparent"}`,
        }}
      >
        <item.icon
          style={{
            width: 14, height: 14,
            color: hasAlert ? "#fca5a5" : isActive ? cfg.color : "hsl(var(--muted-foreground))",
            filter: hasAlert
              ? "drop-shadow(0 0 6px rgba(248,113,113,0.85))"
              : isActive ? `drop-shadow(0 0 4px ${cfg.color})` : "none",
            transition: "all 0.15s",
          }}
        />
      </span>
      <span
        className="font-semibold flex-1 truncate transition-colors duration-150"
        style={{ color: hasAlert ? "#fca5a5" : isActive ? cfg.color : undefined }}
      >
        {item.label}
      </span>
      {hasAlert && (
        <span className="relative flex items-center justify-center shrink-0">
          <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75 animate-ping" />
          <span className="relative flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full bg-red-500 text-white text-[10px] font-extrabold leading-none ring-2 ring-red-500/40">
            {badge > 99 ? "99+" : badge}
          </span>
        </span>
      )}
    </Link>
  );
}

export function Sidebar() {
  const [location] = useLocation();
  const { user, logout } = useAuth();
  const { theme } = useTheme();
  const isGlass = theme === "glass";

  const isOnAdminRoute = location === "/admin" || location.startsWith("/admin/");
  const [adminOpen, setAdminOpen] = useState(isOnAdminRoute);

  const { data: stats } = useAdminGetStats({ query: { enabled: !!user?.isAdmin } });
  const pendingWithdrawals = stats?.pendingWithdrawals ?? 0;

  useEffect(() => {
    setAdminOpen(isOnAdminRoute);
  }, [isOnAdminRoute]);

  return (
    <>
      <style>{`
        @keyframes sidebarGlow {
          0%,100% { opacity: 0.4; }
          50%      { opacity: 0.7; }
        }
        .sidebar-edge-glow {
          animation: sidebarGlow 4s ease-in-out infinite;
        }
        @keyframes adminExpand {
          from { opacity: 0; transform: translateY(-6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .admin-expanded {
          animation: adminExpand 0.2s ease forwards;
        }
      `}</style>

      <aside
        className="fixed left-0 top-0 z-40 h-screen w-64 hidden lg:flex flex-col"
        style={{
          background: isGlass
            ? "rgba(255,255,255,0.10)"
            : "hsl(var(--card) / 0.6)",
          backdropFilter: isGlass
            ? "blur(32px) saturate(1.3)"
            : "blur(24px)",
          WebkitBackdropFilter: isGlass
            ? "blur(32px) saturate(1.3)"
            : "blur(24px)",
          borderRight: isGlass
            ? "1.5px solid rgba(255,255,255,0.20)"
            : "1px solid hsl(var(--border))",
          boxShadow: isGlass
            ? "inset 1px 0 0 rgba(255,255,255,0.22), 4px 0 32px rgba(0,0,0,0.06)"
            : "none",
        }}
      >
        <span
          className="sidebar-edge-glow pointer-events-none absolute right-0 top-1/4 w-px h-1/2 rounded-full"
          style={{ background: isGlass
            ? "linear-gradient(to bottom, transparent, rgba(168,85,247,0.3), transparent)"
            : "linear-gradient(to bottom, transparent, hsl(var(--primary) / 0.6), transparent)" }}
        />

        {isGlass && (
          <span
            className="pointer-events-none absolute inset-0"
            style={{
              background: "linear-gradient(180deg, rgba(255,255,255,0.25) 0%, rgba(255,255,255,0.08) 30%, transparent 60%, rgba(255,255,255,0.06) 100%)",
              borderRadius: "inherit",
            }}
            aria-hidden
          />
        )}

        <div className="px-4 py-5 flex items-center gap-2.5 relative z-10">
          <WinWiLogo size={46} />
          <span
            style={{
              fontFamily: "'Inter', 'Plus Jakarta Sans', sans-serif",
              fontWeight: 800,
              fontSize: "1.85rem",
              letterSpacing: "-0.04em",
              lineHeight: 1,
              color: isGlass ? "#1e293b" : "white",
            }}
          >
            Win<span style={{ color: "#22c55e" }}>Wi</span>
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-2 space-y-6 scrollbar-hide relative z-10">
          <div>
            <p className="px-3 mb-2 text-[10px] font-bold text-muted-foreground/60 uppercase tracking-[0.12em]">
              Navigate
            </p>
            <ul className="space-y-0.5">
              {NAV_ITEMS.map(item => (
                <li
                  key={item.href}
                  data-onboarding={
                    item.href === "/offers" ? "earn"
                    : item.href === "/withdrawals" ? "cashout"
                    : undefined
                  }
                >
                  <ThemedLink item={item} location={location} isGlass={isGlass} />
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="px-3 mb-2 text-[10px] font-bold text-muted-foreground/60 uppercase tracking-[0.12em]">
              Personal
            </p>
            <ul className="space-y-0.5">
              {PERSONAL_ITEMS.map(item => (
                <li key={item.href} data-onboarding={item.href === "/profile" ? "profile" : undefined}>
                  <ThemedLink item={item} location={location} isGlass={isGlass} />
                </li>
              ))}
            </ul>
          </div>

          {user?.isAdmin && (
            <div>
              <button
                onClick={() => setAdminOpen(v => !v)}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl transition-all duration-150 group"
                style={{
                  background: adminOpen
                    ? isGlass ? "rgba(239,68,68,0.08)" : "rgba(239,68,68,0.07)"
                    : "transparent",
                  border: adminOpen
                    ? "1px solid rgba(239,68,68,0.20)"
                    : "1px solid transparent",
                }}
              >
                <span className="relative flex items-center justify-center w-6 h-6">
                  <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
                  {pendingWithdrawals > 0 && !adminOpen && (
                    <span className="absolute -top-1 -right-1 flex items-center justify-center">
                      <span className="absolute inline-flex h-3.5 w-3.5 rounded-full bg-red-500 opacity-75 animate-ping" />
                      <span className="relative flex items-center justify-center w-3.5 h-3.5 rounded-full bg-red-500 text-white text-[8px] font-bold leading-none">
                        {pendingWithdrawals > 9 ? "9+" : pendingWithdrawals}
                      </span>
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-bold text-red-400/80 uppercase tracking-[0.12em] flex-1 text-left">
                  Admin Panel
                </span>
                {pendingWithdrawals > 0 && adminOpen && (
                  <span className="relative flex items-center justify-center shrink-0">
                    <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75 animate-ping" />
                    <span className="relative flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full bg-red-500 text-white text-[10px] font-extrabold leading-none ring-2 ring-red-500/40">
                      {pendingWithdrawals > 99 ? "99+" : pendingWithdrawals}
                    </span>
                  </span>
                )}
                <ChevronDown
                  className="w-3.5 h-3.5 text-red-400/60 transition-transform duration-200 shrink-0"
                  style={{ transform: adminOpen ? "rotate(180deg)" : "rotate(0deg)" }}
                />
              </button>

              {adminOpen && (
                <div className="admin-expanded mt-1 space-y-3">
                  <div className="px-1">
                    <p className="px-2 mb-1 text-[9px] font-bold text-muted-foreground/40 uppercase tracking-[0.12em]">
                      Priority
                    </p>
                    <ul className="space-y-0.5">
                      {PRIORITY_ADMIN_ITEMS.map(item => (
                        <li key={item.href}>
                          <PriorityLink
                            item={item}
                            location={location}
                            badge={item.href === "/admin/withdrawals" ? pendingWithdrawals : undefined}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div
                    className="px-1"
                    style={{
                      borderTop: "1px solid hsl(var(--border) / 0.5)",
                      paddingTop: "0.5rem",
                    }}
                  >
                    <p className="px-2 mb-1 text-[9px] font-bold text-muted-foreground/40 uppercase tracking-[0.12em]">
                      More
                    </p>
                    <ul className="space-y-0.5">
                      {OTHER_ADMIN_ITEMS.map(item => (
                        <li key={item.href}>
                          <PlainLink item={item} location={location} />
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div
          className="p-3 relative z-10"
          style={{
            borderTop: isGlass
              ? "1px solid rgba(255,255,255,0.18)"
              : "1px solid hsl(var(--border) / 0.5)",
          }}
        >
          <div
            className="flex items-center gap-3 px-3 py-3 rounded-xl mb-1"
            style={{
              background: isGlass
                ? "rgba(255,255,255,0.10)"
                : "hsl(var(--secondary) / 0.5)",
              border: isGlass ? "1px solid rgba(255,255,255,0.16)" : undefined,
              boxShadow: isGlass ? "inset 0 1px 0 rgba(255,255,255,0.18)" : undefined,
            }}
          >
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm shrink-0"
              style={{
                background: "hsl(var(--primary) / 0.2)",
                color: "hsl(var(--primary))",
                border: "1px solid hsl(var(--primary) / 0.3)",
              }}
            >
              {user?.firstName?.[0] || "U"}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate">{user?.firstName || "User"}</p>
              <p className="text-[11px] text-muted-foreground truncate">{user?.email || ""}</p>
            </div>
          </div>

          <button
            onClick={logout}
            className="flex w-full items-center gap-3 px-3 py-2.5 rounded-xl text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-all duration-200 text-sm"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span className="font-medium">Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
}
