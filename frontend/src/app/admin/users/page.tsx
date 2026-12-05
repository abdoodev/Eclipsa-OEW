"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { Filter, RefreshCw, Search, Shield, UserPlus, Users } from "lucide-react";
import AppShell from "@/components/shared/AppShell";
import GlassSelect from "@/components/shared/GlassSelect";
import { useRequireRole } from "@/lib/auth";
import { oewApi } from "@/lib/api";
import type { EmergencyTeam, UserProfile } from "@/types/oew";

type DirectoryTab = "users" | "teams" | "permissions" | "analytics";

function formatRoleLabel(user: UserProfile): string {
  if (user.role === "ADMIN") return "Admin";
  if (user.role === "EMERGENCY_TEAM") return user.is_leader ? "Leader" : "Rescue Team";
  if (user.role === "CITIZEN") return "Citizen";
  return user.role;
}

export default function AdminUsersPage() {
  const { loading: authLoading, authorized } = useRequireRole(["ADMIN"]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [teams, setTeams] = useState<EmergencyTeam[]>([]);

  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("EMERGENCY_TEAM");
  const [assignedRegion, setAssignedRegion] = useState("");
  const [teamId, setTeamId] = useState<string>("");
  const [isLeader, setIsLeader] = useState(false);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<DirectoryTab>("users");
  const [searchQuery, setSearchQuery] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [roleFilter, setRoleFilter] = useState<"ALL" | "ADMIN" | "LEADER" | "EMERGENCY_TEAM" | "CITIZEN">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "SUSPENDED">("ALL");

  const citizenUsers = useMemo(() => users.filter((u) => u.role === "CITIZEN"), [users]);
  const rescueTeamUsers = useMemo(() => users.filter((u) => u.role === "EMERGENCY_TEAM"), [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter === "LEADER" && !(u.role === "EMERGENCY_TEAM" && u.is_leader)) return false;
      if (roleFilter === "ADMIN" && u.role !== "ADMIN") return false;
      if (roleFilter === "EMERGENCY_TEAM" && u.role !== "EMERGENCY_TEAM") return false;
      if (roleFilter === "CITIZEN" && u.role !== "CITIZEN") return false;
      if (statusFilter === "ACTIVE" && !u.is_active) return false;
      if (statusFilter === "SUSPENDED" && u.is_active) return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        formatRoleLabel(u).toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, roleFilter, statusFilter]);

  const loadAll = async () => {
    try {
      const [u, t] = await Promise.all([oewApi.adminUsers(), oewApi.teams()]);
      setUsers(u);
      setTeams(t);
      if (!teamId && t.length > 0) setTeamId(String(t[0].id));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users.");
    }
  };

  useEffect(() => {
    if (authorized) {
      const frame = requestAnimationFrame(() => void loadAll());
      return () => cancelAnimationFrame(frame);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorized]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await oewApi.adminCreateUser({
        email,
        full_name: fullName,
        password,
        role,
        assigned_region: assignedRegion || undefined,
        team_id: role === "EMERGENCY_TEAM" && teamId ? Number(teamId) : null,
        is_leader: role === "EMERGENCY_TEAM" ? isLeader : false,
      });
      setEmail("");
      setFullName("");
      setPassword("");
      setIsLeader(false);
      setFeedback("User account provisioned.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create user.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (user: UserProfile) => {
    setBusy(true);
    try {
      await oewApi.adminUpdateUser(user.id, { is_active: !user.is_active });
      setFeedback(`Updated active state for ${user.email}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update user.");
    } finally {
      setBusy(false);
    }
  };

  if (authLoading || !authorized) {
    return (
      <div className="flex h-screen items-center justify-center oew-canvas-bg text-sm text-slate-500 dark:text-slate-400">
        Checking Admin authorization…
      </div>
    );
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-sky-600 dark:text-sky-400">
              Role & Team Provisioning
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">User Management</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Emergency Team and Admin accounts are created exclusively by Administrators.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="flex items-center gap-1.5 rounded-full oew-glass-pill px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {feedback && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
            {feedback}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-800 dark:text-red-200">
            {error}
          </div>
        )}

        <div className="grid items-start gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreate}
            className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-4 space-y-3"
          >
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <UserPlus className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              Provision Account
            </h2>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Initial Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Role</label>
              <GlassSelect
                value={role}
                onChange={setRole}
                aria-label="Role"
                className="w-full"
                options={[
                  { value: "EMERGENCY_TEAM", label: "EMERGENCY_TEAM" },
                  { value: "ADMIN", label: "ADMIN" },
                ]}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Assigned Region</label>
              <input
                type="text"
                value={assignedRegion}
                onChange={(e) => setAssignedRegion(e.target.value)}
                placeholder="Kabylie / North-East"
                className="w-full rounded-lg border border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5 px-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
            {role === "EMERGENCY_TEAM" && (
              <>
                <div>
                  <label className="mb-1 block text-xs text-slate-500 dark:text-slate-400">Emergency Team</label>
                  <GlassSelect
                    value={teamId}
                    onChange={setTeamId}
                    aria-label="Emergency Team"
                    className="w-full"
                    options={[
                      { value: "", label: "Unassigned" },
                      ...teams.map((t) => ({
                        value: String(t.id),
                        label: `${t.team_code} — ${t.name}`,
                      })),
                    ]}
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={isLeader}
                    onChange={(e) => setIsLeader(e.target.checked)}
                    className="rounded border-slate-200 dark:border-white/15 bg-white/85 dark:bg-white/5"
                  />
                  Team Leader (can progress intervention statuses)
                </label>
              </>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-slate-900 dark:bg-white px-3 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50"
            >
              Create Account
            </button>
          </form>

          <div className="lg:col-span-2 space-y-5">
            {/* Top 2 Count Boxes: Citizens Users & Rescue Team Users */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Citizens Users
                  </span>
                  <Users className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                </div>
                <div className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">
                  {citizenUsers.length}
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {citizenUsers.filter((u) => u.is_active).length} active accounts
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Rescue Team Users
                  </span>
                  <Shield className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="mt-2 text-3xl font-bold text-slate-900 dark:text-white">
                  {rescueTeamUsers.length}
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {rescueTeamUsers.filter((u) => u.is_leader).length} team leaders ·{" "}
                  {rescueTeamUsers.filter((u) => u.is_active).length} active
                </p>
              </div>
            </div>

            {/* Tabbed Users / Teams / Permissions / Analytics Directory */}
            <section className="rounded-xl border border-slate-200/80 dark:border-white/10 oew-glass-card p-5">
              <div className="mb-4 flex flex-wrap items-center gap-6">
                {(
                  [
                    { id: "users", label: "Users" },
                    { id: "teams", label: "Teams" },
                    { id: "permissions", label: "Permissions" },
                    { id: "analytics", label: "Analytics" },
                  ] as const
                ).map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`text-sm transition ${
                        active
                          ? "font-semibold text-slate-900 dark:text-white"
                          : "font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {activeTab === "users" && (
                <div>
                  <div className="mb-4 flex items-center gap-2.5">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search users..."
                        className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-white/80 dark:bg-white/[0.03] pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-400 dark:focus:ring-white/30"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowFilters((prev) => !prev)}
                      aria-label="Filter users"
                      title="Filter by role or status"
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                        showFilters || roleFilter !== "ALL" || statusFilter !== "ALL"
                          ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-950"
                          : "border-slate-200 dark:border-white/15 bg-white/80 dark:bg-white/[0.03] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                      }`}
                    >
                      <Filter className="h-4 w-4" />
                    </button>
                  </div>

                  {showFilters && (
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] px-3 py-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: "ALL", label: "All Roles" },
                            { id: "ADMIN", label: "Admin" },
                            { id: "LEADER", label: "Leader" },
                            { id: "EMERGENCY_TEAM", label: "Rescue Team" },
                            { id: "CITIZEN", label: "Citizen" },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setRoleFilter(opt.id)}
                            className={`rounded-lg px-2.5 py-1 font-medium transition ${
                              roleFilter === opt.id
                                ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950"
                                : "text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {(
                          [
                            { id: "ALL", label: "All Status" },
                            { id: "ACTIVE", label: "Active" },
                            { id: "SUSPENDED", label: "Suspended" },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setStatusFilter(opt.id)}
                            className={`rounded-lg px-2.5 py-1 font-medium transition ${
                              statusFilter === opt.id
                                ? "bg-slate-900 text-white dark:bg-white dark:text-slate-950"
                                : "text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead>
                        <tr className="border-b border-slate-200/80 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-slate-200">
                          <th className="py-3 pr-4">User</th>
                          <th className="py-3 px-4">Role</th>
                          <th className="py-3 pl-4">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                        {filteredUsers.map((u) => (
                          <tr key={u.id} className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.02]">
                            <td className="py-3.5 pr-4 text-sm text-slate-900 dark:text-slate-100" title={u.email}>
                              {u.full_name}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-300">
                              {formatRoleLabel(u)}
                            </td>
                            <td className="py-3.5 pl-4 text-xs">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleActive(u)}
                                title="Click to toggle account status"
                                className={`font-medium transition hover:underline disabled:opacity-50 ${
                                  u.is_active
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-red-600 dark:text-red-400"
                                }`}
                              >
                                {u.is_active ? "Active" : "Suspended"}
                              </button>
                            </td>
                          </tr>
                        ))}
                        {filteredUsers.length === 0 && (
                          <tr>
                            <td
                              colSpan={3}
                              className="py-6 text-center text-xs text-slate-500 dark:text-slate-400"
                            >
                              No matching users found.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === "teams" && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/80 dark:border-white/10 font-semibold text-slate-800 dark:text-slate-200">
                        <th className="py-3 pr-4">Team</th>
                        <th className="py-3 px-4">Code</th>
                        <th className="py-3 px-4">Members</th>
                        <th className="py-3 pl-4">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                      {teams.map((t) => {
                        const members = users.filter((u) => u.team_id === t.id);
                        return (
                          <tr key={t.id}>
                            <td className="py-3 pr-4 text-sm font-medium text-slate-900 dark:text-slate-100">
                              {t.name}
                            </td>
                            <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{t.team_code}</td>
                            <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                              {members.length} assigned
                            </td>
                            <td className="py-3 pl-4">
                              <span className="font-medium text-emerald-600 dark:text-emerald-400">
                                {t.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                      {teams.length === 0 && (
                        <tr>
                          <td
                            colSpan={4}
                            className="py-6 text-center text-xs text-slate-500 dark:text-slate-400"
                          >
                            No emergency teams available.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {activeTab === "permissions" && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/80 dark:border-white/10 font-semibold text-slate-800 dark:text-slate-200">
                        <th className="py-3 pr-3">User</th>
                        <th className="py-3 px-3">Email</th>
                        <th className="py-3 px-3">Role</th>
                        <th className="py-3 px-3">Team</th>
                        <th className="py-3 pl-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-white/10">
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td className="py-3 pr-3 font-medium text-slate-900 dark:text-slate-100">
                            {u.full_name}
                          </td>
                          <td className="py-3 px-3 text-slate-600 dark:text-slate-300">{u.email}</td>
                          <td className="py-3 px-3 text-slate-700 dark:text-slate-300">
                            {formatRoleLabel(u)}
                          </td>
                          <td className="py-3 px-3 text-slate-500 dark:text-slate-400">
                            {u.team_code ? `${u.team_code}${u.is_leader ? " (Leader)" : ""}` : "—"}
                          </td>
                          <td className="py-3 pl-3">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleActive(u)}
                              className="rounded-lg border border-slate-200 dark:border-white/15 px-2.5 py-1 text-[11px] text-slate-800 dark:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-white/15 disabled:opacity-50"
                            >
                              {u.is_active ? "Suspend" : "Activate"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {activeTab === "analytics" && (
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/50 dark:bg-white/[0.03] p-4">
                    <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Total Accounts
                    </p>
                    <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{users.length}</p>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {users.filter((u) => u.is_active).length} active ·{" "}
                      {users.filter((u) => !u.is_active).length} suspended
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/50 dark:bg-white/[0.03] p-4">
                    <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Administrators
                    </p>
                    <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                      {users.filter((u) => u.role === "ADMIN").length}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Full platform provisioning access
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/50 dark:bg-white/[0.03] p-4">
                    <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Active Teams
                    </p>
                    <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{teams.length}</p>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {rescueTeamUsers.filter((u) => u.is_leader).length} designated leaders
                    </p>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
