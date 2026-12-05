"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Moon, ShieldCheck, Sun } from "lucide-react";
import AuthEarthBackdrop, {
  BrandCrest,
} from "@/components/shared/AuthEarthBackdrop";
import { roleHomePath, useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";

export default function CitizenRegisterPage() {
  const { registerCitizen } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [preferredRegion, setPreferredRegion] = useState("Kabylie");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user = await registerCitizen({
        email,
        full_name: fullName,
        password,
        preferred_region: preferredRegion || undefined,
        phone: phone || undefined,
      });
      router.replace(roleHomePath(user.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 overflow-hidden text-slate-900 dark:text-white">
      <AuthEarthBackdrop />
      <div className="fixed top-5 left-6 z-20 flex items-center gap-2.5 text-slate-900 dark:text-white">
        <BrandCrest className="w-8 h-8" />
        <span className="h-5 w-px bg-slate-400/50 dark:bg-white/25" />
        <span className="text-sm font-bold tracking-tight">ECLIPSA &bull; OEW</span>
      </div>
      <button
        type="button"
        onClick={toggleTheme}
        title="Toggle Light / Dark Galaxy theme"
        className="fixed top-5 right-6 z-20 flex items-center gap-1.5 rounded-full border border-white/60 dark:border-white/20 bg-white/55 dark:bg-black/45 backdrop-blur-md px-3.5 py-1.5 text-xs font-medium text-slate-800 dark:text-white shadow-sm"
      >
        {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
        <span>{theme === "light" ? "Galaxy" : "Light"}</span>
      </button>

      <div className="relative z-10 w-full max-w-md rounded-[28px] border border-white/70 dark:border-white/15 bg-white/65 dark:bg-[#0b0d14]/75 backdrop-blur-2xl shadow-2xl p-8 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Citizen Safety Registration
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Public accounts provide read-only access to approved wildfire warnings
            </p>
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-800 dark:text-emerald-200">
          Note: Only Citizen accounts can be created publicly. Emergency Team and Administrator
          accounts are provisioned exclusively by authorized administrators.
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
          <div>
            <label className="text-xs text-slate-700 dark:text-slate-300">Full Name</label>
            <input
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full mt-1 oew-glass-sub rounded-xl px-3 py-2 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="text-xs text-slate-700 dark:text-slate-300">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full mt-1 oew-glass-sub rounded-xl px-3 py-2 text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="text-xs text-slate-700 dark:text-slate-300">
              Password (min 8 characters)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full mt-1 oew-glass-sub rounded-xl px-3 py-2 text-slate-900 dark:text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-slate-700 dark:text-slate-300">
                Preferred Region
              </label>
              <input
                value={preferredRegion}
                onChange={(e) => setPreferredRegion(e.target.value)}
                className="w-full mt-1 oew-glass-sub rounded-xl px-3 py-2 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="text-xs text-slate-700 dark:text-slate-300">
                Phone (optional)
              </label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full mt-1 oew-glass-sub rounded-xl px-3 py-2 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50 font-semibold"
          >
            {busy ? "Creating account..." : "Register as Citizen"}
          </button>
        </form>

        <div className="text-xs text-center text-slate-500 dark:text-slate-400">
          Already registered?{" "}
          <Link href="/login" className="text-slate-900 dark:text-white hover:underline font-semibold">
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
