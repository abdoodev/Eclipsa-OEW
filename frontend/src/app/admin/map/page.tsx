"use client";

import dynamic from "next/dynamic";
import AppShell from "@/components/shared/AppShell";
import { useRequireRole } from "@/lib/auth";

const AdminOperationsView = dynamic(
  () => import("@/components/maps/AdminOperationsView"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center bg-slate-950 text-xs text-slate-400">
        Loading Admin Radar Operations Center…
      </div>
    ),
  }
);

export default function AdminMapPage() {
  const { loading, authorized } = useRequireRole(["ADMIN"]);
  if (loading || !authorized) {
    return (
      <div className="flex h-screen items-center justify-center bg-slate-950 text-sm text-slate-400">
        Checking Admin authorization…
      </div>
    );
  }
  return (
    <AppShell fullBleed>
      <AdminOperationsView />
    </AppShell>
  );
}
