"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, BarChart3, ClipboardCheck, FileDown, LayoutDashboard, Map, Package, ScanSearch, Search, Settings, Users, X } from "lucide-react";

const actions = [
  { label: "Dashboard", url: "/", icon: LayoutDashboard },
  { label: "Scanner", url: "/scan", icon: ScanSearch },
  { label: "Inspections", url: "/inspections", icon: ClipboardCheck },
  { label: "Visits", url: "/visits", icon: Map },
  { label: "Products", url: "/products", icon: Package },
  { label: "Violations", url: "/violations", icon: AlertTriangle },
  { label: "Reports", url: "/reports", icon: BarChart3 },
  { label: "Settings and profile", url: "/settings", icon: Settings },
  { label: "Team", url: "/team", icon: Users },
  { label: "New Rule 6 label scan", url: "/scan", icon: ScanSearch },
  { label: "Export compliance report", url: "/reports", icon: FileDown },
];

export function CommandMenu({ admin = false }: { admin?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const router = useRouter();
  const toggle = useCallback(() => {
    const view = dialog.current;
    if (!view) return;
    if (view.open) {
      view.close();
      return;
    }
    setSearch("");
    view.showModal();
    input.current?.focus();
  }, []);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [toggle]);

  const matches = actions.filter(item =>
    (admin || item.url !== "/team") && item.label.toLowerCase().includes(search.trim().toLowerCase()));
  function select(url: string) {
    dialog.current?.close();
    router.push(url);
  }

  return <>
    <button type="button" className="rounds-command-trigger" onClick={toggle}
      title="Search pages (Ctrl+K or ⌘K)" aria-label="Search pages" aria-keyshortcuts="Control+K Meta+K">
      <Search size={17} aria-hidden="true"/><span>Search pages</span><kbd>Ctrl K</kbd>
    </button>
    <dialog className="rounds-command" ref={dialog} aria-label="Search pages"
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div>
        <form onSubmit={event => { event.preventDefault(); if (matches[0]) select(matches[0].url); }}>
          <Search size={19} aria-hidden="true"/>
          <input ref={input} type="search" aria-label="Search for a page" placeholder="Find a page or action"
            value={search} onChange={event => setSearch(event.target.value)}/>
          <button type="button" className="rounds-button" aria-label="Close search" onClick={() => dialog.current?.close()}><X size={18}/></button>
        </form>
        <div className="rounds-command-results">
          {matches.map(({ label, url, icon: Icon }) => <button type="button" key={label} onClick={() => select(url)}>
            <Icon size={17} aria-hidden="true"/>{label}
          </button>)}
          {!matches.length && <p role="status">No pages match your search.</p>}
        </div>
      </div>
    </dialog>
  </>;
}

export default CommandMenu;
