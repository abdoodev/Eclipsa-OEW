import { cn } from "@/lib/cn";
import type { HeadlineScale, RoleDefinition } from "@/lib/roles";

const scaleClasses: Record<HeadlineScale, string> = {
  lead: "text-[clamp(1.75rem,3.4vw,2.75rem)] leading-[0.95]",
  display: "text-[clamp(2.5rem,5.8vw,4.75rem)] leading-[0.88]",
  support: "text-[clamp(1.75rem,4.2vw,3.25rem)] leading-[0.95]",
};

type AuthHeadlineProps = {
  role: RoleDefinition;
  className?: string;
};

export function AuthHeadline({ role, className }: AuthHeadlineProps) {
  return (
    <div
      key={role.id}
      className={cn("animate-rise text-balance", className)}
    >
      <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-accent">
        Orbital Earth-Watch
      </p>
      <h1 className="mt-4 font-black tracking-[-0.055em] text-on-upper">
        {role.headline.map((line) => (
          <span
            key={line.text}
            className={cn(
              "block",
              scaleClasses[line.scale],
              line.scale === "display" && "text-accent",
            )}
          >
            {line.text}
          </span>
        ))}
      </h1>
    </div>
  );
}
