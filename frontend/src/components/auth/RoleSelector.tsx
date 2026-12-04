"use client";

import { cn } from "@/lib/cn";
import type { RoleDefinition, RoleId } from "@/lib/roles";

type RoleSelectorProps = {
  roles: RoleDefinition[];
  activeRoleId: RoleId;
  onSelect: (roleId: RoleId) => void;
};

export function RoleSelector({
  roles,
  activeRoleId,
  onSelect,
}: RoleSelectorProps) {
  return (
    <div
      role="group"
      aria-label="Role selection"
      className="flex w-max items-start justify-center gap-5 sm:gap-7"
    >
      {roles.map((role) => {
        const Icon = role.icon;
        const isActive = role.id === activeRoleId;

        return (
          <div
            key={role.id}
            className="group relative flex flex-col items-center"
          >
            <button
              type="button"
              onClick={() => onSelect(role.id)}
              aria-pressed={isActive}
              aria-label={`${role.label} access`}
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-full outline-none transition duration-200",
                "focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:ring-offset-4 focus-visible:ring-offset-lower",
                isActive
                  ? "text-role-active"
                  : "text-role hover:scale-105 hover:text-ink",
              )}
            >
              <Icon
                size={23}
                strokeWidth={isActive ? 2.4 : 1.9}
                aria-hidden="true"
              />
            </button>
            <span
              aria-hidden="true"
              className={cn(
                "mt-1.5 h-0.5 rounded-full bg-role-active transition-all duration-200",
                isActive ? "w-4 opacity-100" : "w-0 opacity-0",
              )}
            />
            <span
              role="tooltip"
              className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md bg-tooltip px-2.5 py-1 text-[11px] font-semibold text-tooltip-text opacity-0 shadow-lg transition duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
            >
              {role.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
