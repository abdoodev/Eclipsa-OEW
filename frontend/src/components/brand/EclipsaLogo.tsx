"use client";

import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/cn";

type EclipsaLogoProps = {
  className?: string;
  priority?: boolean;
};

export function EclipsaLogo({ className, priority }: EclipsaLogoProps) {
  const [logoState, setLogoState] = useState<"loading" | "ready" | "missing">(
    "loading",
  );

  return (
    <div
      className={cn(
        "relative flex h-10 w-[154px] items-center",
        className,
      )}
    >
      {logoState !== "ready" ? (
        <span className="text-[17px] font-black uppercase tracking-[0.28em] text-on-upper">
          Eclipsa
        </span>
      ) : null}
      {logoState !== "missing" ? (
        <Image
          src="/eclipsa-logo.png"
          alt="Eclipsa"
          width={154}
          height={40}
          priority={priority}
          onLoad={() => setLogoState("ready")}
          onError={() => setLogoState("missing")}
          className={cn(
            "absolute inset-0 h-full w-full object-contain object-left transition-opacity duration-300",
            logoState === "ready" ? "opacity-100" : "opacity-0",
          )}
        />
      ) : null}
    </div>
  );
}
