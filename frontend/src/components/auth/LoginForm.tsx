"use client";

import { ArrowRight, Mail } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { PasswordField } from "@/components/ui/PasswordField";
import { TextField } from "@/components/ui/TextField";
import type { RoleDefinition } from "@/lib/roles";

type LoginFormProps = {
  role: RoleDefinition;
};

export function LoginForm({ role }: LoginFormProps) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submitting) {
      return;
    }

    setSubmitting(true);
    setStatus(null);

    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000"}/api/v1/auth/login`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: form.get("email"),
            password: form.get("password"),
            role: role.id,
          }),
        },
      );
      const result: unknown = await response.json();
      if (!response.ok) {
        const detail =
          typeof result === "object" &&
          result !== null &&
          "detail" in result &&
          typeof result.detail === "string"
            ? result.detail
            : "Sign-in failed. Check your details.";
        setStatus(detail);
        return;
      }
      if (
        typeof result !== "object" ||
        result === null ||
        !("access_token" in result) ||
        typeof result.access_token !== "string" ||
        !("user" in result) ||
        typeof result.user !== "object" ||
        result.user === null ||
        !("email" in result.user) ||
        typeof result.user.email !== "string"
      ) {
        setStatus("The API returned an unexpected sign-in response.");
        return;
      }
      sessionStorage.setItem("eclipsa_access_token", result.access_token);
      router.replace(role.dashboardPath);
    } catch {
      setStatus("Could not reach the Eclipsa API. Make sure the backend is running.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <TextField
        id="login-email"
        name="email"
        label="Email address"
        type="email"
        icon={Mail}
        placeholder="you@eclipsa.org"
        autoComplete="email"
        spellCheck={false}
        required
      />
      <PasswordField
        id="login-password"
        name="password"
        label="Password"
        placeholder="Enter password"
        autoComplete="current-password"
        required
      />
      <Button type="submit" disabled={submitting}>
        {submitting ? "Signing in..." : "Sign in"}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Button>
      {status ? (
        <p
          role="status"
          aria-live="polite"
          className="rounded-xl border border-accent-strong/20 bg-accent-strong/5 px-3 py-2 text-center text-xs font-medium leading-relaxed text-ink-muted"
        >
          {status}
        </p>
      ) : null}
    </form>
  );
}
