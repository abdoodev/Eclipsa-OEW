"use client";

import dynamic from "next/dynamic";
import AppShell from "@/components/shared/AppShell";

const IncidentOperationsView = dynamic(
  () => import("@/components/maps/IncidentOperationsView"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center bg-slate-950 text-sm text-slate-400">
        Loading the OEW operational dashboard…
      </div>
    ),
  }
);

export default function HomePage() {
  return (
    <AppShell fullBleed operatorMode>
      <IncidentOperationsView />
    </AppShell>
  );
}
