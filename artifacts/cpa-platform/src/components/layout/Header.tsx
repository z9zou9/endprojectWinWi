import { useState } from "react";
import { Link } from "wouter";
import { Bell, Wallet, Sun, Moon, Menu, Gem } from "lucide-react";
import { useAuth } from "@workspace/replit-auth-web";
import { useGetMyBalance, useListMyNotifications } from "@workspace/api-client-react";
import { useTheme } from "@/lib/theme";
import { MobileMenu } from "./MobileMenu";
import { LevelChip } from "@/components/LevelChip";

const THEME_META: Record<string, { icon: typeof Sun; label: string; next: string }> = {
  dark:  { icon: Sun,  label: "Switch to Glass", next: "glass" },
  glass: { icon: Gem,  label: "Switch to Light", next: "light" },
  light: { icon: Moon, label: "Switch to Dark",  next: "dark" },
};

export function Header() {
  const { user } = useAuth();
  const { data: balanceData } = useGetMyBalance({ query: { refetchInterval: 15_000 } });
  const { data: notifData } = useListMyNotifications({ unread: true }, { query: { refetchInterval: 30_000 } });
  const { theme, toggle } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [iconKey, setIconKey] = useState(0);

  const balance = balanceData?.balance || 0;
  const unreadCount = notifData?.unreadCount || 0;
  const meta = THEME_META[theme] || THEME_META.dark;
  const Icon = meta.icon;

  const handleToggle = () => {
    setIconKey(k => k + 1);
    toggle();
  };

  const isGlass = theme === "glass";

  return (
    <>
      <header
        className="sticky top-0 z-30 flex h-14 items-center justify-between px-4 sm:px-6 lg:ml-64"
        style={{
          background: isGlass ? "rgba(255,255,255,0.12)" : "hsl(var(--background) / 0.8)",
          backdropFilter: isGlass ? "blur(28px) saturate(1.3)" : "blur(12px)",
          WebkitBackdropFilter: isGlass ? "blur(28px) saturate(1.3)" : "blur(12px)",
          borderBottom: isGlass
            ? "1.5px solid rgba(255,255,255,0.22)"
            : "1px solid hsl(var(--border))",
          boxShadow: isGlass
            ? "inset 0 1px 0 rgba(255,255,255,0.28), 0 4px 20px rgba(0,0,0,0.06)"
            : "none",
        }}
      >
        <div className="flex items-center gap-3">
          <button
            className="lg:hidden p-2 -ml-1 rounded-xl hover:bg-secondary text-muted-foreground hover:text-foreground transition-all duration-200"
            onClick={() => setMenuOpen(v => !v)}
            aria-label="Open menu"
          >
            <Menu className="w-[18px] h-[18px]" />
          </button>

          <h1 className="font-display font-semibold text-base hidden sm:block text-foreground/80">
            Welcome back, <span className="text-foreground">{user?.firstName || 'User'}</span>
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <LevelChip />

          <div
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border"
            style={{
              background: isGlass ? "rgba(255,255,255,0.14)" : "hsl(var(--secondary) / 0.5)",
              borderColor: isGlass ? "rgba(255,255,255,0.22)" : "hsl(var(--border))",
              backdropFilter: isGlass ? "blur(16px)" : undefined,
              WebkitBackdropFilter: isGlass ? "blur(16px)" : undefined,
              boxShadow: isGlass ? "inset 0 1px 0 rgba(255,255,255,0.22), 0 2px 8px rgba(0,0,0,0.06)" : undefined,
            }}
          >
            <Wallet className="w-3.5 h-3.5 text-primary" />
            <span className="font-bold text-sm text-foreground">${balance.toFixed(2)}</span>
          </div>

          <Link href="/notifications" className="relative p-2 rounded-xl hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors">
            <Bell className="w-[18px] h-[18px]" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-destructive rounded-full border-2 border-background" />
            )}
          </Link>

          <button
            onClick={handleToggle}
            className="relative p-2 rounded-xl hover:bg-secondary text-muted-foreground hover:text-foreground transition-all duration-300 overflow-hidden"
            aria-label={meta.label}
            title={meta.label}
          >
            <Icon key={iconKey} className="w-[18px] h-[18px] theme-icon-enter" />
          </button>

          <Link href="/profile" className="hidden sm:block">
            {user?.profileImageUrl ? (
              <img src={user.profileImageUrl} alt="Profile" className="w-8 h-8 rounded-full ring-2 ring-border hover:ring-primary transition-all object-cover" />
            ) : (
              <div className="w-8 h-8 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold text-sm ring-2 ring-border hover:ring-primary transition-all">
                {user?.firstName?.[0] || 'U'}
              </div>
            )}
          </Link>
        </div>
      </header>

      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  );
}
