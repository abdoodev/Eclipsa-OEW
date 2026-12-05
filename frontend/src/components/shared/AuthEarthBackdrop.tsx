"use client";

export function BrandCrest({ className = "w-11 h-11" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      {/* Tilted orbital ellipse */}
      <ellipse
        cx="32"
        cy="34"
        rx="24"
        ry="9"
        transform="rotate(-18 32 34)"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeOpacity="0.85"
      />
      {/* Orbiting satellite icons */}
      <g transform="translate(49 20) rotate(25)" stroke="currentColor" strokeWidth="1.5">
        <rect x="-2.5" y="-2.5" width="5" height="5" rx="1" fill="currentColor" />
        <line x1="-8" y1="0" x2="-3" y2="0" />
        <line x1="3" y1="0" x2="8" y2="0" />
      </g>
      <g transform="translate(13 43) rotate(25)" stroke="currentColor" strokeWidth="1.5">
        <rect x="-2" y="-2" width="4" height="4" rx="0.8" fill="currentColor" />
        <line x1="-6" y1="0" x2="-2.5" y2="0" />
        <line x1="2.5" y1="0" x2="6" y2="0" />
      </g>
      {/* Globe silhouette + Flame core */}
      <circle
        cx="32"
        cy="34"
        r="15"
        stroke="currentColor"
        strokeWidth="1.8"
        fill="currentColor"
        fillOpacity="0.08"
      />
      <path
        d="M32.8 21.5c.8 4.4-2.1 6.7-3.4 8.7-1.1 1.7-.7 3.7.7 4.7-.9-2.2.8-3.9 2.3-5.2 2.4 2.1 4.1 5 3.6 8.3-.5 3.2-3.2 5.5-6.4 5.5-3.9 0-6.8-3-6.6-7.1.2-3.5 2.5-6.3 5-8.9 1.9-1.9 3.6-3.7 4.8-6z"
        fill="currentColor"
      />
    </svg>
  );
}

export default function AuthEarthBackdrop({ subtle = false }: { subtle?: boolean }) {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none">
      {/* Neutral silver-mist light mode / deep obsidian galaxy dark mode */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_48%,#f6f7f9_0%,#dfe3e8_48%,#c7cdd6_100%)] dark:bg-[radial-gradient(circle_at_50%_48%,#1b1e29_0%,#0c0e15_55%,#05060a_100%)]" />

      {/* Subtle galaxy star specks in dark mode */}
      <div
        className="hidden dark:block absolute inset-0 opacity-70"
        style={{
          backgroundImage:
            "radial-gradient(1.5px 1.5px at 15% 20%, #fff 50%, transparent 100%), radial-gradient(1px 1px at 82% 28%, #e5e7eb 50%, transparent 100%), radial-gradient(1.2px 1.2px at 24% 78%, #fff 50%, transparent 100%), radial-gradient(1px 1px at 74% 80%, #d1d5db 50%, transparent 100%), radial-gradient(1.5px 1.5px at 45% 10%, #fff 50%, transparent 100%)",
        }}
      />

      {/* Centered Compact Low-Blue Earth Sphere + Clear Light-Gray Surrounding Circles */}
      <svg
        viewBox="0 0 1200 800"
        className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[1040px] max-w-none h-auto ${
          subtle ? "opacity-45 dark:opacity-55" : "opacity-95"
        }`}
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="earthSphere" cx="44%" cy="38%" r="54%">
            <stop offset="0%" stopColor="#f3f4f6" stopOpacity="0.96" />
            <stop offset="48%" stopColor="#adb5c0" stopOpacity="0.9" />
            <stop offset="82%" stopColor="#68707d" stopOpacity="0.93" />
            <stop offset="100%" stopColor="#3f4652" stopOpacity="0.97" />
          </radialGradient>
          <radialGradient id="earthRim" cx="50%" cy="50%" r="52%">
            <stop offset="76%" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="93%" stopColor="#e2e8f0" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="emberGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fb923c" stopOpacity="0.95" />
            <stop offset="45%" stopColor="#ea580c" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#ea580c" stopOpacity="0" />
          </radialGradient>
          <clipPath id="earthClip">
            <circle cx="600" cy="400" r="215" />
          </clipPath>
        </defs>

        {/* Outer soft rim */}
        <circle cx="600" cy="400" r="236" fill="url(#earthRim)" />

        {/* Surrounding concentric & orbital circles — crisp light gray */}
        <circle
          cx="600"
          cy="400"
          r="268"
          fill="none"
          stroke="currentColor"
          className="text-slate-400/80 dark:text-slate-300/50"
          strokeWidth="1.5"
        />
        <ellipse
          cx="600"
          cy="400"
          rx="420"
          ry="140"
          transform="rotate(-14 600 400)"
          fill="none"
          stroke="currentColor"
          className="text-slate-400/90 dark:text-slate-300/60"
          strokeWidth="1.75"
        />
        <ellipse
          cx="600"
          cy="400"
          rx="365"
          ry="190"
          transform="rotate(22 600 400)"
          fill="none"
          stroke="currentColor"
          className="text-slate-400/80 dark:text-slate-300/50"
          strokeWidth="1.5"
          strokeDasharray="6 6"
        />

        {/* Reduced Main Globe Circle (r=215) */}
        <circle cx="600" cy="400" r="215" fill="url(#earthSphere)" />

        {/* Continent silhouettes & graticule scaled inside reduced globe */}
        <g clipPath="url(#earthClip)">
          <ellipse
            cx="600"
            cy="400"
            rx="215"
            ry="78"
            fill="none"
            stroke="#cbd5e1"
            strokeOpacity="0.28"
            strokeWidth="1.1"
          />
          <ellipse
            cx="600"
            cy="400"
            rx="110"
            ry="215"
            fill="none"
            stroke="#cbd5e1"
            strokeOpacity="0.25"
            strokeWidth="1.1"
          />
          <path
            d="M463 281c25-15 60-14 78 4 12 12 4 32-16 40-14 6-31 2-40 12-11 11-1 32-20 40-16 7-37-7-40-25-4-21 16-54 38-71z"
            fill="#525864"
            fillOpacity="0.58"
          />
          <path
            d="M573 299c37-21 90-19 128 5 21 13 39 37 32 62-7 23-37 26-58 39-21 12-26 42-49 51-21 8-46-9-58-28-14-21-25-54-16-81 5-16 7-39 21-48z"
            fill="#4b525e"
            fillOpacity="0.62"
          />
          <path
            d="M560 413c32-12 72-5 93 21 19 25 14 67-4 93-16 23-47 33-72 23-23-11-33-40-37-68-4-25 0-61 20-69z"
            fill="#565d6b"
            fillOpacity="0.55"
          />
          {/* Cloud wisps */}
          <path
            d="M432 347c48-20 106 11 162-7 48-15 97 7 140 23"
            fill="none"
            stroke="#ffffff"
            strokeOpacity="0.34"
            strokeWidth="19"
            strokeLinecap="round"
          />
          <path
            d="M476 466c40-12 84 14 130 4 37-9 76 11 107 20"
            fill="none"
            stroke="#ffffff"
            strokeOpacity="0.26"
            strokeWidth="16"
            strokeLinecap="round"
          />
          {/* Wildfire hotspot ember glows */}
          <circle cx="451" cy="392" r="22" fill="url(#emberGlow)" />
          <circle cx="451" cy="392" r="3.5" fill="#fed7aa" />
          <circle cx="710" cy="369" r="25" fill="url(#emberGlow)" />
          <circle cx="710" cy="369" r="4" fill="#fed7aa" />
          <circle cx="662" cy="431" r="20" fill="url(#emberGlow)" />
          <circle cx="662" cy="431" r="3.2" fill="#fed7aa" />
          <circle cx="587" cy="343" r="16" fill="url(#emberGlow)" />
          <circle cx="587" cy="343" r="2.8" fill="#fed7aa" />
        </g>

        {/* Satellite icons on light-gray orbital rings */}
        <g
          transform="translate(888 242) rotate(32)"
          stroke="currentColor"
          className="text-slate-500 dark:text-slate-300"
          strokeWidth="1.6"
          fill="none"
        >
          <rect x="-8" y="-10" width="16" height="20" rx="2" fill="currentColor" fillOpacity="0.25" />
          <rect x="-32" y="-6" width="20" height="12" rx="1" />
          <rect x="12" y="-6" width="20" height="12" rx="1" />
          <line x1="-12" y1="0" x2="-8" y2="0" />
          <line x1="8" y1="0" x2="12" y2="0" />
        </g>
        <g
          transform="translate(275 495) rotate(-24)"
          stroke="currentColor"
          className="text-slate-500 dark:text-slate-300"
          strokeWidth="1.5"
          fill="none"
        >
          <rect x="-7" y="-8" width="14" height="16" rx="2" fill="currentColor" fillOpacity="0.25" />
          <rect x="-28" y="-5" width="17" height="10" rx="1" />
          <rect x="11" y="-5" width="17" height="10" rx="1" />
        </g>
        <g
          transform="translate(290 265) rotate(22)"
          stroke="currentColor"
          className="text-slate-500 dark:text-slate-300"
          strokeWidth="1.4"
          fill="none"
        >
          <rect x="-6" y="-7" width="12" height="14" rx="2" fill="currentColor" fillOpacity="0.2" />
          <rect x="-24" y="-4" width="15" height="8" rx="1" />
          <rect x="9" y="-4" width="15" height="8" rx="1" />
        </g>
        <g
          transform="translate(865 550) rotate(-32)"
          stroke="currentColor"
          className="text-slate-500 dark:text-slate-300"
          strokeWidth="1.4"
          fill="none"
        >
          <rect x="-6" y="-7" width="12" height="14" rx="2" fill="currentColor" fillOpacity="0.2" />
          <rect x="-24" y="-4" width="15" height="8" rx="1" />
          <rect x="9" y="-4" width="15" height="8" rx="1" />
        </g>

        {/* Light-gray orbital beacon nodes */}
        <circle cx="628" cy="132" r="3.5" className="fill-slate-400 dark:fill-slate-300" />
        <circle cx="945" cy="390" r="3.5" className="fill-slate-400 dark:fill-slate-300" />
        <circle cx="245" cy="378" r="3.5" className="fill-slate-400 dark:fill-slate-300" />
      </svg>
    </div>
  );
}
