"use client";

import { Mail } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { PasswordField } from "@/components/ui/PasswordField";
import { TextField } from "@/components/ui/TextField";

type RegisterFormProps = {
  onSwitchToLogin: () => void;
};

export function RegisterForm({ onSwitchToLogin }: RegisterFormProps) {
  const [submitting, setSubmitting] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);

    if (password.length < 12) {
      setError("Use at least 12 characters for your password.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setError(null);
    setSubmitting(true);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000"}/api/v1/auth/register`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: form.get("email"),
            password,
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
            : "Account registration failed.";
        setError(detail);
        return;
      }
      const message =
        typeof result === "object" &&
        result !== null &&
        "message" in result &&
        typeof result.message === "string"
          ? result.message
          : "Registration is awaiting email verification.";
      setStatus(message);
    } catch {
      setError("Could not reach the Eclipsa API. Make sure the backend is running.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <TextField
        id="register-email"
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
        id="register-password"
        name="password"
        label="Password"
        placeholder="12+ characters"
        autoComplete="new-password"
        minLength={12}
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
          setError(null);
          setStatus(null);
        }}
        required
      />
      <PasswordField
        id="register-confirm-password"
        name="confirmPassword"
        label="Confirm password"
        placeholder="Repeat password"
        autoComplete="new-password"
        minLength={12}
        value={confirmPassword}
        onChange={(event) => {
          setConfirmPassword(event.target.value);
          setError(null);
          setStatus(null);
        }}
        required
      />
      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-red-400/20 bg-red-500/5 px-3 py-2 text-xs font-medium text-red-500"
        >
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={submitting}>
        {submitting ? "Creating account..." : "Create account"}
      </Button>
      <p className="pt-1 text-center text-sm text-ink-muted">
        Already have an account?{" "}
        <button
          type="button"
          onClick={onSwitchToLogin}
          className="font-semibold text-ink underline-offset-4 transition hover:underline focus-visible:outline-none focus-visible:underline"
        >
          Sign in
        </button>
      </p>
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
