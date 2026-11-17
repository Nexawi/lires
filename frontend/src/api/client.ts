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

api.interceptors.response.use(
  (r) => r,
  (e: AxiosError) => {
    if (e.response?.status === 401 && !String(e.config?.url).includes("/auth/login")) {
      tokenStore.clear();
      if (!location.pathname.startsWith("/login")) location.assign("/login");
    }
    return Promise.reject(e);
  },
);

export function errMsg(e: unknown, fallback = "Something went wrong"): string {
  const ax = e as AxiosError<{ error?: string }>;
  return ax?.response?.data?.error || ax?.message || fallback;
}

/** Download an authenticated file (PDF/CSV/JSON) through the API. */
export async function download(path: string, filename: string) {
  const r = await api.get(path, { responseType: "blob" });
  const cd = r.headers["content-disposition"] as string | undefined;
  const m = cd?.match(/filename=([^;]+)/);
  const url = URL.createObjectURL(r.data);
  const a = document.createElement("a");
  a.href = url;
  a.download = m ? m[1].replace(/"/g, "") : filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
