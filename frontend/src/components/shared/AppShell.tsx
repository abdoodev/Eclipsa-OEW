"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bell,
  BellRing,
  ClipboardCheck,
  FileText,
  Flame,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Megaphone,
  Moon,
  Radio,
  Satellite,
  ShieldCheck,
  Sun,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { oewApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { triggerBrowserNotification, useRealtimeStream } from "@/lib/realtime";
import { useTheme } from "@/lib/theme";
import type { NotificationItem, UserRole } from "@/types/oew";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_NAV: NavItem[] = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/map", label: "Operations Radar", icon: Map },
  { href: "/admin/interventions", label: "Interventions & Reports", icon: ClipboardCheck },
  { href: "/admin/warnings", label: "Public Warnings", icon: Megaphone },
  { href: "/admin/users", label: "Users & Teams", icon: Users },
  { href: "/admin/logs", label: "Audit Logs", icon: FileText },
];

const TEAM_NAV: NavItem[] = [
  { href: "/team/dashboard", label: "Operations Dashboard", icon: Radio },
];

const CITIZEN_NAV: NavItem[] = [
  { href: "/user/map", label: "Public Safety Portal", icon: ShieldCheck },
  { href: "/user/alerts", label: "Location & Area Alerts", icon: BellRing },
];

function navForRole(role: UserRole | string | undefined): NavItem[] {
  if (role === "ADMIN") return ADMIN_NAV;
  if (role === "EMERGENCY_TEAM") return TEAM_NAV;
  return CITIZEN_NAV;
}

const ROLE_BADGE: Record<string, string> = {
  ADMIN:
    "bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950 dark:border-white",
  EMERGENCY_TEAM:
    "bg-sky-500/15 text-sky-700 border-sky-500/30 dark:text-sky-300 dark:border-sky-400/40",
  CITIZEN:
    "bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:text-emerald-300 dark:border-emerald-400/40",
};

export default function AppShell({
  children,
  fullBleed = false,
  operatorMode = false,
}: {
  children: React.ReactNode;
  fullBleed?: boolean;
  operatorMode?: boolean;
}) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const pathname = usePathname();
  const [navOpen, setNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  useEffect(() => {
    if (!user) return;
    oewApi
      .notifications()
      .then(setNotifications)
      .catch(() => {});
  }, [user, pathname]);

  useRealtimeStream(Boolean(user), (evt) => {
    oewApi
      .notifications()
      .then(setNotifications)
      .catch(() => {});
    if (evt.type === "PUBLIC_WARNING_PUBLISHED") {
      const title = String(evt.payload.title || "Wildfire Public Warning");
      const area = String(evt.payload.area_summary || "Active Warning Area");
      triggerBrowserNotification(`OEW Alert: ${title}`, area);
    } else if (evt.type === "INTERVENTION_ASSIGNED") {
      const code = String(evt.payload.incident_code || "");
      triggerBrowserNotification("New Emergency Dispatch", `Assigned to ${code}`);
    }
  });

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const items = navForRole(user?.role);

  const handleMarkRead = async (id: number) => {
    try {
      const updated = await oewApi.markNotificationRead(id);
      setNotifications((prev) => prev.map((x) => (x.id === id ? updated : x)));
    } catch {
      // ignore
    }
  };

  if (operatorMode) {
    return (
      <div className="relative h-screen w-screen overflow-hidden oew-canvas-bg text-[var(--oew-ink)]">
        <header className="pointer-events-none absolute left-3 right-3 top-3 z-30 flex items-start justify-between gap-3">
          <div className="pointer-events-auto flex items-center gap-2.5 rounded-2xl oew-glass-card px-3 py-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950">
              <Satellite className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-bold tracking-wide">ECLIPSA · OEW</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                Wildfire intelligence · simulated UAV
              </div>
            </div>
          </div>
          <div className="pointer-events-auto flex items-center gap-2 rounded-2xl oew-glass-card px-2 py-1.5 text-[10px] font-semibold">
            <span className="rounded-full bg-amber-500/15 px-2 py-1 text-amber-800 dark:text-amber-200">
              Simulation only
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "light" ? "Switch to dark map" : "Switch to light map"}
              className="rounded-xl p-2 text-slate-700 hover:bg-slate-200 dark:text-white dark:hover:bg-white/10"
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </header>
        <main className="h-full w-full">{children}</main>
      </div>
    );
  }

  if (fullBleed) {
    return (
      <div className="relative h-screen w-screen overflow-hidden oew-canvas-bg text-[var(--oew-ink)]">
        {/* Top-Left Floating Icon Dock (matches reference UI) */}
        <nav
          aria-label="Primary navigation"
          className="fixed top-3 left-3 z-40 oew-glass-card rounded-2xl px-2 py-1.5 flex items-center gap-1"
        >
          {items.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                className={`p-2 rounded-xl transition-colors ${
                  active
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-sm"
                    : "text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-white/10"
                }`}
              >
                <Icon className="w-4 h-4" />
              </Link>
            );
          })}
          <Link
            href="/profile"
            title="Profile & Password"
            className={`p-2 rounded-xl transition-colors ${
              pathname === "/profile"
                ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-sm"
                : "text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-white/10"
            }`}
          >
            <Activity className="w-4 h-4" />
          </Link>
        </nav>

        {/* Bottom-Left Floating Profile, Theme & Notifications Pill */}
        <div className="fixed bottom-3 left-3 z-40 flex items-center gap-2">
          <Link
            href="/profile"
            className="oew-glass-card rounded-2xl px-3 py-2 flex items-center gap-2.5 hover:opacity-95 transition"
          >
            <div className="w-7 h-7 rounded-full bg-slate-900 text-white dark:bg-white dark:text-slate-950 flex items-center justify-center text-xs font-bold shrink-0">
              {(user?.full_name || "A").slice(0, 1).toUpperCase()}
            </div>
            <div className="leading-tight hidden sm:block">
              <div className="text-xs font-semibold text-slate-900 dark:text-white max-w-[130px] truncate">
                {user?.full_name || "Operator"}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                {user?.role === "EMERGENCY_TEAM"
                  ? `Team ${user.team_code ?? ""}`
                  : user?.role || "Admin"}
              </div>
            </div>
          </Link>

          <button
            type="button"
            onClick={toggleTheme}
            title={
              theme === "light"
                ? "Switch to Dark Galaxy Mode"
                : "Switch to Light White-Gray Mode"
            }
            className="oew-glass-card p-2.5 rounded-2xl text-slate-700 dark:text-white hover:bg-white dark:hover:bg-white/15 transition"
          >
            {theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              className="relative oew-glass-card p-2.5 rounded-2xl text-slate-700 dark:text-white hover:bg-white dark:hover:bg-white/15 transition"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-[10px] font-bold flex items-center justify-center text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute left-0 bottom-12 w-80 oew-glass-card rounded-2xl p-3 space-y-2 z-50 max-h-96 overflow-y-auto">
                <div className="flex items-center justify-between text-xs font-bold border-b border-slate-200 dark:border-white/10 pb-2">
                  <span>Notifications ({unreadCount} unread)</span>
                  <button
                    onClick={() => setNotifOpen(false)}
                    className="text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    ✕
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <div className="text-xs text-slate-500 dark:text-slate-400 py-3">
                    No notifications yet.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => !n.is_read && void handleMarkRead(n.id)}
                      className={`p-2 rounded-xl border text-[11px] cursor-pointer ${
                        n.is_read
                          ? "bg-slate-50/70 border-slate-200 text-slate-500 dark:bg-white/5 dark:border-white/10 dark:text-slate-400"
                          : "bg-amber-50 border-amber-300 text-slate-900 dark:bg-amber-500/15 dark:border-amber-400/40 dark:text-white"
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span className="flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 text-amber-500" />
                          {n.title}
                        </span>
                        <span className="text-[9px] opacity-70">
                          {new Date(n.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                      <div className="mt-1">{n.message}</div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            title="Logout"
            className="oew-glass-card p-2.5 rounded-2xl text-slate-700 dark:text-white hover:text-red-600 dark:hover:text-red-400 transition"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>

        {/* Full-bleed Map Workspace */}
        <main className="relative h-full w-full">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen oew-canvas-bg text-[var(--oew-ink)] flex flex-col">
      {/* Frosted Top Navbar */}
      <header className="h-14 border-b border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-[#080d1f]/85 backdrop-blur-xl px-4 flex items-center justify-between z-40 shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setNavOpen((v) => !v)}
            className="lg:hidden p-1.5 rounded-xl bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-white"
            aria-label="Toggle navigation"
          >
            {navOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 flex items-center justify-center shadow-sm">
              <Satellite className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-wider">ECLIPSA &bull; OEW</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 hidden sm:block">
                Orbital Earth-Watch Wildfire Command
              </div>
            </div>
          </Link>
        </div>

        <div className="flex items-center gap-2.5">
          {user && (
            <span
              title="Real-time SSE stream active"
              className="hidden md:inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              LIVE
            </span>
          )}
          {user && (
            <span
              className={`text-[10px] px-2.5 py-0.5 rounded-full border font-semibold ${
                ROLE_BADGE[user.role] || ROLE_BADGE.CITIZEN
              }`}
            >
              {user.role === "EMERGENCY_TEAM"
                ? `TEAM ${user.team_code ?? ""}`
                : user.role}
            </span>
          )}

          {/* Theme Switcher */}
          <button
            type="button"
            onClick={toggleTheme}
            title={
              theme === "light"
                ? "Switch to Dark Galaxy Mode"
                : "Switch to Light White-Gray Mode"
            }
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/20 text-slate-700 dark:text-white transition"
          >
            {theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>

          {/* Notifications Bell */}
          <div className="relative">
            <button
              onClick={() => setNotifOpen((v) => !v)}
              className="relative p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/20 text-slate-700 dark:text-white"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-[10px] font-bold flex items-center justify-center text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 oew-glass-card rounded-2xl p-3 space-y-2 z-50 max-h-96 overflow-y-auto">
                <div className="flex items-center justify-between text-xs font-bold border-b border-slate-200 dark:border-white/10 pb-2">
                  <span>Notifications ({unreadCount} unread)</span>
                  <button
                    onClick={() => setNotifOpen(false)}
                    className="text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    ✕
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <div className="text-xs text-slate-500 dark:text-slate-400 py-3">
                    No notifications yet.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      onClick={() => !n.is_read && void handleMarkRead(n.id)}
                      className={`p-2 rounded-xl border text-[11px] cursor-pointer ${
                        n.is_read
                          ? "bg-slate-50 border-slate-200 text-slate-500 dark:bg-white/5 dark:border-white/10 dark:text-slate-400"
                          : "bg-amber-50 border-amber-300 text-slate-900 dark:bg-amber-500/15 dark:border-amber-400/40 dark:text-white"
                      }`}
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span className="flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 text-amber-500" />
                          {n.title}
                        </span>
                        <span className="text-[9px] opacity-70">
                          {new Date(n.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                      <div className="mt-1">{n.message}</div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          <Link
            href="/profile"
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/20 text-xs font-medium"
          >
            <UserCircle className="w-4 h-4" />
            <span>{user?.full_name || "Account"}</span>
          </Link>

          <button
            onClick={() => void logout()}
            className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-red-600 hover:text-white dark:bg-white/10 dark:hover:bg-red-600 text-xs flex items-center gap-1 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex relative min-h-0">
        {/* Floating Glass Sidebar Navigation */}
        <aside
          className={`${
            navOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
          } fixed lg:static inset-y-14 left-0 w-60 border-r border-slate-200/80 dark:border-white/10 bg-white/85 dark:bg-[#080e24]/85 backdrop-blur-xl p-3 flex flex-col justify-between transition-transform z-30 shrink-0`}
        >
          <nav className="space-y-1">
            {items.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setNavOpen(false)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                    active
                      ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-sm"
                      : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            <Link
              href="/profile"
              onClick={() => setNavOpen(false)}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                pathname === "/profile"
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-sm"
                  : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
              }`}
            >
              <Activity className="w-4 h-4" />
              <span>Profile &amp; Password</span>
            </Link>
          </nav>

          <div className="p-3 rounded-2xl oew-glass-sub text-[10px] text-slate-500 dark:text-slate-400 space-y-1">
            <div className="font-semibold text-slate-800 dark:text-white flex items-center gap-1">
              <Flame className="w-3 h-3 text-orange-500" /> Track 02 Safety Notice
            </div>
            <p>
              Satellite footprints &amp; spread cones are simplified estimates. UAV modules are
              simulated only.
            </p>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 p-6 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
