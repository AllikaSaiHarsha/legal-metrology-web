"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { Menu, ScanLine, UserCircle } from "lucide-react";
import { CommandMenu } from "@/components/CommandMenu";
const links = [["/","Dashboard"],["/scan","Scanner"],["/inspections","Inspections"],["/visits","Visits"],["/products","Products"],["/violations","Violations"],["/reports","Reports"]];
export function RoundsNav() {
 const pathname = usePathname();
 const { data } = useSession();
 if (pathname === "/login") return null;
 const admin = (data?.user as { role?: string } | undefined)?.role === "admin";
 const nav = () => links.map(([href,label]) => <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>{label}</Link>);
 return <header className="rounds-nav"><Link href="/" className="rounds-brand"><ScanLine size={26}/>LegalMetrics</Link>
  <nav aria-label="Main navigation">{nav()}</nav>
  <div className="rounds-nav-tools">{process.env.NEXT_PUBLIC_ROUNDS_DEMO==="1"&&<span>Demo</span>}<CommandMenu admin={admin}/>
  <details className="rounds-menu rounds-mobile-menu"><summary aria-label="Navigation"><Menu size={22}/></summary><div>{nav()}</div></details>
  <details className="rounds-menu"><summary aria-label="Account"><UserCircle size={23}/></summary><div>
    {data?.user?.name && <span>{data.user.name}</span>}<Link href="/settings">Settings & profile</Link>
    {admin && <Link href="/team">Team</Link>}<button onClick={() => signOut({ callbackUrl: "/login" })}>Sign out</button></div></details></div>
 </header>;
}
