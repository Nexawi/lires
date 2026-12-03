import axios, { AxiosError } from "axios";

export const API_BASE = import.meta.env.VITE_API_URL || "/api";
const TOKEN_KEY = "lires.token";

export const tokenStore = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (t: string) => { try { localStorage.setItem(TOKEN_KEY, t); } catch { /* ignore */ } },
  clear: () => { try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } },
};

export const api = axios.create({ baseURL: API_BASE, timeout: 120000 });

api.interceptors.request.use((cfg) => {
  const t = tokenStore.get();
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

/** Run before LIRES sends a signed-out user to the sign-in page (the data cache registers here). */
export const beforeSignOutRedirect: (() => void)[] = [];
export const runBeforeSignOut = () => beforeSignOutRedirect.forEach((fn) => fn());

api.interceptors.response.use(
  (r) => r,
  (e: AxiosError) => {
    if (e.response?.status === 401 && !String(e.config?.url).includes("/auth/")) {
      tokenStore.clear();
      runBeforeSignOut();
      if (!["/login", "/register", "/verify-email", "/forgot-password", "/reset-password", "/careers"].some((p) => location.pathname.startsWith(p))) location.assign("/login");
    }
    return Promise.reject(e);
  },
);

export function errMsg(e: unknown, fallback = "Something went wrong"): string {
  const ax = e as AxiosError<{ error?: string }>;
  return ax?.response?.data?.error || ax?.message || fallback;
}

/** Download an authenticated file (PDF/CSV/JSON) through the API. Never throws: failures are announced
 * with a "lires:error" window event that the toast provider displays. */
export async function download(path: string, filename: string) {
  try {
    const r = await api.get(path, { responseType: "blob" });
    const cd = r.headers["content-disposition"] as string | undefined;
    const utf = cd?.match(/filename\*=UTF-8''([^;]+)/);
    const plain = cd?.match(/filename="?([^";]+)"?/);
    const url = URL.createObjectURL(r.data);
    const a = document.createElement("a");
    a.href = url;
    a.download = utf ? decodeURIComponent(utf[1]) : plain ? plain[1] : filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (e) {
    // error bodies arrive as a Blob when responseType is "blob" — decode them to show the real message
    let msg = errMsg(e, "Download failed");
    const blob = (e as AxiosError<Blob>)?.response?.data;
    if (blob instanceof Blob) {
      try { msg = JSON.parse(await blob.text()).error || msg; } catch { /* not JSON */ }
    }
    window.dispatchEvent(new CustomEvent("lires:error", { detail: msg }));
  }
}
