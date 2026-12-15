"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { ArrowUpRight, Pencil, Plus, RefreshCw, Smartphone, Trash2, X } from "lucide-react";
import { request } from "@/lib/rounds/client";
import styles from "./team.module.css";

type Officer = {
  id: string; name: string | null; email: string | null; role: string;
  submitted: number; pending: number; stops: number; completed: number;
  mobileSessions: number; lastReceipt: string | null;
};
type Editor = { action: "add" } | { action: "edit" | "remove"; user: Officer };
const display = (officer: Officer) => officer.name || officer.email || "Officer";

export default function TeamPage() {
  const { data, status } = useSession();
  const viewer = data?.user as { id?: string; role?: string } | undefined;
  const admin = viewer?.role === "admin";
  const [users, setUsers] = useState<Officer[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editor, setEditor] = useState<Editor>();
  const [error, setError] = useState("");
  const [problem, setProblem] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const version = useRef(0);
  const reload = useCallback(async () => {
    const ticket = ++version.current;
    setError("");
    setLoading(true);
    try {
      const rows = await request<Officer[]>("/team");
      if (version.current === ticket) setUsers(rows);
    } catch (err) {
      if (version.current === ticket) {
        setUsers([]);
        setError((err as Error).message);
      }
    } finally {
      if (version.current === ticket) setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (!admin) return;
    const refresh = () => { if (!dialog.current?.open) void reload(); };
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [admin, viewer?.id, reload]);
  useEffect(() => {
    if (editor) { setProblem(""); dialog.current?.showModal(); }
  }, [editor]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || saving) return;
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(form.entries());
    if (!body.password) delete body.password;
    setSaving(true);
    setProblem("");
    try {
      const path = editor.action === "add" ? "" : "/" + encodeURIComponent(editor.user.id);
      const response = await fetch("/api/db/users" + path, {
        method: editor.action === "add" ? "POST" : editor.action === "edit" ? "PUT" : "DELETE",
        ...(editor.action === "remove" ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      });
      if (!response.ok) throw new Error((await response.json()).error || "Unable to save this change");
      dialog.current?.close();
      setQuery("");
      await reload();
    } catch (err) { setProblem((err as Error).message); }
    finally { setSaving(false); }
  }

  if (status === "loading") return <main className="rounds-page">Checking access…</main>;
  if (!admin) return <main className="rounds-page"><h1>Team</h1><p>Only administrators can manage officer accounts.</p><Link className="rounds-button" href="/visits">My visits</Link></main>;

  const active = editor && editor.action !== "add" ? editor.user : undefined;
  const visible = users.filter(u => [u.name, u.email, u.role].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return <main className="rounds-page">
    <div className={"rounds-title " + styles.title}>
      <div><p className="rounds-kicker">Administration</p><h1>Team</h1>
        <p className="rounds-caption">Officers use the same email and password on the web and in the app.</p></div>
      <div className="rounds-actions">
        <button className="rounds-button" onClick={reload} disabled={loading}><RefreshCw size={17}/>Refresh</button>
        <button className="rounds-button rounds-primary" onClick={() => setEditor({action:"add"})}><Plus size={18}/>Add officer</button>
      </div>
    </div>
    <div className={styles.search}>
      <input type="search" aria-label="Find an officer" className="rounds-input" placeholder="Search name, email or role" value={query} onChange={e => setQuery(e.target.value)}/>
      <span role="status" className="rounds-caption">{loading ? "Updating team…" : visible.length + (visible.length === 1 ? " officer" : " officers")}</span>
    </div>
    {error && <p role="alert" className="rounds-alert">{error}</p>}
    {!error && !loading && !visible.length && <p>No matching officers.</p>}
    <div className={styles.grid}>{visible.map(officer => {
      const self = officer.id === viewer?.id;
      const name = display(officer);
      return <article key={officer.id} className={"rounds-card " + styles.card}>
        <div className={styles.head}>
          <b className={styles.avatar} aria-hidden>{name[0]?.toUpperCase()}</b>
          <div><h2>{officer.name || (officer.role === "admin" ? "Administrator" : "Inspector")}</h2><p className="rounds-caption">{officer.email}</p></div>
          <button className={styles.icon} aria-label={"Edit " + name} onClick={() => setEditor({action:"edit",user:officer})}><Pencil size={17}/></button>
          {!self && <button className={styles.icon} aria-label={"Remove " + name} onClick={() => setEditor({action:"remove",user:officer})}><Trash2 size={17}/></button>}
        </div>
        <div className={styles.meta}><strong>{officer.role === "admin" ? "Administrator" : "Inspector"}{self ? " · You" : ""}</strong>
          <span><Smartphone size={15}/>{officer.mobileSessions ? "Mobile signed in" : "No mobile session"}</span>
        </div>
        <dl className={styles.totals}>
          <div><dt>Visits completed</dt><dd>{officer.completed} / {officer.stops}</dd></div>
          <div><dt>Received scans</dt><dd>{officer.submitted}</dd></div>
          <div><dt>Pending uploads</dt><dd>{officer.pending}</dd></div>
        </dl>
        <p className="rounds-caption">{officer.lastReceipt ? "Last receipt · " + new Date(officer.lastReceipt).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}) + " IST" : "No scans received yet"}</p>
        <div className={styles.links}>
          <Link className="rounds-button" href={"/inspections?ownerId="+encodeURIComponent(officer.id)}>Inspections<ArrowUpRight size={16}/></Link>
          <Link className="rounds-button" href={"/visits?assignee="+encodeURIComponent(officer.id)}>Visits</Link>
          <Link className="rounds-button rounds-primary" href={"/visits?assign="+encodeURIComponent(officer.id)}>Assign route</Link>
        </div>
      </article>;
    })}</div>
    <p className={"rounds-caption " + styles.note}>Device-only drafts appear here once an upload starts. A mobile session means the officer has signed in, even if the phone is offline.</p>
    <dialog ref={dialog} aria-labelledby="officer-heading" className={styles.dialog}
      onClose={() => setEditor(undefined)} onCancel={e => { if (saving) e.preventDefault(); }}>
      {editor && <form onSubmit={submit}>
        <div className={styles.head}><h2 id="officer-heading">{editor.action === "add" ? "Add officer" : editor.action === "edit" ? "Edit officer" : "Remove officer"}</h2>
          <button type="button" aria-label="Close" disabled={saving} className={styles.icon} onClick={() => dialog.current?.close()}><X size={19}/></button></div>
        {editor.action === "remove" ? <p>Remove {display(editor.user)} and revoke mobile access? Submitted inspections will stay in team history. Ask the officer to sync any offline drafts first.</p> :
          <div className="rounds-fields">
            <label>Full name<input required name="name" defaultValue={active?.name || ""} autoComplete="off"/></label>
            <label>Work email<input required type="email" name="email" defaultValue={active?.email || ""} autoComplete="off"/></label>
            <label>Role<select name="role" disabled={!!active && active.id === viewer?.id} defaultValue={active?.role || "inspector"}><option value="inspector">Inspector</option><option value="admin">Administrator</option></select></label>
            <label>{active ? "New password (optional)" : "Password"}<input autoComplete="new-password" name="password" type="password" required={!active} minLength={8} maxLength={72}/></label>
            <p className="rounds-caption">{active ? "A password change signs this officer out of mobile sessions. Saved device drafts remain encrypted." : "Use at least eight characters. Share the login privately with the officer."}</p>
          </div>}
        {problem && <p role="alert" className="rounds-alert">{problem}</p>}
        <div className="rounds-actions"><button type="button" disabled={saving} className="rounds-button" onClick={() => dialog.current?.close()}>Cancel</button>
          <button disabled={saving} className="rounds-button rounds-primary">{saving ? "Saving…" : editor.action === "remove" ? "Remove officer" : "Save officer"}</button></div>
      </form>}
    </dialog>
  </main>;
}
