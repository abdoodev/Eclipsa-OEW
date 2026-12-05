"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Eye, EyeOff, Lock, LogIn, Moon, Sun, User } from "lucide-react";
import AuthEarthBackdrop, {
  BrandCrest,
} from "@/components/shared/AuthEarthBackdrop";
import { roleHomePath, useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) {
      router.replace(roleHomePath(user.role));
    }
  }, [user, loading, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const logged = await login(email, password, remember);
      router.replace(roleHomePath(logged.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 overflow-hidden text-slate-900 dark:text-white">
      <AuthEarthBackdrop />

      {/* Top-Left Brand Header (matches reference login page) */}
      <div className="fixed top-5 left-6 z-20 flex items-center gap-2.5 text-slate-900 dark:text-white">
        <BrandCrest className="w-8 h-8" />
        <span className="h-5 w-px bg-slate-400/50 dark:bg-white/25" />
        <span className="text-sm font-bold tracking-tight">ECLIPSA &bull; OEW</span>
      </div>

      {/* Top-Right Theme Toggle Pill */}
      <button
        type="button"
        onClick={toggleTheme}
        title={
          theme === "light"
            ? "Switch to Dark Galaxy Mode"
            : "Switch to Light White-Gray Mode"
        }
        className="fixed top-5 right-6 z-20 flex items-center gap-1.5 rounded-full border border-white/60 dark:border-white/20 bg-white/55 dark:bg-black/45 backdrop-blur-md px-3.5 py-1.5 text-xs font-medium text-slate-800 dark:text-white shadow-sm hover:bg-white/75 dark:hover:bg-white/15 transition"
      >
        {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
        <span>{theme === "light" ? "Galaxy" : "Light"}</span>
      </button>

      {/* Centered Frosted Glass Login Card */}
      <div className="relative z-10 w-full max-w-[410px] rounded-[28px] border border-white/70 dark:border-white/15 bg-white/65 dark:bg-[#0b0d14]/75 backdrop-blur-2xl shadow-[0_24px_60px_rgba(15,23,42,0.16)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.65)] px-8 py-9 space-y-5">
        {/* Centered Brand Crest & Subtitle */}
        <div className="flex flex-col items-center text-center space-y-2">
          <BrandCrest className="w-14 h-14 text-slate-900 dark:text-white" />
          <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            ECLIPSA &bull; OEW
          </h1>
          <div className="flex items-center w-full gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="flex-1 h-px bg-slate-400/35 dark:bg-white/15" />
            <span>Monitor &bull; Predict &bull; Protect</span>
            <span className="flex-1 h-px bg-slate-400/35 dark:bg-white/15" />
          </div>
        </div>

        <div className="text-center space-y-0.5 pt-1">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">Welcome Back</h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Sign in to access your account
          </p>
        </div>

        {error && (
          <div className="p-2.5 rounded-2xl bg-red-500/15 border border-red-500/30 text-xs text-center text-red-700 dark:text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
          <div className="relative">
            <User className="w-4 h-4 text-slate-600 dark:text-slate-300 absolute left-4 top-3" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email Address"
              aria-label="Email Address"
              className="w-full rounded-full bg-white/75 dark:bg-white/10 border border-white/80 dark:border-white/15 pl-11 pr-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-slate-900/20 dark:focus:ring-white/30"
            />
          </div>

          <div className="relative">
            <Lock className="w-4 h-4 text-slate-600 dark:text-slate-300 absolute left-4 top-3" />
            <input
              type={showPwd ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              aria-label="Password"
              className="w-full rounded-full bg-white/75 dark:bg-white/10 border border-white/80 dark:border-white/15 pl-11 pr-11 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-slate-900/20 dark:focus:ring-white/30"
            />
            <button
              type="button"
              onClick={() => setShowPwd((v) => !v)}
              aria-label="Toggle password visibility"
              className="absolute right-4 top-3 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            >
              {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex items-center justify-between text-xs px-1 pt-0.5">
            <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="rounded border-slate-400 accent-slate-900 dark:accent-white"
              />
              Remember me
            </label>
            <Link
              href="/forgot-password"
              className="text-slate-800 dark:text-slate-200 underline hover:opacity-80"
            >
              Forgot password?
            </Link>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-full bg-[#13161f] text-white dark:bg-white dark:text-[#0b0d14] hover:opacity-90 disabled:opacity-50 font-semibold flex items-center justify-center gap-2 shadow-md transition"
          >
            <LogIn className="w-4 h-4" />
            <span>{busy ? "Signing in..." : "Log In"}</span>
          </button>
        </form>

        <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 pt-1">
          <span className="flex-1 h-px bg-slate-400/35 dark:bg-white/15" />
          <span>Public Safety Portal</span>
          <span className="flex-1 h-px bg-slate-400/35 dark:bg-white/15" />
        </div>

        <div className="text-center text-xs text-slate-600 dark:text-slate-300">
          Public citizen user?{" "}
          <Link
            href="/register"
            className="font-semibold text-slate-900 dark:text-white underline hover:opacity-80"
          >
            Create Citizen Account
          </Link>
        </div>
      </div>
    </div>
  );
}
