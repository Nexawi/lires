import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api, runBeforeSignOut, tokenStore } from "../api/client";
import type { Role, User } from "../api/types";

export const homeFor = (u: User | null) =>
  !u ? "/login" : u.role === "candidate" ? "/me" : u.role === "admin" ? "/admin/companies" : "/analytics";

interface AuthCtx {
  user: User | null; loading: boolean; home: string;
  login: (email: string, password: string) => Promise<{ user: User; home: string }>;
  register: (kind: "candidate" | "company", payload: FormData | Record<string, unknown>) => Promise<{ user: User; home: string }>;
  refresh: () => Promise<void>;
  logout: () => void; can: (...roles: Role[]) => boolean;
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const r = await api.get("/auth/me");
    setUser(r.data.user);
  }, []);

  useEffect(() => {
    if (!tokenStore.get()) { setLoading(false); return; }
    refresh().catch(() => tokenStore.clear()).finally(() => setLoading(false));
  }, [refresh]);

  const session = useCallback((data: { access_token: string; user: User; home: string }) => {
    runBeforeSignOut();  // a new account starts with an empty data cache
    tokenStore.set(data.access_token);
    setUser(data.user);
    return { user: data.user, home: data.home || homeFor(data.user) };
  }, []);

  const login = useCallback(async (email: string, password: string) =>
    session((await api.post("/auth/login", { email, password })).data), [session]);

  const register = useCallback(async (kind: "candidate" | "company", payload: FormData | Record<string, unknown>) =>
    session((await api.post(`/auth/register/${kind}`, payload)).data), [session]);

  const logout = useCallback(() => {
    tokenStore.clear();
    runBeforeSignOut();
    setUser(null);
    location.assign("/login");
  }, []);
  const can = useCallback((...roles: Role[]) => !!user && roles.includes(user.role), [user]);

  return <Ctx.Provider value={{ user, loading, home: homeFor(user), login, register, refresh, logout, can }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Platform Admin", manager: "HR Manager", recruiter: "Recruiter", candidate: "Candidate",
};
