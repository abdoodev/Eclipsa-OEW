"use client";

import type { AuthMode, RoleDefinition } from "@/lib/roles";
import { LoginForm } from "./LoginForm";
import { RegisterForm } from "./RegisterForm";

type AuthCardProps = {
  role: RoleDefinition;
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
};

export function AuthCard({ role, mode, onModeChange }: AuthCardProps) {
  const Icon = role.icon;

  return (
    <section
      aria-labelledby="auth-card-title"
      className="animate-rise w-full rounded-[28px] border border-card-border bg-card p-6 shadow-[var(--card-shadow)] sm:p-8"
    >
      <div className="flex items-start gap-3.5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-strong/10 text-accent-strong ring-1 ring-accent-strong/15">
          <Icon size={21} strokeWidth={2.2} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-ink-muted">
            {mode === "login" ? `${role.label} access` : "Citizen registration"}
          </p>
          <h2
            id="auth-card-title"
            className="mt-1 text-[26px] font-black leading-tight tracking-[-0.03em] text-ink max-[359px]:text-[22px] sm:text-[28px]"
          >
            {mode === "login" ? role.cardTitle : "Create your account"}
          </h2>
        </div>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-ink-muted">
        {mode === "login"
          ? role.cardSubtitle
          : "Public accounts are available to citizens. Join the network and help protect what matters."}
      </p>
      <div className="mt-6">
        {mode === "login" ? (
          <LoginForm role={role} />
        ) : (
          <RegisterForm onSwitchToLogin={() => onModeChange("login")} />
        )}
      </div>
    </section>
  );
}
