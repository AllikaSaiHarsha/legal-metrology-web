"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, ArrowRight, ClipboardCheck, ScanLine, ShieldAlert, Route } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getDynamicDashboardStats, hydrateStoreFromDB, subscribeStore } from "@/lib/inspectionsStore";
import { request } from "@/lib/rounds/client";

type Metrics = {total:number;complianceRate:number|null;openFlags:number;pending:number;uploads:number;delayed:number;visitCount:number;completedVisits:number};
const day = (date:string) => {
 const value = new Date(date);
 return Number.isNaN(value.getTime()) ? date : value.toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"});
};

export default function Dashboard() {
 const [stats,setStats]=useState<ReturnType<typeof getDynamicDashboardStats>>();
 const [metrics,setMetrics]=useState<Metrics>();
 const [error,setError]=useState("");
 const [loading,setLoading]=useState(true);
 const revision=useRef(0);
 const refresh=useCallback(()=>{
  const ticket=++revision.current;
  setError("");setLoading(true);
  void Promise.all([request<Metrics>("/dashboard"),hydrateStoreFromDB()]).then(([value])=>{
   if(ticket===revision.current){setMetrics(value);setStats(getDynamicDashboardStats());}
  }).catch(err=>{if(ticket===revision.current)setError(err.message);})
    .finally(()=>{if(ticket===revision.current)setLoading(false);});
 },[]);
 useEffect(()=>{
  const unsubscribe=subscribeStore(()=>setStats(getDynamicDashboardStats()));
  refresh();
  window.addEventListener("focus",refresh);
  return ()=>{unsubscribe();window.removeEventListener("focus",refresh);};
 },[refresh]);
 const kpis = [
  {label:"Inspections",value:metrics?.total,icon:ClipboardCheck},
  {label:"Reviewed compliance",value:metrics?.complianceRate==null?null:metrics.complianceRate+"%",icon:Activity},
  {label:"Active violations",value:metrics?.openFlags,icon:ShieldAlert},
  {label:"Pending review",value:metrics?.pending,icon:ScanLine},
 ];

 return <main className="rounds-page rounds-dashboard">
  <div className="rounds-title"><div><h1>Inspection dashboard</h1><p className="rounds-caption">Team inspections and field activity</p></div>
   <div className="rounds-actions"><button className="rounds-button" disabled={loading} onClick={refresh}>Refresh</button>
   <Link className="rounds-button rounds-primary" href="/scan"><ScanLine size={18}/>Scan a package</Link></div></div>
  {error&&<p className="rounds-alert" role="alert">{error}</p>}
  <section className="rounds-overview" aria-label="Inspection totals">{kpis.map(({label,value,icon:Icon})=><div className="rounds-card rounds-kpi" key={label}>
   <Icon size={19}/><div><p>{label}</p><b>{value??"—"}</b></div>{label==="Reviewed compliance"&&metrics?.complianceRate==null&&!loading&&<small>No reviewed inspections</small>}</div>)}</section>
  <section className="rounds-card rounds-field-summary"><div><Route size={24}/><div><h2>Field operations</h2><p className="rounds-caption">{metrics?metrics.completedVisits+" of "+metrics.visitCount+" started visits complete":"Visit status"}</p></div></div>
   {metrics&&<div className="rounds-actions"><span>{metrics.uploads} awaiting transfer</span><span>{metrics.delayed} delayed or failed analyses</span></div>}
   <Link className="rounds-button" href="/visits">Open visits <ArrowRight size={17}/></Link></section>
  <div className="rounds-dash-panels">
   <section className="rounds-card rounds-chart"><h2>Inspection activity</h2><p className="rounds-caption">Inspections and findings over the last six months</p>
    {stats?.monthlyTrend.some(item=>item.inspections||item.violations)?<div className="rounds-chart-region">
     <ResponsiveContainer width="100%" height="100%"><AreaChart data={stats.monthlyTrend} margin={{top:20,right:13,bottom:5,left:-12}}>
      <CartesianGrid vertical={false} stroke="#dce3d9"/><XAxis dataKey="month" tick={{fill:"#52695e",fontSize:11}} axisLine={false} tickLine={false}/>
      <YAxis allowDecimals={false} tick={{fill:"#52695e",fontSize:11}} axisLine={false} tickLine={false}/>
      <Tooltip/><Area type="linear" dataKey="inspections" stroke="#125940" fill="#dff1e6" strokeWidth={2}/>
      <Area type="linear" dataKey="violations" stroke="#a42e35" fill="#fce7e7" strokeWidth={2}/>
     </AreaChart></ResponsiveContainer></div>:<p className="rounds-empty">{loading?"Loading inspection activity…":"No inspection activity to plot."}</p>}</section>
   <section className="rounds-card rounds-chart"><h2>Findings by category</h2><p className="rounds-caption">Counts from saved inspections</p>
    {stats?.violationsByCategory.length?stats.violationsByCategory.map(item=><div className="rounds-finding-row" key={item.category}>
     <span>{item.category}</span><b>{item.count}</b></div>):<p className="rounds-empty">No findings to show.</p>}</section>
  </div>
  <section className="rounds-card rounds-chart"><div className="rounds-title"><h2>Recent inspections</h2><Link href="/inspections" className="rounds-button">Inspection history</Link></div>
   {stats?.recentInspections.length?<div className="rounds-table-frame"><table><thead><tr>{["Product","Inspector","Location","Date","Status","Score"].map(text=><th key={text}>{text}</th>)}</tr></thead>
    <tbody>{stats.recentInspections.map(item=><tr key={item.id}><td><Link href={"/inspection/"+item.id}>{item.product}</Link></td><td>{item.inspector}</td><td>{item.location||"—"}</td><td>{day(item.date)}</td>
     <td>{item.status==="completed"?"Reviewed":item.status==="in-progress"?"In progress":item.status}</td><td>{item.complianceScore==null?"—":item.complianceScore+"%"}</td></tr>)}</tbody></table></div>:<p className="rounds-empty">Saved inspections will appear here.</p>}
  </section>
 </main>;
}
