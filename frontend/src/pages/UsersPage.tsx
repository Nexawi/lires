import { useEffect, useState } from "react";
import { api, errMsg } from "../api/client";
import type { Role, User } from "../api/types";
import { PageHeader } from "../components/Shell";
import { Avatar, ErrorBox, Icon, Kpi, Loading, Modal, Spinner, useToast } from "../components/ui";
import { ROLE_LABEL, useAuth } from "../lib/auth";
import { cls, dateTime, initials } from "../lib/format";

const PERMS: [string, Role[]][] = [
  ["Upload resumes (UC-01)", ["manager", "recruiter"]], ["Create / edit job postings & rubrics (UC-02)", ["manager"]],
  ["View scores & rankings (UC-03)", ["manager", "recruiter"]], ["Compare candidates (UC-04)", ["manager", "recruiter"]],
  ["Generate / export reports (UC-05, UC-08)", ["manager", "recruiter"]], ["Change hiring stage / finalize", ["manager"]],
  ["Schedule interviews", ["manager", "recruiter"]], ["View analytics dashboard (UC-06)", ["manager", "recruiter"]],
  ["Manage company users (UC-07)", ["admin", "manager"]], ["Approve / suspend companies", ["admin"]],
  ["Change system settings", ["admin"]], ["See candidates' CVs", ["manager", "recruiter"]],
];
const MATRIX: Role[] = ["admin", "manager", "recruiter"];
const ROLE_TONE: Record<Role, string> = { admin: "chip-crimson", manager: "chip-indigo", recruiter: "chip-emerald", candidate: "chip-neutral" };
interface CompanyOpt { company_id: number; name: string }

export default function UsersPage() {
  const { user: me, can } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<{ users: User[]; counts: Record<Role, number>; active: number } | null>(null);
  const [edit, setEdit] = useState<(Partial<User> & { password?: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const admin = can("admin");
  const canManage = can("admin", "manager");
  const [companies, setCompanies] = useState<CompanyOpt[]>([]);

  const load = () => api.get("/users").then((r) => setData(r.data));
  useEffect(() => { load(); if (admin) api.get("/admin/companies").then((r) => setCompanies(r.data.items)); }, [admin]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    if (!edit) return;
    setBusy(true); setError("");
    try {
      if (edit.user_id) await api.put(`/users/${edit.user_id}`, edit);
      else await api.post("/users", edit);
      toast(edit.user_id ? "User updated" : "User created"); setEdit(null); load();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }
  async function toggleActive(u: User) {
    try { await api.put(`/users/${u.user_id}`, { is_active: !u.is_active }); toast(u.is_active ? `${u.name} deactivated` : `${u.name} reactivated`); load(); }
    catch (e) { toast(errMsg(e), "err"); }
  }

  if (!data) return <Loading />;
  const users = data.users.filter((u) => !q || `${u.name} ${u.email} ${u.role}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="w-full px-gutter py-space-lg flex flex-col gap-space-lg">
      <PageHeader eyebrow={<span className="uppercase tracking-wider">FR-11 Role-based access control · UC-07 Manage Users</span>}
        title={admin ? "Platform Users" : `Users — ${me?.company?.name || ""}`}
        actions={canManage && <button className="btn-primary" onClick={() => { setError(""); setEdit({ role: "recruiter", is_active: true }); }}><Icon n="person_add" />Add user</button>} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-space-md">
        <Kpi label="Active accounts" icon="group" value={data.active} unit={`/ ${data.users.length}`} bar={(100 * data.active) / (data.users.length || 1)} />
        {admin ? <Kpi label="Candidates" icon="person_search" tone="text-tertiary" value={data.counts.candidate || 0} />
          : <Kpi label="Platform admins" icon="admin_panel_settings" tone="text-error" value="—" foot="Managed by the platform" />}
        <Kpi label="HR managers" icon="manage_accounts" value={data.counts.manager} />
        <Kpi label="HR recruiters" icon="badge" tone="text-secondary" value={data.counts.recruiter} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-space-lg items-start">
        <div className="xl:col-span-8 bg-surface-container rounded-xl overflow-hidden">
          <div className="p-space-md bg-surface-container-high/60 flex items-center justify-between gap-space-sm">
            <span className="text-headline-sm">Directory</span>
            <div className="flex items-center h-9 px-space-sm rounded-lg bg-surface-container-highest gap-1.5 w-64"><Icon n="search" className="text-outline text-base" />
              <input className="bg-transparent outline-none text-body-sm w-full" placeholder="Search users…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          </div>
          <table className="w-full">
            <thead><tr className="bg-surface-container-lowest">{["User", "Role", "Department", "Last login", "Status", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody className="text-body-sm">
              {users.map((u) => (
                <tr key={u.user_id} className={cls("hover:bg-[#1E293B]/50 h-[52px]", !u.is_active && "opacity-50")}>
                  <td className="td"><div className="flex items-center gap-space-sm"><Avatar text={initials(u.name)} size="w-8 h-8" tone="bg-surface-variant text-on-surface" />
                    <div><div className="font-semibold">{u.name}{u.user_id === me?.user_id && <span className="chip-neutral ml-2">you</span>}</div><div className="font-mono text-label-sm text-outline">{u.email}</div></div></div></td>
                  <td className="td"><span className={ROLE_TONE[u.role]}>{ROLE_LABEL[u.role]}</span>{admin && u.company && <div className="font-mono text-label-sm text-outline mt-0.5">{u.company.name}</div>}</td>
                  <td className="td text-on-surface-variant">{u.title}<div className="font-mono text-label-sm text-outline">{u.department}</div></td>
                  <td className="td font-mono text-label-sm text-outline">{dateTime(u.last_login)}</td>
                  <td className="td"><span className={u.is_active ? "chip-emerald" : "chip-neutral"}>{u.is_active ? "active" : "deactivated"}</span></td>
                  <td className="td">{canManage && <div className="flex gap-1 justify-end">
                    <button className="btn-icon" title="Edit" onClick={() => { setError(""); setEdit({ ...u }); }}><Icon n="edit" className="text-base" /></button>
                    {u.user_id !== me?.user_id && <button className="btn-icon" title={u.is_active ? "Deactivate" : "Reactivate"} onClick={() => toggleActive(u)}>
                      <Icon n={u.is_active ? "person_off" : "person_check"} className="text-base" /></button>}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="xl:col-span-4 card flex flex-col gap-space-sm">
          <span className="text-headline-sm">Permission matrix</span>
          <p className="text-body-sm text-on-surface-variant">Enforced by the Flask API on every request — the UI only mirrors it.</p>
          <table className="w-full text-body-sm mt-1">
            <thead><tr><th className="th px-1">Capability</th>{MATRIX.map((r) => <th key={r} className="th px-1 text-center">{r.slice(0, 5)}</th>)}</tr></thead>
            <tbody>{PERMS.map(([p, rs]) => (
              <tr key={p} className="border-t border-white/5"><td className="py-1.5 pr-2 text-on-surface-variant">{p}</td>
                {MATRIX.map((r) => <td key={r} className="text-center">{rs.includes(r) ? <Icon n="check" className="text-secondary text-base" /> : <Icon n="remove" className="text-outline-variant text-base" />}</td>)}</tr>))}</tbody>
          </table>
        </div>
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.user_id ? `Edit ${edit.name}` : "Invite user"}
        footer={<><button className="btn-outline" onClick={() => setEdit(null)}>Cancel</button><button className="btn-primary" onClick={save} disabled={busy}>{busy ? <Spinner className="text-white" /> : <Icon n="save" />}Save</button></>}>
        {edit && <div className="flex flex-col gap-space-md">
          <F l="Full name"><input className="input" value={edit.name || ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></F>
          <F l="Email"><input className="input" disabled={!!edit.user_id} value={edit.email || ""} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></F>
          <div className="grid grid-cols-2 gap-space-md">
            <F l="Role"><select className="select" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value as Role })}>
              {((admin ? (edit.user_id && edit.role === "candidate" ? ["candidate"] : ["recruiter", "manager", "admin"]) : ["recruiter", "manager"]) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></F>
            <F l="Title"><input className="input" value={edit.title || ""} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></F>
          </div>
          {admin && !edit.user_id && (edit.role === "manager" || edit.role === "recruiter") && (
            <F l="Company"><select className="select" value={(edit as { company_id?: number }).company_id || ""} onChange={(e) => setEdit({ ...edit, company_id: Number(e.target.value) } as typeof edit)}>
              <option value="">Choose a company…</option>{companies.map((c) => <option key={c.company_id} value={c.company_id}>{c.name}</option>)}</select></F>)}
          <F l="Department"><input className="input" value={edit.department || ""} onChange={(e) => setEdit({ ...edit, department: e.target.value })} /></F>
          <F l={edit.user_id ? "Reset password (optional)" : "Initial password (min 8)"}><input className="input" type="password" value={edit.password || ""} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /></F>
          {error && <ErrorBox msg={error} />}
        </div>}
      </Modal>
    </div>
  );
}
const F = ({ l, children }: { l: string; children: React.ReactNode }) => <label className="flex flex-col gap-1"><span className="label">{l}</span>{children}</label>;
