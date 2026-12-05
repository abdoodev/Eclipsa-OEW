"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getStoredToken, oewApi, setStoredToken } from "@/lib/api";
import type { UserProfile, UserRole } from "@/types/oew";

export function roleHomePath(role: string | undefined): string {
  if (role === "ADMIN") return "/admin/dashboard";
  if (role === "EMERGENCY_TEAM") return "/team/dashboard";
  if (role === "CITIZEN") return "/user/map";
  return "/login";
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  login: (email: string, password: string, remember?: boolean) => Promise<UserProfile>;
  registerCitizen: (payload: {
    email: string;
    full_name: string;
    password: string;
    preferred_region?: string;
    phone?: string;
  }) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await oewApi.me();
      setUser(me);
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const token = getStoredToken();
    const result = token ? oewApi.me() : Promise.resolve(null);
    result.then(me => { if (!controller.signal.aborted) setUser(me); })
      .catch(() => { if (!controller.signal.aborted) { setStoredToken(null); setUser(null); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const login = async (email: string, password: string, remember = true) => {
    const res = await oewApi.login(email, password);
    setStoredToken(res.access_token, remember);
    setUser(res.user);
    return res.user;
  };

  const registerCitizen = async (payload: {
    email: string;
    full_name: string;
    password: string;
    preferred_region?: string;
    phone?: string;
  }) => {
    const res = await oewApi.registerCitizen(payload);
    setStoredToken(res.access_token, true);
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    try {
      if (getStoredToken()) await oewApi.logout();
    } catch {
      // Clear local session even if server unreachable
    } finally {
      setStoredToken(null);
      setUser(null);
      router.replace("/login");
    }
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, login, registerCitizen, logout, refreshUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

export function useRequireRole(allowed: UserRole[]) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const roleAllowed = !!user && allowed.includes(user.role as UserRole);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (!roleAllowed) {
      router.replace(roleHomePath(user.role));
    }
  }, [user, loading, router, roleAllowed]);

  const authorized = Boolean(!loading && user && allowed.includes(user.role as UserRole));
  return { user, loading, authorized };
}
