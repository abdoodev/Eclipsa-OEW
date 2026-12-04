"use client";

import type { InputHTMLAttributes, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & {
  id: string;
  label: string;
  icon: LucideIcon;
  trailing?: ReactNode;
  hint?: string;
  error?: string;
};

export function TextField({
  id,
  label,
  icon: Icon,
  trailing,
  hint,
  error,
  className,
  ...props
}: TextFieldProps) {
  const descriptionId = hint || error ? `${id}-description` : undefined;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-[11px] font-bold uppercase tracking-[0.14em] text-ink-muted"
      >
        {label}
      </label>
      <div className="relative">
        <Icon
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
          aria-hidden="true"
        />
        <input
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={descriptionId}
          className={cn(
            "h-12 w-full rounded-xl border border-field-border bg-field pl-10 text-sm font-medium text-ink outline-none transition placeholder:text-ink-muted/55 focus:border-accent-strong focus:ring-4 focus:ring-accent-strong/10",
            trailing ? "pr-12" : "pr-3.5",
            error && "border-red-400 focus:border-red-400 focus:ring-red-400/10",
            className,
          )}
          {...props}
        />
        {trailing ? (
          <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
            {trailing}
          </div>
        ) : null}
      </div>
      {error ? (
        <p id={descriptionId} className="text-[11px] font-medium text-red-500">
          {error}
        </p>
      ) : hint ? (
        <p id={descriptionId} className="text-[11px] text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
