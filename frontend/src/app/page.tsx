"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Satellite } from "lucide-react";
import { roleHomePath, useAuth } from "@/lib/auth";

export default function HomeRedirectPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
    } else {
      router.replace(roleHomePath(user.role));
    }
  }, [user, loading, router]);

  return (
    <div className="min-h-screen bg-obsidian flex flex-col items-center justify-center gap-3 text-gray-300">
      <div className="w-12 h-12 rounded-xl bg-orange-500/20 border border-orange-400/40 flex items-center justify-center">
        <Satellite className="w-6 h-6 text-orange-400 animate-pulse" />
      </div>
      <div className="text-sm font-medium">Loading ECLIPSA &bull; Orbital Earth-Watch...</div>
    </div>
  );
}
