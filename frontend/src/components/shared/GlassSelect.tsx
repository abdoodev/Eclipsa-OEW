"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export interface GlassSelectOption {
  value: string | number;
  label: string;
  disabled?: boolean;
}

interface GlassSelectProps {
  value: string | number;
  onChange: (value: string) => void;
  options: GlassSelectOption[];
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  menuClassName?: string;
  variant?: "field" | "pill" | "compact";
  "aria-label"?: string;
  title?: string;
  id?: string;
}

interface MenuCoords {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
  maxHeight: number;
}

export default function GlassSelect({
  value,
  onChange,
  options,
  disabled = false,
  placeholder = "Select option...",
  className = "",
  menuClassName = "",
  variant = "field",
  "aria-label": ariaLabel,
  title,
  id,
}: GlassSelectProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const [activeIdx, setActiveIdx] = useState<number>(-1);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  useEffect(() => {
    setMounted(true);
  }, []);

  const strValue = String(value ?? "");
  const selectedIndex = useMemo(
    () => options.findIndex((o) => String(o.value) === strValue),
    [options, strValue]
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const updateCoords = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const minW = Math.max(rect.width, 160);
    const clampedLeft = Math.max(
      8,
      Math.min(rect.left, window.innerWidth - Math.min(minW, window.innerWidth - 16) - 8)
    );
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;

    if (openUpward) {
      setCoords({
        bottom: window.innerHeight - rect.top + 6,
        left: clampedLeft,
        minWidth: minW,
        maxHeight: Math.max(120, Math.min(260, spaceAbove)),
      });
    } else {
      setCoords({
        top: rect.bottom + 6,
        left: clampedLeft,
        minWidth: minW,
        maxHeight: Math.max(120, Math.min(260, spaceBelow)),
      });
    }
  };

  useEffect(() => {
    if (!open) return;
    updateCoords();
    setActiveIdx(selectedIndex >= 0 ? selectedIndex : 0);

    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Tab") {
        setOpen(false);
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIdx((prev) => {
          for (let i = prev + 1; i < options.length; i++) {
            if (!options[i].disabled) return i;
          }
          return prev;
        });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIdx((prev) => {
          for (let i = prev - 1; i >= 0; i--) {
            if (!options[i].disabled) return i;
          }
          return prev;
        });
      } else if (e.key === "Enter" && activeIdx >= 0 && options[activeIdx] && !options[activeIdx].disabled) {
        e.preventDefault();
        onChange(String(options[activeIdx].value));
        setOpen(false);
      }
    };

    const onReposition = () => updateCoords();
    window.addEventListener("mousedown", onDocMouseDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onReposition);
    window.addEventListener("scroll", onReposition, true);
    return () => {
      window.removeEventListener("mousedown", onDocMouseDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open, options, selectedIndex, activeIdx, onChange]);

  const variantClasses =
    variant === "pill"
      ? "rounded-full oew-glass-pill px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
      : variant === "compact"
      ? "rounded-lg oew-glass-input px-2.5 py-1.5 text-[11px] font-medium text-slate-800 dark:text-slate-100"
      : "rounded-lg oew-glass-input px-3 py-2 text-xs text-slate-900 dark:text-slate-100";

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        title={title}
        onClick={() => {
          if (!disabled) setOpen((v) => !v);
        }}
        className={`inline-flex items-center justify-between gap-2 text-left transition focus:outline-none focus:ring-2 focus:ring-slate-400/50 dark:focus:ring-white/25 disabled:cursor-not-allowed disabled:opacity-50 ${variantClasses} ${className}`}
      >
        <span className="truncate">{selectedOption ? selectedOption.label : placeholder}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {mounted &&
        open &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            style={{
              position: "fixed",
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              minWidth: coords.minWidth,
              maxWidth: "calc(100vw - 16px)",
              maxHeight: coords.maxHeight,
              zIndex: 9999,
            }}
            className={`oew-glass-popover rounded-xl p-1.5 overflow-y-auto oew-no-scrollbar ${menuClassName}`}
          >
            {options.length === 0 ? (
              <div className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                No options available
              </div>
            ) : (
              options.map((opt, idx) => {
                const isSelected = String(opt.value) === strValue;
                const isActive = idx === activeIdx;
                return (
                  <button
                    key={`${String(opt.value)}-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => {
                      if (opt.disabled) return;
                      onChange(String(opt.value));
                      setOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                      opt.disabled
                        ? "opacity-45 cursor-not-allowed text-slate-400 dark:text-slate-500"
                        : isSelected
                        ? "bg-[#13161f] text-white font-semibold dark:bg-white dark:text-[#0b0d14] shadow-sm"
                        : isActive
                        ? "bg-slate-900/[0.07] text-slate-900 dark:bg-white/15 dark:text-white"
                        : "text-slate-800 hover:bg-slate-900/[0.06] dark:text-slate-100 dark:hover:bg-white/10"
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </>
  );
}
