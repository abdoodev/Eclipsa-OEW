"use client";

import { useEffect, useState } from "react";
import AppShell from "@/components/shared/AppShell";
import { oewApi } from "@/lib/api";
import { useRequireRole } from "@/lib/auth";

export default function ProfilePage() {
  const { user, authorized } = useRequireRole(["ADMIN", "EMERGENCY_TEAM", "CITIZEN"]);
  const [fullName, setFullName] = useState("");
  const [preferredRegion, setPreferredRegion] = useState("");
  const [phone, setPhone] = useState("");
  const [curPwd, setCurPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name);
      setPreferredRegion(user.preferred_region ?? "");
      setPhone(user.phone ?? "");
    }
  }, [user]);

  if (!authorized || !user) return null;

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await oewApi.updateMe({
        full_name: fullName,
        preferred_region: preferredRegion,
        phone,
      });
      setMsg("Profile updated.");
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Failed to update profile");
    }
  };

  const changePwd = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await oewApi.changePassword(curPwd, newPwd);
      setCurPwd("");
      setNewPwd("");
      setMsg("Password updated.");
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Failed to change password");
    }
  };

  return (
    <AppShell>
      <div className="max-w-2xl space-y-6">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Account Profile &amp; Security
        </h1>

        {msg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-800 dark:text-emerald-200">
            {msg}
          </div>
        )}
        {err && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-200">
            {err}
          </div>
        )}

        <form
          onSubmit={saveProfile}
          className="oew-glass-card rounded-2xl p-5 space-y-4 text-sm"
        >
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">{user.email}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Role: {user.role} {user.team_code ? `• Team ${user.team_code}` : ""}
              </div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400">Full Name</label>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full mt-1 oew-glass-sub rounded-xl px-3 py-2 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400">
                Preferred Region
              </label>
              <input
                value={preferredRegion}
                onChange={(e) => setPreferredRegion(e.target.value)}
                className="w-full mt-1 oew-glass-sub rounded-xl px-3 py-2 text-slate-900 dark:text-white"
              />
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-600 dark:text-slate-400">Phone</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full mt-1 oew-glass-sub rounded-xl px-3 py-2 text-slate-900 dark:text-white"
            />
          </div>
          <button className="px-4 py-2 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 hover:opacity-90 text-xs font-semibold">
            Save Profile
          </button>
        </form>

        <form
          onSubmit={changePwd}
          className="oew-glass-card rounded-2xl p-5 space-y-4 text-sm"
        >
          <h2 className="font-semibold text-slate-900 dark:text-white">Change Password</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400">
                Current Password
              </label>
              <input
                type="password"
                required
                value={curPwd}
                onChange={(e) => setCurPwd(e.target.value)}
                className="w-full mt-1 oew-glass-sub rounded-xl px-3 py-2 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="text-xs text-slate-600 dark:text-slate-400">
                New Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                className="w-full mt-1 oew-glass-sub rounded-xl px-3 py-2 text-slate-900 dark:text-white"
              />
            </div>
          </div>
          <button className="px-4 py-2 rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950 hover:opacity-90 text-xs font-semibold">
            Update Password
          </button>
        </form>
      </div>
    </AppShell>
  );
}
