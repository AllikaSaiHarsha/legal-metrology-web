"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Download, ScanLine, Trash2 } from "lucide-react";
import { request, type InspectionDetail } from "@/lib/rounds/client";
import { downloadInspection } from "@/lib/rounds/report";

type Entry = {
 id:string; ownerId:string|null; inspector:string; location:string; date:string; status:string; analysisState:string;
 complianceScore:number|null; revision:number; product:{name:string;manufacturer:string;complianceStatus:string};
 _count:{violations:number};
};
type Registry = {
 items:Entry[];total:number;page:number;perPage:number;
 summary?:{inspections:number;reviewed:number;compliant:number;findings:number;average:number|null};
};
const emptyFilters={officer:"",location:"",from:"",to:""};
const displayDate=(raw:string)=>{
 const value=new Date(raw);
 return Number.isNaN(value.getTime())?raw:value.toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric"});
};
function statusLabel(item:Entry) {
 if(item.status==="completed") return item.complianceScore==null?"Reviewed":item.complianceScore===100?"Compliant":"Non-compliant";
 if(item.analysisState==="failed") return "Evidence needs attention";
 if(["queued","running"].includes(item.analysisState)) return "Awaiting analysis";
 return item.status==="scheduled"?"Scheduled":"Pending review";
}

export default function RoundsRegistry({reportMode=false}: {reportMode?:boolean}) {
 const [registry,setRegistry]=useState<Registry>();
 const [user,setUser]=useState<{id:string;role:string}>();
 const [query,setQuery]=useState("");
 const [search,setSearch]=useState("");
 const [status,setStatus]=useState("");
 const [filters,setFilters]=useState(emptyFilters);
 const [activeFilters,setActiveFilters]=useState(emptyFilters);
 const [page,setPage]=useState(1);
 const [epoch,setEpoch]=useState(0);
 const [owner,setOwner]=useState<string|null>(null);
 useEffect(()=>{
   setOwner(new URLSearchParams(window.location.search).get("ownerId") || "");
   const refresh=()=>setEpoch(n=>n+1);
   window.addEventListener("focus",refresh);
   return ()=>window.removeEventListener("focus",refresh);
 },[]);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 useEffect(()=>{const start=new URLSearchParams(window.location.search).get("search");if(start){setQuery(start);setSearch(start);}},[]);
 useEffect(()=>{void request<{id:string;role:string}>("/me").then(setUser).catch(()=>undefined);},[]);
 useEffect(()=>{
  let live=true;
  if(owner===null)return;
  const params=new URLSearchParams({q:search,page:String(page),status,...activeFilters});
  if(owner)params.set("ownerId",owner);
  void request<Registry>("/inspections?"+params).then(value=>{if(live)setRegistry(value);}).catch(err=>{if(live)setError(err.message);});
  return()=>{live=false;};
 },[search,status,page,epoch,activeFilters,owner]);

 async function exportFile(item:Entry,format:"pdf"|"csv"|"json") {
  setBusy(item.id);setError("");
  try{await downloadInspection(await request<InspectionDetail>("/inspections/"+item.id),format);}
  catch(err){setError((err as Error).message);}finally{setBusy("");}
 }
 async function remove(item:Entry) {
  if(!window.confirm("Remove this inspection from the registry?"))return;
  setBusy(item.id);setError("");
  try{await request("/inspections/"+item.id,"DELETE");setPage(1);setEpoch(n=>n+1);setMessage("Inspection removed.");}
  catch(err){setError((err as Error).message);}finally{setBusy("");}
 }

 return <main className="rounds-page">
  <div className="rounds-title"><div><h1>{reportMode?"Inspection reports":"Inspections"}</h1>
  <p className="rounds-caption">{reportMode?"Export the saved assessment and the evidence behind it.":"Search saved inspections and reopen their evidence."}</p></div>
  <div className="rounds-actions"><button className="rounds-button" onClick={()=>setEpoch(n=>n+1)}>Refresh</button>
  <Link href="/scan" className="rounds-button rounds-primary"><ScanLine size={18}/>New scan</Link></div></div>
  {owner&&<div className="rounds-message">Filtered by officer account
    <button className="rounds-button" onClick={()=>{setOwner("");setPage(1);window.history.replaceState(null,"",window.location.pathname);}}>Show all officers</button>
    <Link href="/team">Back to team</Link></div>}
  {error&&<p role="alert" className="rounds-alert">{error}</p>}
  {message&&<p role="status" className="rounds-message">{message}</p>}
  {registry?.summary&&<section className="rounds-overview rounds-registry-summary" aria-label="Registry totals">
   {[
    ["Inspections",registry.summary.inspections],
    [reportMode?"Compliant":"Reviewed",reportMode?registry.summary.compliant:registry.summary.reviewed],
    ["With findings",registry.summary.findings],
    [reportMode?"Average reviewed score":"Pending review",reportMode?(registry.summary.average===null?"—":Math.round(registry.summary.average)+"%"):registry.summary.inspections-registry.summary.reviewed],
   ].map(([label,value])=><div className="rounds-card rounds-score" key={label}><p>{label}</p><h2>{value}</h2></div>)}
  </section>}
  <form className="rounds-card rounds-registry-tools" onSubmit={event=>{event.preventDefault();setPage(1);setSearch(query.trim());setActiveFilters({...filters});setError("");}}>
   <label><span>Search</span><input className="rounds-input" placeholder="Product, officer, location or inspection ID" value={query} onChange={event=>setQuery(event.target.value)}/></label>
   <label><span>Status</span><select className="rounds-input" value={status} onChange={event=>{setStatus(event.target.value);setPage(1);}}>
    <option value="">All inspections</option><option value="completed">Reviewed</option><option value="in-progress">In progress</option>
    <option value="violations">With findings</option><option value="compliant">Compliant</option><option value="non-compliant">Non-compliant</option>
   </select></label>
   <button className="rounds-button rounds-primary">Search</button>
   <details className="rounds-registry-filters">
    <summary>Officer, location and dates</summary>
    <div>
     {([["officer","Officer","text"],["location","Location","text"],["from","From date","date"],["to","Through date","date"]] as const)
      .map(([key,label,type])=><label key={key}><span>{label}</span><input className="rounds-input" type={type} value={filters[key]}
        onChange={event=>setFilters({...filters,[key]:event.target.value})}/></label>)}
     <button className="rounds-button" onClick={()=>{setPage(1);setFilters(emptyFilters);setActiveFilters(emptyFilters);}} type="button">Clear filters</button>
    </div>
   </details>
  </form>
  <section className="rounds-card rounds-chart rounds-registry">
   {registry?.items.length?<div className="rounds-table-frame"><table><thead><tr>{["Inspection","Officer / location","Date","Status","Score","Actions"].map(text=><th key={text}>{text}</th>)}</tr></thead>
    <tbody>{registry.items.map(item=><tr key={item.id}><td><Link href={"/inspection/"+item.id}>{item.product.name||"Package inspection"}</Link>
      <small>{item.product.manufacturer||"Manufacturer unavailable"}</small><small>{item.id}</small></td>
     <td>{item.inspector}<small>{item.location||"Location unavailable"}</small></td><td>{displayDate(item.date)}</td>
     <td><span className={"rounds-status "+(statusLabel(item)==="Compliant"?"passed":statusLabel(item)==="Non-compliant"?"failed":"needs_review")}>{statusLabel(item)}</span>
      {item._count.violations>0&&<small>{item._count.violations} findings</small>}</td>
     <td>{item.complianceScore==null?"—":item.complianceScore+"%"}</td>
     <td><div className="rounds-actions">{(reportMode?["pdf","csv","json"] as const:["pdf"] as const).map(format=><button className="rounds-button" key={format} disabled={busy===item.id}
       onClick={()=>exportFile(item,format)}><Download size={14}/>{format.toUpperCase()}</button>)}
      {!reportMode&&(user?.role==="admin"||user?.id===item.ownerId)&&<button className="rounds-button" aria-label={"Remove "+item.id} disabled={busy===item.id} onClick={()=>remove(item)}><Trash2 size={16}/></button>}</div></td>
    </tr>)}</tbody></table></div>:<p className="rounds-empty">{registry?"No matching inspections.":"Loading inspections…"}</p>}
   {registry&&<div className="rounds-pager"><span>{registry.total} {registry.total===1?"inspection":"inspections"}</span><div className="rounds-actions">
    <button className="rounds-button" aria-label="Previous page" disabled={page<2} onClick={()=>setPage(page-1)}><ChevronLeft size={17}/></button>
    <span>Page {page}</span><button className="rounds-button" aria-label="Next page" disabled={page*registry.perPage>=registry.total} onClick={()=>setPage(page+1)}><ChevronRight size={17}/></button></div></div>}
  </section>
 </main>;
}
