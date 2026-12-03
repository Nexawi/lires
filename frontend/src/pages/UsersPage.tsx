import { useState } from "react";
import { api, errMsg } from "../api/client";
import { keys } from "../api/keys";
import { queryClient, useApi } from "../api/query";
import type { Role, User } from "../api/types";
import { ROLE_LABEL, useAuth } from "../lib/auth";
import { dateTime } from "../lib/format";
import { Button, type Column, EmptyState, ErrorState, Field, FormAlert, Icon, Input, PageHeader, Panel, Select, StatusBadge, Table, Truncate, useToast } from "../ui";

const PERMS: [string, Role[]][] = [
  ["Add CVs", ["manager", "recruiter"]], ["Create and edit jobs and rubrics", ["manager"]],
  ["See scores and rankings", ["manager", "recruiter"]], ["Compare candidates", ["manager", "recruiter"]],
  ["Download reports", ["manager", "recruiter"]], ["Change the hiring stage, finalize", ["manager"]],
  ["Schedule interviews", ["manager", "recruiter"]], ["Manage company users", ["admin", "manager"]],
  ["Approve or suspend companies", ["admin"]], ["Change system settings", ["admin"]],
];
const MATRIX: Role[] = ["admin", "manager", "recruiter"];
type Edit = Partial<User> & { password?: string };

export default function UsersPage() {
  const { user: me, can } = useAuth();
  const toast = useToast();
  const admin = can("admin");
  const canManage = can("admin", "manager");
  const q = useApi<{ users: User[]; active: number }>(keys.users(), "/users");
  const companies = useApi<{ items: { company_id: number; name: string }[] }>(keys.admin.companies("all"), "/admin/companies", { enabled: admin });
  const [edit, setEdit] = useState<Edit | null>(null);
  const [perms, setPerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.users() });

  async function save() {
    if (!edit) return;
    setBusy(true); setError("");
    try {
      if (edit.user_id) await api.put(`/users/${edit.user_id}`, edit); else await api.post("/users", edit);
      toast(edit.user_id ? "User updated" : "User added. They can sign in with the password you set."); setEdit(null); refresh();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }
  async function toggleActive(u: User) {
    try { await api.put(`/users/${u.user_id}`, { is_active: !u.is_active }); toast(u.is_active ? `${u.name} can no longer sign in` : `${u.name} can sign in again`); refresh(); }
    catch (e) { toast(errMsg(e), "err"); }
  }
  const users = (q.data?.users ?? []).filter((u) => !search || `${u.name} ${u.email} ${u.role}`.toLowerCase().includes(search.toLowerCase()));
  const roles: Role[] = admin ? (edit?.user_id && edit.role === "candidate" ? ["candidate"] : ["recruiter", "manager", "admin"]) : ["recruiter", "manager"];

  const columns: Column<User>[] = [
    { id: "name", header: "Name", cell: (u) => (
      <div className="min-w-0 py-1.5"><span className="flex items-center gap-2"><Truncate text={u.name} className="font-medium" max="220px" />{u.user_id === me?.user_id && <span className="text-sm text-ink-3">you</span>}</span>
        <Truncate text={u.email} className="text-sm text-ink-3" max="260px" /></div>) },
    { id: "role", header: "Role", cell: (u) => <span>{ROLE_LABEL[u.role]}{admin && u.company && <span className="block text-sm text-ink-3">{u.company.name}</span>}</span> },
    { id: "title", header: "Title", hideBelow: 1280, cell: (u) => u.title || "—" },
    { id: "login", header: "Last sign-in", hideBelow: 1024, cell: (u) => <span className="num">{dateTime(u.last_login)}</span> },
    { id: "status", header: "Access", cell: (u) => u.is_active ? <StatusBadge status="hired" label="Active" /> : <StatusBadge status="withdrawn" label="Turned off" /> },
    { id: "act", header: <span className="sr-only">Actions</span>, align: "right", cell: (u) => canManage ? (
      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <Button size="sm" variant="ghost" onClick={() => { setError(""); setEdit({ ...u }); }}>Edit</Button>
        {u.user_id !== me?.user_id && <Button size="sm" variant="ghost" onClick={() => toggleActive(u)}>{u.is_active ? "Turn off" : "Turn on"}</Button>}
      </div>) : null },
  ];

  return (
    <>
      <PageHeader title={admin ? "Users" : "Team"} summary={q.data ? <><span className="num">{q.data.active}</span> of <span className="num">{q.data.users.length}</span> accounts active{!admin && me?.company ? ` at ${me.company.name}` : ""}</> : undefined}
        actions={<>
          <label className="relative w-60"><Icon n="search" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[18px] text-ink-3" />
            <Input aria-label="Search users" placeholder="Name, email or role" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" /></label>
          <Button variant="ghost" onClick={() => setPerms(true)}>What each role can do</Button>
          {canManage && <Button variant="primary" icon="person_add" onClick={() => { setError(""); setEdit({ role: "recruiter", is_active: true }); }}>Add user</Button>}
        </>} />
      {q.isError ? <ErrorState message="Users couldn't be loaded." onRetry={() => q.refetch()} /> : (
        <Table columns={columns} rows={users} rowKey={(u) => u.user_id} loading={q.isPending} caption="Users" empty={<EmptyState icon="group" title="No users match" />} />
      )}

      <Panel open={!!edit} onClose={() => setEdit(null)} title={edit?.user_id ? `Edit ${edit.name}` : "Add a user"}
        footer={<><Button onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" busy={busy} onClick={save}>{edit?.user_id ? "Save" : "Add user"}</Button></>}>
        {edit && <div className="flex flex-col gap-4">
          <Field label="Full name">{(id) => <Input id={id} value={edit.name || ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />}</Field>
          <Field label="Email">{(id) => <Input id={id} type="email" disabled={!!edit.user_id} value={edit.email || ""} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />}</Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Role">{(id) => <Select id={id} value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value as Role })}>
              {roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>}</Field>
            <Field label="Title">{(id) => <Input id={id} value={edit.title || ""} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />}</Field>
          </div>
          {admin && !edit.user_id && (edit.role === "manager" || edit.role === "recruiter") && (
            <Field label="Company">{(id) => <Select id={id} value={edit.company_id || ""} onChange={(e) => setEdit({ ...edit, company_id: Number(e.target.value) })}>
              <option value="">Choose a company…</option>{(companies.data?.items ?? []).map((c) => <option key={c.company_id} value={c.company_id}>{c.name}</option>)}</Select>}</Field>)}
          <Field label="Department">{(id) => <Input id={id} value={edit.department || ""} onChange={(e) => setEdit({ ...edit, department: e.target.value })} />}</Field>
          <Field label={edit.user_id ? "New password (optional)" : "First password"} hint="At least 8 characters. Share it with them privately.">{(id, d) =>
            <Input id={id} aria-describedby={d} type="password" autoComplete="new-password" value={edit.password || ""} onChange={(e) => setEdit({ ...edit, password: e.target.value })} />}</Field>
          {error && <FormAlert message={error} />}
        </div>}
      </Panel>

      <Panel open={perms} onClose={() => setPerms(false)} title="What each role can do">
        <p className="mb-4 text-base text-ink-2">The server checks these on every action.</p>
        <table className="w-full text-base">
          <thead><tr className="border-b border-line"><th scope="col" className="h-9 text-left text-xs font-medium text-ink-3">Action</th>
            {MATRIX.map((r) => <th key={r} scope="col" className="h-9 w-20 text-center text-xs font-medium text-ink-3">{ROLE_LABEL[r]}</th>)}</tr></thead>
          <tbody>{PERMS.map(([p, rs]) => (
            <tr key={p} className="border-b border-line last:border-0"><td className="py-2 pr-2">{p}</td>
              {MATRIX.map((r) => <td key={r} className="text-center">{rs.includes(r) ? <Icon n="check" label="Yes" className="text-[18px] text-positive" /> : <span className="text-ink-3" aria-label="No">–</span>}</td>)}</tr>))}</tbody>
        </table>
      </Panel>
    </>
  );
}
