"use client";

import { useState } from "react";
import { EclipsaLogo } from "@/components/brand/EclipsaLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { cn } from "@/lib/cn";
import { ROLES, type AuthMode, type RoleId } from "@/lib/roles";
import { AuthCard } from "./AuthCard";
import { AuthHeadline } from "./AuthHeadline";
import { RoleSelector } from "./RoleSelector";

export function AuthExperience() {
  const [activeRoleId, setActiveRoleId] = useState<RoleId>("citizen");
  const [mode, setMode] = useState<AuthMode>("login");
  const activeRole =
    ROLES.find((role) => role.id === activeRoleId) ?? ROLES[0];
  const effectiveMode = activeRole.canRegister ? mode : "login";

  function handleRoleSelect(roleId: RoleId) {
    setActiveRoleId(roleId);
    setMode("login");
  }

  return (
    <div className="page-backdrop relative min-h-screen overflow-x-hidden">
      <ThemeToggle />
      <main className="relative z-10 flex min-h-screen items-center justify-center px-4 py-8 sm:px-6 sm:py-10 lg:px-10 lg:py-4">
        <section
          className={cn(
            "relative w-full max-w-[1180px] overflow-hidden rounded-[2rem] border border-shell-border bg-lower shadow-[var(--shell-shadow)] transition-[min-height] duration-500 sm:rounded-[2.5rem]",
            effectiveMode === "register"
              ? "min-h-[1260px] max-[359px]:min-h-[1380px] lg:min-h-[min(860px,calc(100svh_-_2rem))]"
              : "min-h-[1040px] max-[379px]:min-h-[1140px] lg:min-h-[min(760px,calc(100svh_-_2rem))]",
          )}
        >
          <div className="absolute inset-x-0 top-0 h-1/2 bg-upper" />
          <div className="auth-upper-glow pointer-events-none absolute inset-x-0 top-0 h-1/2 overflow-hidden">
            <div className="absolute -left-24 top-10 h-72 w-72 rounded-full border border-white/10" />
            <div className="absolute left-16 top-28 h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_24px_8px_rgba(125,211,252,0.35)]" />
            <div className="absolute left-1/3 top-0 h-px w-64 bg-gradient-to-r from-transparent via-white/20 to-transparent" />
          </div>

          <div className="relative z-10 px-6 pb-10 pt-8 sm:px-10 lg:absolute lg:inset-y-0 lg:left-0 lg:w-1/2 lg:px-14 lg:py-0">
            <div className="lg:grid lg:h-full lg:grid-rows-2">
              <div className="lg:flex lg:flex-col lg:justify-between lg:py-6">
                <EclipsaLogo priority />
                <AuthHeadline role={activeRole} className="mt-10 lg:mt-0" />
              </div>
              <div className="hidden lg:flex lg:flex-col lg:justify-start lg:pt-8">
                <p className="max-w-md text-[15px] leading-7 text-ink/80">
                  {activeRole.description}
                </p>
                <p className="mt-6 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-ink-muted">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-accent-strong"
                    aria-hidden="true"
                  />
                  {activeRole.meta}
                </p>
              </div>
            </div>
          </div>

          <div className="absolute left-1/2 top-1/2 z-20 w-[calc(100%-2rem)] max-w-[420px] -translate-x-1/2 -translate-y-1/2 sm:w-[calc(100%-3rem)] lg:left-auto lg:right-6 lg:w-[420px] lg:translate-x-0 xl:right-[8%]">
            <AuthCard
              key={`${activeRole.id}-${effectiveMode}`}
              role={activeRole}
              mode={effectiveMode}
              onModeChange={setMode}
            />
            <div className="absolute left-1/2 top-full mt-3.5 -translate-x-1/2">
              <RoleSelector
                roles={ROLES}
                activeRoleId={activeRole.id}
                onSelect={handleRoleSelect}
              />
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
