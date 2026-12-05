"use client";

import Link from "next/link";
import { KeyRound } from "lucide-react";
import AuthEarthBackdrop, {
  BrandCrest,
} from "@/components/shared/AuthEarthBackdrop";

export default function ForgotPasswordPage() {
  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 overflow-hidden text-slate-900 dark:text-white">
      <AuthEarthBackdrop />
      <div className="fixed top-5 left-6 z-20 flex items-center gap-2.5 text-slate-900 dark:text-white">
        <BrandCrest className="w-8 h-8" />
        <span className="h-5 w-px bg-slate-400/50 dark:bg-white/25" />
        <span className="text-sm font-bold tracking-tight">ECLIPSA &bull; OEW</span>
      </div>

      <div className="relative z-10 w-full max-w-md rounded-[28px] border border-white/70 dark:border-white/15 bg-white/65 dark:bg-[#0b0d14]/75 backdrop-blur-2xl shadow-2xl p-8 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#13161f] text-white dark:bg-white dark:text-[#0b0d14] flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Password Recovery
          </h1>
        </div>
        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          Email/SMS password reset delivery is not enabled in this offline deployment. If you are
          an Emergency Team member or Citizen who lost access, please contact your Command
          Administrator to update or re-provision your account.
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Logged-in users can update their password directly from{" "}
          <span className="text-slate-900 dark:text-white font-semibold">
            Profile &amp; Password
          </span>
          .
        </p>
        <Link
          href="/login"
          className="inline-block w-full text-center py-2.5 rounded-full bg-[#13161f] text-white dark:bg-white dark:text-[#0b0d14] hover:opacity-90 text-xs font-semibold"
        >
          Back to Sign In
        </Link>
      </div>
    </div>
  );
}
