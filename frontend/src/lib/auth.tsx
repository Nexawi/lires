import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api, tokenStore } from "../api/client";
import type { Role, User } from "../api/types";

interface AuthCtx {
  user: User | null; loading: boolean;
  login: (email: string, password: string, role?: Role) => Promise<User>;
  logout: () => void; can: (...roles: Role[]) => boolean;
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!tokenStore.get()) { setLoading(false); return; }
    api.get("/auth/me").then((r) => setUser(r.data.user)).catch(() => tokenStore.clear()).finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string, role?: Role) => {
    const r = await api.post("/auth/login", { email, password, role });
    tokenStore.set(r.data.access_token);
    setUser(r.data.user);
    return r.data.user as User;
  }, []);

  const logout = useCallback(() => { tokenStore.clear(); setUser(null); location.assign("/login"); }, []);
  const can = useCallback((...roles: Role[]) => !!user && roles.includes(user.role), [user]);

  return <Ctx.Provider value={{ user, loading, login, logout, can }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

export const ROLE_LABEL: Record<Role, string> = { admin: "System Admin", manager: "HR Manager", recruiter: "HR Recruiter" };
