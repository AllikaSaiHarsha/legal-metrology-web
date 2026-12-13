"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { request } from "@/lib/rounds/client";
import type { Stop } from "@/lib/rounds/types";

type Officer = { id: string; name: string; role: string };
type Visit = { id: string; completedAt: string | null; inspections: { id:string; analysisState: string; product:{ name:string }; upload?: {receipt?: {id:string}} }[] };
type Route = { id: string; name: string; date: string; revision: number; assigneeId: string; stops: (Stop & {id:string; visit: Visit | null})[] };
const blank = () => ({ name: "", date: new Date().toLocaleDateString("sv-SE", {timeZone:"Asia/Kolkata"}), assigneeId: "", stops: [{ name: "", address: "", ordinal: 0, expected: 1, latitude: null, longitude: null }] as Stop[], id: undefined as string | undefined, revision: 0 });
function RouteMap({stops, active, choose}: {stops:Route["stops"]; active?:string; choose:(id:string)=>void}) {
 const host = useRef<HTMLDivElement>(null);
 const map = useRef<maplibregl.Map>(null);
 const [failed, setFailed] = useState(false);
 const style = process.env.NEXT_PUBLIC_ROUNDS_MAP_STYLE;
 const chooseRef = useRef(choose);
 useEffect(() => { chooseRef.current = choose; },[choose]);
 const locations = stops.filter(s => s.latitude !== null && s.longitude !== null);
 const ready = !!style && locations.length > 0;
 useEffect(() => {
  if (!ready || !style || !host.current) return;
  let view: maplibregl.Map;
  try {
   maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
   view = new maplibregl.Map({ container:host.current, style, center:[locations[0].longitude!, locations[0].latitude!], zoom:12 });
   map.current = view;
  } catch {
   setFailed(true);
   return;
  }
  const fail = () => setFailed(true);
  view.on("error", fail);
  const pins = locations.map(stop => {
   const element = document.createElement("button");
   element.className = "rounds-pin";
   element.textContent = String(stop.ordinal + 1);
   element.setAttribute("aria-label", stop.name);
   element.onclick = () => chooseRef.current(stop.id);
   return new maplibregl.Marker({element}).setLngLat([stop.longitude!, stop.latitude!]).addTo(view);
  });
  if (locations.length > 1) {
   const bounds = new maplibregl.LngLatBounds();
   locations.forEach(stop => bounds.extend([stop.longitude!,stop.latitude!]));
   view.fitBounds(bounds,{padding:64,duration:0,maxZoom:15});
  }
  return () => { view.off("error", fail); pins.forEach(pin => pin.remove()); view.remove(); map.current = null; };
  // Rebuild pins only when the saved stops change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[stops,ready,style]);
 useEffect(() => {
  const stop = stops.find(s => s.id === active && s.latitude !== null && s.longitude !== null);
  if (stop && map.current) map.current.jumpTo({center:[stop.longitude!,stop.latitude!]});
 },[stops,active]);
 return ready && !failed ? <div ref={host} className="rounds-map" aria-label="Assigned shop pins"/> :
  <div className="rounds-map-message">{ready ? "Map unavailable. Use the ordered stops." : "A configured map and saved shop coordinates are needed to show pins."}</div>;
}

export default function VisitsPage() {
 const [routes,setRoutes] = useState<Route[]>([]);
 const [officers,setOfficers] = useState<Officer[]>([]);
 const [user,setUser] = useState<Officer>();
 const [routeId,setRouteId] = useState("");
 const [stopId,setStopId] = useState("");
 const [form,setForm] = useState<ReturnType<typeof blank>>();
 const [error,setError] = useState("");
 const [busy,setBusy] = useState(false);
 const route = routes.find(r => r.id === routeId) || routes[0];
 const stop = route?.stops.find(s => s.id === stopId) || route?.stops[0];
 async function reload() {
  try { setRoutes(await request<Route[]>("/routes")); }
  catch (error) {setError((error as Error).message);}
 }
 useEffect(() => {
  void reload();
  void request<Officer>("/me").then(value => {
   setUser(value);
   if(value.role === "admin") void fetch("/api/db/users").then(resp => resp.json()).then(setOfficers).catch(() => undefined);
  }).catch(error => setError(error.message));
 },[]);
 function edit(index: number, values: Partial<Stop>) {
  if (form) setForm({ ...form, stops: form.stops.map((s,i) => i === index ? {...s,...values} : s) });
 }
 async function save() {
  if(!form) return;
  setBusy(true);setError("");
  try {
   const saved=await request<Route>(form.id ? "/routes/"+form.id : "/routes", form.id ? "PATCH":"POST",form);
   setForm(undefined);setRouteId(saved.id);await reload();
  } catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }
 async function visit(complete = false) {
  if(!stop) return;
  setBusy(true);setError("");
  try {
   await request(complete && stop.visit ? "/visits/"+stop.visit.id+"/commit" : "/visits","POST",complete ? {} : {stopId:stop.id});
   await reload();
  } catch(error){setError((error as Error).message);}
  finally{setBusy(false);}
 }
 return <main className="rounds-page"><div className="rounds-title"><div><p className="rounds-kicker">Field operations</p><h1>Visits</h1><p>Follow a route or start a standalone package scan.</p></div>
 <div className="rounds-actions">{user?.role==="admin"&&<button className="rounds-button" onClick={()=>setForm(blank())}>Create route</button>}<Link className="rounds-button rounds-primary" href="/scan">Scan a package</Link></div></div>
 {error&&<p role="alert" className="rounds-alert">{error}</p>}
 {form&&<form className="rounds-card rounds-visit-list rounds-fields" onSubmit={e=>{e.preventDefault();void save();}}>
 <h2>{form.id?"Edit route":"New route"}</h2>
 <div className="rounds-stop-form"><label>Route name<input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
 <label>Date<input required type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label>
 <label>Inspector<select required value={form.assigneeId} onChange={e=>setForm({...form,assigneeId:e.target.value})}><option value="">Choose inspector</option>{officers.map(o=><option key={o.id} value={o.id}>{o.name||o.id}</option>)}</select></label></div>
 {form.stops.map((s,i)=><fieldset key={s.id||i} className="rounds-stop-form"><legend>Stop {i+1}</legend>
 <label>Shop<input required value={s.name} onChange={e=>edit(i,{name:e.target.value})}/></label><label>Address<input required value={s.address} onChange={e=>edit(i,{address:e.target.value})}/></label>
 <label>Latitude<input type="number" step="any" min="-90" max="90" value={s.latitude??""} onChange={e=>edit(i,{latitude:e.target.value?Number(e.target.value):null})}/></label>
 <label>Longitude<input type="number" step="any" min="-180" max="180" value={s.longitude??""} onChange={e=>edit(i,{longitude:e.target.value?Number(e.target.value):null})}/></label>
 <label>Expected scans<input type="number" min="0" max="999" value={s.expected} onChange={e=>edit(i,{expected:Number(e.target.value)})}/></label>
 <button type="button" className="rounds-button" disabled={i===0} onClick={()=>{const next=[...form.stops];[next[i-1],next[i]]=[next[i],next[i-1]];setForm({...form,stops:next});}}>Move earlier</button>
 <button type="button" className="rounds-button" disabled={form.stops.length===1} onClick={()=>setForm({...form,stops:form.stops.filter((_,index)=>index!==i)})}>Remove stop</button></fieldset>)}
 <div className="rounds-actions"><button type="button" className="rounds-button" onClick={()=>setForm({...form,stops:[...form.stops,...blank().stops]})}>Add stop</button>
 <button disabled={busy} className="rounds-button rounds-primary">Save route</button><button type="button" className="rounds-button" onClick={()=>setForm(undefined)}>Cancel</button></div></form>}
 {!route ? <p className="rounds-card rounds-visit-list">{user?"No assigned routes. The scanner is available for standalone work.":"Loading visits…"}</p> : <div className="rounds-visit-layout">
 <section className="rounds-card rounds-visit-list"><div className="rounds-fields"><label>Assigned route<select value={route.id} onChange={e=>{setRouteId(e.target.value);setStopId("");}}>{routes.map(r=><option key={r.id} value={r.id}>{r.name} · {r.date}</option>)}</select></label>
 {user?.role==="admin"&&<button className="rounds-button" onClick={()=>setForm(route)}>Edit or reassign route</button>}</div>
 <h2>{route.name}</h2><p>{route.stops.filter(s=>s.visit?.completedAt).length} of {route.stops.length} completed</p>
 {route.stops.map(s=><button key={s.id} className="rounds-stop" aria-pressed={s.id===stop?.id} onClick={()=>setStopId(s.id)}>
 <span className="rounds-pin">{s.ordinal+1}</span><span><b>{s.name}</b><small>{s.address}</small></span><small>{s.visit?.completedAt?"Complete":s.visit?"In progress":"Assigned"}</small></button>)}</section>
 <section className="rounds-card"><RouteMap key={route.id} stops={route.stops} active={stop?.id} choose={setStopId}/>{stop&&<div className="rounds-stop-actions"><h2>{stop.name}</h2><p>{stop.address} · {stop.visit?.inspections.length||0} of {stop.expected} scans</p>
 <div className="rounds-actions">{!stop.visit ? <button className="rounds-button rounds-primary" onClick={()=>visit()} disabled={busy}>Start visit</button> : !stop.visit.completedAt&&<>
 <Link className="rounds-button rounds-primary" href={"/scan?visit="+encodeURIComponent(stop.visit.id)}>Scan at this stop</Link><button className="rounds-button" disabled={busy} onClick={()=>visit(true)}>Complete visit</button></>}
 {stop.latitude!==null&&stop.longitude!==null&&<a className="rounds-button" target="_blank" rel="noreferrer" href={"https://www.google.com/maps/dir/?api=1&destination="+encodeURIComponent(stop.latitude+","+stop.longitude)}>Directions</a>}</div>
 {stop.visit?.inspections.map(i=><div className="rounds-stop" key={i.id}><Link href={"/inspection/"+i.id}>{i.product.name||"Inspection"}</Link><span>{i.upload?.receipt ? "Received" : "Waiting for receipt"} · {i.analysisState}</span></div>)}</div>}</section></div>}
 </main>;
}
