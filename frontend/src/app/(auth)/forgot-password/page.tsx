"use client";

import Link from "next/link";
import { KeyRound } from "lucide-react";

export default function ForgotPasswordPage() {
  return (
    <div className="min-h-screen oew-canvas-bg flex items-center justify-center p-4">
      <div className="w-full max-w-md oew-glass-card rounded-3xl p-8 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Password Recovery
          </h1>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Email/SMS password reset delivery is not enabled in this offline deployment. If you are
          an Emergency Team member or Citizen who lost access, please contact your Command
          Administrator to update or re-provision your account.
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Logged-in users can update their password directly from{" "}
          <span className="text-slate-900 dark:text-white font-semibold">
            Profile &amp; Password
          </span>
          .
        </p>
        <Link
          href="/login"
          className="inline-block w-full text-center py-2.5 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 hover:opacity-90 text-xs font-semibold"
        >
          Back to Sign In
        </Link>
      </div>
    </div>
  );
}
