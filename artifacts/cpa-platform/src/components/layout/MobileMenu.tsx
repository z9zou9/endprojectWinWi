import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  Home, Gift, CreditCard, User, Activity, X,
  LineChart, Users, Briefcase, ListOrdered, ShieldAlert,
  BarChart3, MessageSquare, ScrollText, Percent, Globe, Coins, Flame, Bell,
  Tag, Ban, Ticket, Swords, ChevronDown, RotateCcw, Gauge, Layers, TrendingUp,
} from "lucide-react";
import { useAuth } from "@workspace/replit-auth-web";
import { useTheme } from "@/lib/theme";
import { useAdminGetStats } from "@workspace/api-client-react";

interface MobileMenuProps {
  open: boolean;
  onClose: () => void;
}

const NAV_ITEMS = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: Home,
    color: "#a855f7",
    gradient: "from-violet-600/20 via-purple-500/10 to-transparent",
    glow: "rgba(168,85,247,0.6)",
    particleColor: "#c084fc",
    emoji: "✦",
    tag: "Home",
    tagColor: "bg-violet-500/20 text-violet-300 border-violet-500/30",
  },
  {
    label: "Earn Offers",
    href: "/offers",
    icon: Gift,
    color: "#f97316",
    gradient: "from-orange-500/20 via-red-500/10 to-transparent",
    glow: "rgba(249,115,22,0.6)",
    particleColor: "#fb923c",
    emoji: "🔥",
    tag: "Hot",
    tagColor: "bg-orange-500/20 text-orange-300 border-orange-500/30",
  },
  {
    label: "Cashout",
    href: "/withdrawals",
    icon: CreditCard,
    color: "#10b981",
    gradient: "from-emerald-500/20 via-green-500/10 to-transparent",
    glow: "rgba(16,185,129,0.6)",
    particleColor: "#34d399",
    emoji: "💸",
    tag: "Instant",
    tagColor: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
  },
  {
    label: "Activity",
    href: "/activity",
    icon: Activity,
    color: "#f59e0b",
    gradient: "from-amber-500/20 via-yellow-500/10 to-transparent",
    glow: "rgba(245,158,11,0.6)",
    particleColor: "#fbbf24",
    emoji: "⚡",
    tag: "Live",
    tagColor: "bg-amber-500/20 text-amber-300 border-amber-500/30",
  },
  {
    label: "Profile",
    href: "/profile",
    icon: User,
    color: "#3b82f6",
    gradient: "from-blue-500/20 via-sky-500/10 to-transparent",
    glow: "rgba(59,130,246,0.6)",
    particleColor: "#60a5fa",
    emoji: "◈",
    tag: "You",
    tagColor: "bg-blue-500/20 text-blue-300 border-blue-500/30",
  },
];

const PRIORITY_ADMIN_ITEMS = [
  { label: "Overview",    href: "/admin",              icon: LineChart,   color: "#a78bfa" },
  { label: "Withdrawals", href: "/admin/withdrawals",  icon: ListOrdered, color: "#f87171" },
  { label: "Live Offers", href: "/admin/live-offers",  icon: Flame,       color: "#fb923c" },
];

const OTHER_ADMIN_ITEMS = [
  { label: "Users",              href: "/admin/users",              icon: Users        },
  { label: "Offers",             href: "/admin/offers",             icon: Briefcase    },
  { label: "Conversions",        href: "/admin/conversions",        icon: Activity     },
  { label: "Fraud Monitor",      href: "/admin/fraud",              icon: ShieldAlert  },
  { label: "Traffic",            href: "/admin/traffic",            icon: BarChart3    },
  { label: "Messages",           href: "/admin/messages",           icon: MessageSquare},
  { label: "System Logs",        href: "/admin/logs",               icon: ScrollText   },
  { label: "Send Points",        href: "/admin/send-points",        icon: Coins        },
  { label: "Point Discount",     href: "/admin/point-discount",     icon: Tag          },
  { label: "Net Profit",         href: "/admin/net-profit",         icon: TrendingUp   },
  { label: "Offerwall Partners", href: "/admin/offerwall-partners", icon: Layers       },
  { label: "Offerwall Rates",    href: "/admin/offerwall-rates",    icon: Gauge        },
  { label: "Push Notifications", href: "/admin/push-notifications", icon: Bell         },
  { label: "Banned Wallets",     href: "/admin/banned-wallets",     icon: Ban          },
  { label: "Manual Refund",      href: "/admin/manual-refund",      icon: RotateCcw    },
  { label: "Coupons",            href: "/admin/coupons",            icon: Ticket       },
  { label: "Clans",              href: "/admin/clans",              icon: Swords       },
];

function Particle({ color, index }: { color: string; index: number }) {
  const size = 3 + (index % 3);
  const duration = 2 + (index * 0.4) % 2;
  const delay = (index * 0.3) % 1.5;
  const left = 10 + (index * 17) % 70;
  return (
    <span
      style={{
        position: "absolute",
        left: `${left}%`,
        bottom: "10%",
        width: size,
        height: size,
        borderRadius: "50%",
        background: color,
        opacity: 0,
        animation: `floatUp ${duration}s ease-in ${delay}s infinite`,
        pointerEvents: "none",
      }}
    />
  );
}

export function MobileMenu({ open, onClose }: MobileMenuProps) {
  const [location] = useLocation();
  const [visible, setVisible] = useState(false);
  const [animating, setAnimating] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const { user } = useAuth();
  const { theme } = useTheme();
  const isGlass = theme === "glass";

  const isOnAdminRoute = location === "/admin" || location.startsWith("/admin/");
  const { data: stats } = useAdminGetStats({ query: { enabled: !!user?.isAdmin } });
  const pendingWithdrawals = stats?.pendingWithdrawals ?? 0;

  useEffect(() => {
    setAdminOpen(isOnAdminRoute);
  }, [isOnAdminRoute]);

  useEffect(() => {
    if (open) {
      setAnimating(true);
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    } else {
      setVisible(false);
      const t = setTimeout(() => setAnimating(false), 400);
      return () => clearTimeout(t);
    }
  }, [open]);

  if (!animating) return null;

  return (
    <>
      <style>{`
        @keyframes floatUp {
          0%   { transform: translateY(0) scale(1);   opacity: 0.8; }
          80%  { transform: translateY(-40px) scale(0.6); opacity: 0.3; }
          100% { transform: translateY(-55px) scale(0);   opacity: 0; }
        }
        @keyframes fireDance {
          0%,100% { transform: scaleY(1)   skewX(0deg);  }
          25%      { transform: scaleY(1.1) skewX(-3deg); }
          75%      { transform: scaleY(0.9) skewX(3deg);  }
        }
        @keyframes pulseGlow {
          0%,100% { opacity: 0.4; transform: scale(1);   }
          50%      { opacity: 0.9; transform: scale(1.08); }
        }
        @keyframes slideInItem {
          from { opacity: 0; transform: translateX(-28px); }
          to   { opacity: 1; transform: translateX(0);     }
        }
        @keyframes overlayIn {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
        @keyframes panelIn {
          from { opacity: 0; transform: translateY(-12px) scale(0.97); }
          to   { opacity: 1; transform: translateY(0)     scale(1);    }
        }
        @keyframes adminSlideIn {
          from { opacity: 0; transform: translateY(-8px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        .menu-overlay  { animation: overlayIn 0.25s ease forwards; }
        .menu-panel    { animation: panelIn   0.3s cubic-bezier(0.34,1.56,0.64,1) forwards; }
        .menu-item-0   { animation: slideInItem 0.35s ease 0.05s both; }
        .menu-item-1   { animation: slideInItem 0.35s ease 0.12s both; }
        .menu-item-2   { animation: slideInItem 0.35s ease 0.19s both; }
        .menu-item-3   { animation: slideInItem 0.35s ease 0.26s both; }
        .menu-item-4   { animation: slideInItem 0.35s ease 0.33s both; }
        .admin-sub-in  { animation: adminSlideIn 0.2s ease forwards; }
      `}</style>

      <div
        className="menu-overlay fixed inset-0 z-40 lg:hidden"
        style={{
          background: isGlass ? "rgba(200,200,210,0.35)" : "rgba(0,0,0,0.55)",
          backdropFilter: isGlass ? "blur(16px)" : "blur(6px)",
          WebkitBackdropFilter: isGlass ? "blur(16px)" : "blur(6px)",
          opacity: visible ? 1 : 0,
          transition: "opacity 0.3s ease",
        }}
        onClick={onClose}
      />

      <div
        className="menu-panel fixed top-14 left-3 right-3 z-50 lg:hidden rounded-3xl overflow-hidden overflow-y-auto"
        style={{
          maxHeight: "calc(100vh - 80px)",
          background: isGlass
            ? "rgba(255,255,255,0.16)"
            : "rgba(13,17,30,0.92)",
          backdropFilter: isGlass
            ? "blur(32px) saturate(1.3)"
            : "blur(24px)",
          WebkitBackdropFilter: isGlass
            ? "blur(32px) saturate(1.3)"
            : "blur(24px)",
          border: isGlass
            ? "1.5px solid rgba(255,255,255,0.22)"
            : "1px solid rgba(255,255,255,0.08)",
          boxShadow: isGlass
            ? "inset 0 1px 0 rgba(255,255,255,0.28), 0 24px 80px rgba(0,0,0,0.10)"
            : "0 24px 80px rgba(0,0,0,0.6)",
          opacity: visible ? 1 : 0,
          transition: "opacity 0.3s ease",
        }}
      >
        {isGlass && (
          <span
            className="absolute inset-0 pointer-events-none rounded-3xl"
            style={{
              background: "linear-gradient(135deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.04) 30%, transparent 60%, rgba(255,255,255,0.02) 100%)",
            }}
            aria-hidden
          />
        )}

        <div
          className="flex items-center justify-between px-5 py-4 relative z-10"
          style={{
            borderBottom: isGlass
              ? "1px solid rgba(255,255,255,0.18)"
              : "1px solid rgba(255,255,255,0.06)",
          }}
        >
          <span className="font-display font-bold text-sm uppercase tracking-widest"
            style={{ color: isGlass ? "rgba(30,41,59,0.50)" : "rgba(255,255,255,0.60)" }}
          >Menu</span>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl flex items-center justify-center transition-all"
            style={{
              background: isGlass ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.06)",
              border: isGlass ? "1px solid rgba(255,255,255,0.18)" : "none",
            }}
          >
            <X className="w-4 h-4" style={{ color: isGlass ? "rgba(30,41,59,0.50)" : "rgba(255,255,255,0.50)" }} />
          </button>
        </div>

        <div className="p-3 flex flex-col gap-2 relative z-10">
          {NAV_ITEMS.map((item, i) => {
            const isActive =
              location === item.href ||
              (item.href !== "/dashboard" && location.startsWith(item.href));

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={`menu-item-${i} relative flex items-center gap-4 px-4 py-3.5 rounded-2xl overflow-hidden transition-transform duration-150 active:scale-[0.97]`}
                style={{
                  background: isActive
                    ? isGlass
                      ? `linear-gradient(135deg, ${item.color}20 0%, ${item.color}08 100%)`
                      : `linear-gradient(135deg, ${item.color}22 0%, ${item.color}08 100%)`
                    : isGlass
                      ? "rgba(255,255,255,0.08)"
                      : "rgba(255,255,255,0.03)",
                  border: isActive
                    ? `1px solid ${item.color}${isGlass ? "35" : "40"}`
                    : isGlass
                      ? "1px solid rgba(255,255,255,0.14)"
                      : "1px solid rgba(255,255,255,0.04)",
                  backdropFilter: isGlass ? "blur(12px)" : undefined,
                  WebkitBackdropFilter: isGlass ? "blur(12px)" : undefined,
                  boxShadow: isGlass
                    ? "inset 0 1px 0 rgba(255,255,255,0.18)"
                    : undefined,
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    right: -20,
                    top: "50%",
                    transform: "translateY(-50%)",
                    width: 80,
                    height: 80,
                    borderRadius: "50%",
                    background: item.color,
                    opacity: isActive ? 0.12 : 0.05,
                    filter: "blur(24px)",
                    animation: `pulseGlow 2.5s ease-in-out ${i * 0.4}s infinite`,
                    pointerEvents: "none",
                  }}
                />

                {!isGlass && (isActive || item.href === "/offers") && [0,1,2,3,4].map(p => (
                  <Particle key={p} color={item.particleColor} index={p + i} />
                ))}

                <div
                  className="relative w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    background: isGlass
                      ? `${item.color}15`
                      : `${item.color}18`,
                    border: `1px solid ${item.color}30`,
                    boxShadow: isActive ? `0 0 18px ${item.glow}` : "none",
                  }}
                >
                  {!isGlass && item.href === "/offers" && (
                    <span
                      style={{
                        position: "absolute",
                        inset: 0,
                        borderRadius: "inherit",
                        background: `linear-gradient(to top, ${item.color}40, transparent)`,
                        animation: "fireDance 1s ease-in-out infinite",
                      }}
                    />
                  )}
                  <item.icon
                    className="w-5 h-5 relative z-10"
                    style={{ color: item.color }}
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <p
                    className="font-display font-bold text-[15px] leading-tight"
                    style={{ color: isActive ? item.color : isGlass ? "rgba(30,41,59,0.85)" : "rgba(255,255,255,0.85)" }}
                  >
                    {item.label}
                  </p>
                  <p className="text-[11px] mt-0.5"
                    style={{ color: isGlass ? "rgba(30,41,59,0.40)" : "rgba(255,255,255,0.35)" }}
                  >{item.emoji} {item.tag}</p>
                </div>

                {isActive && (
                  <div
                    className="w-1.5 h-8 rounded-full shrink-0"
                    style={{
                      background: `linear-gradient(to bottom, ${item.color}, ${item.color}40)`,
                      boxShadow: `0 0 10px ${item.color}`,
                    }}
                  />
                )}
              </Link>
            );
          })}
        </div>

        {user?.isAdmin && (
          <div className="px-3 pb-3 relative z-10">
            <button
              onClick={() => setAdminOpen(v => !v)}
              className="w-full flex items-center gap-2.5 px-4 py-3 rounded-2xl transition-all duration-150 active:scale-[0.98]"
              style={{
                background: adminOpen
                  ? "rgba(239,68,68,0.12)"
                  : isGlass ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.04)",
                border: adminOpen
                  ? "1px solid rgba(239,68,68,0.30)"
                  : isGlass ? "1px solid rgba(255,255,255,0.14)" : "1px solid rgba(255,255,255,0.06)",
              }}
            >
              <span className="relative flex items-center justify-center w-9 h-9 rounded-xl shrink-0"
                style={{
                  background: "rgba(239,68,68,0.15)",
                  border: "1px solid rgba(239,68,68,0.25)",
                }}
              >
                <ShieldAlert className="w-4 h-4 text-red-400" />
                {/* Animated pulsing badge on the collapsed Admin Panel toggle */}
                {pendingWithdrawals > 0 && !adminOpen && (
                  <span className="absolute -top-1 -right-1 flex items-center justify-center">
                    <span className="absolute inline-flex h-4 w-4 rounded-full bg-red-500 opacity-75 animate-ping" />
                    <span className="relative flex items-center justify-center w-4 h-4 rounded-full bg-red-500 text-white text-[9px] font-bold leading-none">
                      {pendingWithdrawals > 9 ? "9+" : pendingWithdrawals}
                    </span>
                  </span>
                )}
              </span>
              <div className="flex-1 text-left">
                <p className="font-bold text-sm" style={{ color: isGlass ? "rgba(30,41,59,0.85)" : "rgba(255,255,255,0.85)" }}>
                  Admin Panel
                </p>
                <p className="text-[11px]" style={{ color: "rgba(239,68,68,0.60)" }}>
                  {pendingWithdrawals > 0 ? `${pendingWithdrawals} pending withdrawal${pendingWithdrawals !== 1 ? "s" : ""}` : "Platform controls"}
                </p>
              </div>
              {pendingWithdrawals > 0 && adminOpen && (
                <span className="flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[10px] font-bold leading-none mr-1">
                  {pendingWithdrawals > 99 ? "99+" : pendingWithdrawals}
                </span>
              )}
              <ChevronDown
                className="w-4 h-4 text-red-400/60 transition-transform duration-200 shrink-0"
                style={{ transform: adminOpen ? "rotate(180deg)" : "rotate(0deg)" }}
              />
            </button>

            {adminOpen && (
              <div className="admin-sub-in mt-2 space-y-3">
                <div className="px-1">
                  <p className="px-2 mb-1.5 text-[9px] font-bold uppercase tracking-widest"
                    style={{ color: isGlass ? "rgba(30,41,59,0.35)" : "rgba(255,255,255,0.25)" }}>
                    Priority
                  </p>
                  <div className="flex flex-col gap-1">
                    {PRIORITY_ADMIN_ITEMS.map((item) => {
                      const isActive =
                        location === item.href ||
                        (item.href !== "/admin" && location.startsWith(item.href));
                      const badge = item.href === "/admin/withdrawals" ? pendingWithdrawals : 0;
                      const hasAlert = badge > 0;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={onClose}
                          className="flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all active:scale-[0.97]"
                          style={{
                            background: hasAlert
                              ? "rgba(239,68,68,0.12)"
                              : isActive
                                ? `${item.color}18`
                                : isGlass ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.04)",
                            border: hasAlert
                              ? "1px solid rgba(239,68,68,0.45)"
                              : isActive
                                ? `1px solid ${item.color}35`
                                : isGlass ? "1px solid rgba(255,255,255,0.12)" : "1px solid rgba(255,255,255,0.05)",
                            animation: hasAlert ? "winwiAlertPulse 1.6s ease-in-out infinite" : undefined,
                          }}
                        >
                          <span className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                            style={{
                              background: hasAlert ? "rgba(239,68,68,0.20)" : `${item.color}15`,
                              border: `1px solid ${hasAlert ? "rgba(239,68,68,0.45)" : `${item.color}30`}`,
                              boxShadow: hasAlert
                                ? "0 0 14px rgba(239,68,68,0.55)"
                                : isActive ? `0 0 12px ${item.color}50` : "none",
                            }}
                          >
                            <item.icon className="w-4 h-4" style={{ color: hasAlert ? "#fca5a5" : item.color }} />
                          </span>
                          <span className="font-semibold text-sm flex-1"
                            style={{ color: hasAlert ? "#fca5a5" : isActive ? item.color : isGlass ? "rgba(30,41,59,0.75)" : "rgba(255,255,255,0.75)" }}>
                            {item.label}
                          </span>
                          {hasAlert && (
                            <span className="relative flex items-center justify-center shrink-0">
                              <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75 animate-ping" />
                              <span className="relative flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-red-500 text-white text-[11px] font-extrabold leading-none ring-2 ring-red-500/40">
                                {badge > 99 ? "99+" : badge}
                              </span>
                            </span>
                          )}
                          {isActive && !hasAlert && (
                            <div className="w-1.5 h-5 rounded-full" style={{ background: item.color, boxShadow: `0 0 8px ${item.color}` }} />
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>

                <div
                  className="px-1"
                  style={{
                    borderTop: isGlass ? "1px solid rgba(255,255,255,0.12)" : "1px solid rgba(255,255,255,0.06)",
                    paddingTop: "0.5rem",
                  }}
                >
                  <p className="px-2 mb-1.5 text-[9px] font-bold uppercase tracking-widest"
                    style={{ color: isGlass ? "rgba(30,41,59,0.35)" : "rgba(255,255,255,0.25)" }}>
                    More
                  </p>
                  <div className="flex flex-col gap-0.5">
                    {OTHER_ADMIN_ITEMS.map((item) => {
                      const isActive =
                        location === item.href ||
                        location.startsWith(item.href + "/");
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={onClose}
                          className="flex items-center gap-3 px-3 py-2 rounded-xl transition-all active:scale-[0.97]"
                          style={{
                            background: isActive
                              ? "rgba(239,68,68,0.10)"
                              : "transparent",
                            border: isActive
                              ? "1px solid rgba(239,68,68,0.22)"
                              : "1px solid transparent",
                            color: isActive ? "#f87171" : isGlass ? "rgba(30,41,59,0.55)" : "rgba(255,255,255,0.55)",
                          }}
                        >
                          <item.icon className="w-4 h-4 shrink-0" style={{ color: isActive ? "#f87171" : isGlass ? "rgba(30,41,59,0.35)" : "rgba(255,255,255,0.35)" }} />
                          <span className="text-sm font-medium">{item.label}</span>
                          {isActive && (
                            <div className="ml-auto w-1 h-4 rounded-full bg-red-400" style={{ boxShadow: "0 0 6px rgba(239,68,68,0.6)" }} />
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="h-2" />
      </div>
    </>
  );
}
