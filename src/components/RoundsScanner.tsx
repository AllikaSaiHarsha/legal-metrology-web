"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, Camera, ChevronLeft, ChevronRight, FileDown, ImagePlus, ScanLine, ZoomIn, ZoomOut } from "lucide-react";
import { InspectionDetail, request, submitInspection } from "@/lib/rounds/client";
import type { Declaration, Outcome } from "@/lib/rounds/types";
import { downloadInspection } from "@/lib/rounds/report";
import { useSearchParams } from "next/navigation";

const names = ["Front", "Back", "Side", "Nutrition", "Top", "Base", "Detail"];
const statusLabels: Record<Outcome, string> = { passed: "Passed", failed: "Failed", needs_review: "Needs review", not_applicable: "N/A" };
type LocalPanel = { id: string; file: File; label: string; url: string };

export default function RoundsScanner({ inspectionId }: {inspectionId?: string}) {
 const params = useSearchParams();
 const [id, setId] = useState(inspectionId);
 const [record, setRecord] = useState<InspectionDetail | null>(null);
 const [files, setFiles] = useState<LocalPanel[]>([]);
 const [active, setActive] = useState(0);
 const [zoom, setZoom] = useState(1);
 const [boxes, setBoxes] = useState(true);
 const [selected, setSelected] = useState<Declaration | null>(null);
 const [origin, setOrigin] = useState("");
 const [location, setLocation] = useState("");
 const [busy, setBusy] = useState(false);
 const [uploaded, setUploaded] = useState(0);
 const [error, setError] = useState("");
 const [notice, setNotice] = useState("");
 const [autoSave,setAutoSave]=useState(true);
 useEffect(()=>{void request<{autoSave?:boolean}>("/me/preferences").then(value=>setAutoSave(value.autoSave??true)).catch(()=>undefined);},[]);
 const [original, setOriginal] = useState("");
 const [reason, setReason] = useState("");
 const [editOutcome, setEditOutcome] = useState<Outcome>("passed");
 const [editProduct, setEditProduct] = useState(false);
 const [revisions,setRevisions] = useState<{revision:number;createdAt:string}[]>([]);
 const [reportRevision,setReportRevision] = useState("");
 const [meta, setMeta] = useState({ name: "", manufacturer: "", batchNo: "", location: "" });
 const [operation,setOperation] = useState<string|null>(null);
 const fileInput = useRef<HTMLInputElement>(null);
 const replacementInput = useRef<HTMLInputElement>(null);
 const [replacementOperation,setReplacementOperation] = useState<{panelId:string;file:File;id:string}|null>(null);
 const panels = id ? record?.panels || [] : files;
 const activePanel = panels[active];
 const imageUrl = activePanel?.url || record?.legacyImage;
 const analysis = record?.assessment;
 const analysisReady = !!record && ["complete", "failed"].includes(record.analysisState);
 const historical = record?.analysisState === "legacy";
 const observations = analysis?.fields.flatMap(field => field.observations.filter(o => o.panelId === activePanel?.id && o.box)) || [];

 const load = useCallback(async (recordId: string) => {
   const data = await request<InspectionDetail>("/inspections/" + recordId);
   setRecord(data);
   return data;
 }, []);

 useEffect(() => {
  if (!id) return;
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout>;
  let attempts = 0;
  async function poll() {
   try {
    const next = await request<InspectionDetail>("/inspections/" + id);
    if (cancelled) return;
    setRecord(next);
    if (["queued", "running"].includes(next.analysisState)) timer = setTimeout(poll, ++attempts < 8 ? 1250 : 4000);
   } catch (error) { if (!cancelled) setError((error as Error).message); }
  }
  void poll();
  return () => { cancelled = true; clearTimeout(timer); };
 }, [id]);
 const move = useCallback((offset: number) => {
  setActive(index => panels.length ? (index + offset + panels.length) % panels.length : 0);
  setZoom(1);
 }, [panels.length]);
 useEffect(() => {
  const keys = (e: KeyboardEvent) => {
   if (e.altKey || e.metaKey || e.ctrlKey || /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement)?.tagName)) return;
   if (e.key === "ArrowLeft" || e.key === "ArrowRight") move(e.key === "ArrowLeft" ? -1 : 1);
  };
  window.addEventListener("keydown", keys);
  return () => window.removeEventListener("keydown", keys);
 }, [move]);
 const localFiles = useRef(files);
 useEffect(() => { localFiles.current = files; }, [files]);
 useEffect(() => () => localFiles.current.forEach(file => URL.revokeObjectURL(file.url)), []);

 function add(list: FileList | File[]) {
  if (id || busy || operation) return;
  const incoming = Array.from(list);
  const valid = incoming.filter(file => ["image/jpeg","image/png","image/webp"].includes(file.type) && file.size <= 16 * 1024 * 1024);
  setError(valid.length !== incoming.length ? "Use JPEG, PNG or WebP files up to 16 MB." : "");
  setFiles(prev => [...prev, ...valid.slice(0, 24 - prev.length).map((file, index) => ({
   id: crypto.randomUUID(), file, label: names[prev.length + index] || "Detail " + (prev.length + index + 1), url: URL.createObjectURL(file),
  }))]);
 }
 async function submit() {
  if (!files.length || busy) return;
  setBusy(true); setError(""); setNotice("");
  const operationId=operation ?? crypto.randomUUID();
  setOperation(operationId);
  try {
   const next = await submitInspection(operationId, files, params.get("visit"), location,
    origin ? { country_of_origin: origin } : {}, setUploaded);
   setId(next);
   setNotice("Photos received. Analysis will appear here.");
  } catch (error) { setError((error as Error).message); }
  finally { setBusy(false); }
 }
 async function replacePhoto(file:File) {
  if(!record||!activePanel||busy)return;
  const panelId=activePanel.id;
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>16*1024*1024){setError("Use JPEG, PNG or WebP files up to 16 MB.");return;}
  setBusy(true);setError("");
  const replacement = replacementOperation?.panelId===panelId&&replacementOperation.file===file ? replacementOperation : {panelId,file,id:crypto.randomUUID()};
  setReplacementOperation(replacement);
  try{
   const sha256=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join("");
   const path="/inspections/"+record.id+"/replace/"+panelId;
   const slot=await request<{id:string;uploaded:boolean;url?:string;headers?:HeadersInit}>(path,"POST",{panel:{id:replacement.id,label:activePanel.label,mime:file.type,sha256,byteLength:file.size}});
   if(!slot.uploaded&&slot.url){const sent=await fetch(slot.url,{method:"PUT",headers:slot.headers,body:file});if(!sent.ok&&sent.status!==412)throw new Error("Replacement upload failed. Retry the replacement.");}
   await request(path,"POST",{commitId:slot.id});
   for(let attempt=0;attempt<45;attempt++){
    const next=await load(record.id);
    if(!["queued","running"].includes(next.analysisState))break;
    await new Promise(resolve=>setTimeout(resolve,1500));
   }
   setReplacementOperation(null);setSelected(null);
  }catch(err){setError((err as Error).message);}
  finally{setBusy(false);}
 }
 function choose(field: Declaration) {
  setSelected(field); setOriginal(field.value || ""); setReason("");
  setEditOutcome(field.outcome === "needs_review" ? "passed" : field.outcome);
  const index = panels.findIndex(p => field.observations.some(o => o.panelId === p.id && o.box));
  if (index >= 0) { setActive(index); setZoom(1); }
 }
 async function update(action: string, body: object) {
  if (!record || busy) return;
  setBusy(true); setError(""); setNotice("");
  try {
   await request("/inspections/" + record.id + "/" + action, "POST", body);
   await load(record.id);
   if (action === "retry") {
    for (let attempt = 0; attempt < 45; attempt++) {
     await new Promise(resolve => setTimeout(resolve, 1600));
     const result = await load(record.id);
     if (!["queued","running"].includes(result.analysisState)) break;
    }
   }
   setSelected(null); setEditProduct(false);
   setNotice(action === "reviews" ? "Inspection saved" : "Photo retry requested");
  } catch (error) { setError((error as Error).message); }
  finally { setBusy(false); }
 }
 function reset() {
  files.forEach(file => URL.revokeObjectURL(file.url));
  setOperation(null);
  setId(undefined); setRecord(null); setFiles([]); setError(""); setNotice(""); setActive(0); setZoom(1); setSelected(null); setUploaded(0);
 }
 async function exportFile(kind: "pdf" | "json" | "csv") {
   if (!record) return;
   setError("");
   try {
    const snapshot=reportRevision ? await request<InspectionDetail>("/inspections/"+record.id+"/reports/"+reportRevision) : record;
    await downloadInspection(snapshot, kind);
   }
   catch (error) { setError((error as Error).message); }
 }
 function reorder(offset: number) {
  const target = active + offset;
  if (target < 0 || target >= files.length) return;
  setFiles(previous => { const next = [...previous]; [next[active], next[target]] = [next[target], next[active]]; return next; });
  setActive(target);
 }

 return <main className="rounds-page">
  <div className="rounds-title"><div><p className="rounds-kicker">{inspectionId ? "Inspection record" : "Package scanner"}</p>
   <h1>{record?.product.name || "Scan a package"}</h1>{record?.id && <p>{record.id} · {record.inspector}</p>}</div>
   {inspectionId ? <a className="rounds-button" href="/inspections">Inspection history</a> :
    <button className="rounds-button" disabled={busy} onClick={reset}>New inspection</button>}</div>
  {error && <div role="alert" className="rounds-alert"><AlertTriangle size={18}/>{error}</div>}
  {notice && <p role="status" className="rounds-message">{notice}</p>}
  <div className="rounds-inspection">
   <section className="rounds-card rounds-score">
    <h2>Rule 6 scorecard</h2>
    {!id && <div className="rounds-fields"><p>Capture the front and back of the pack. Add close-ups where the declarations are difficult to read.</p>
     <label>Inspection location<input value={location} onChange={e => setLocation(e.target.value)} placeholder="Optional"/></label>
     <label>Package origin<select value={origin} onChange={e => setOrigin(e.target.value)}><option value="">Unknown</option><option value="not_applicable">Domestic</option><option value="applicable">Imported</option></select></label>
     {!autoSave&&<p>Confirm upload to analyze and save these photos.</p>}
     <button className="rounds-button rounds-primary" onClick={()=>{if(autoSave||window.confirm("Upload these photos to analyze and save them?"))void submit();}} disabled={busy || !files.length}><ScanLine size={18}/>{busy ? "Uploading " + uploaded + " of " + files.length : "Analyze package"}</button></div>}
    {historical && <p>Historical inspection. The original assessment fields are shown as recorded.</p>}
    {historical && record?.detections?.map(d => <div className="rounds-declaration" key={d.id}><span><b>{d.category || "Declaration"}</b><small>{d.label}</small></span><span>{d.status}</span></div>)}
    {id && !analysis && !historical && <p role="status">{record?.analysisState === "failed" ? "Analysis needs attention. Retry the affected photos." : "Waiting for analysis…"}</p>}
    {analysis && <>
     <div className="rounds-score-summary">{Object.entries(analysis.counts).map(([k,n]) =>
      <span className={"rounds-status " + k} key={k}>{n} {statusLabels[k as Outcome]}</span>)}</div>
     <p>{analysis.score === null ? "Score unavailable" : analysis.score + "% · " + (analysis.provisional ? "Provisional" : "Applicable declarations")}</p>
     <div className="rounds-declarations">{analysis.fields.map(field => <button key={field.id} onClick={() => choose(field)}
      aria-pressed={selected?.id === field.id} className="rounds-declaration">
       <span><b>{field.label}</b><small>{field.value || field.reason}</small></span><span className={"rounds-status " + field.outcome}>{statusLabels[field.outcome]}</span></button>)}</div>
     <p className="rounds-caption">{analysis.fields.reduce((sum, field) => sum + Math.max(0, field.observations.filter(obs => obs.text === field.value).length - 1), 0)} repeated readings with matching values</p>
     {selected && <div className="rounds-fields"><h3>{selected.label}</h3><p>{selected.reason}</p>
      {selected.observations.map(obs => <button className="rounds-button" key={obs.id} onClick={() => {
       const index = panels.findIndex(p => p.id === obs.panelId); if (index >= 0) setActive(index); setOriginal(obs.text);
      }}>{obs.text} · {panels.find(p => p.id === obs.panelId)?.label}</button>)}
      <label>Review outcome<select value={editOutcome} onChange={e => setEditOutcome(e.target.value as Outcome)}>
       {Object.entries(statusLabels).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label>
      <label>Corrected or confirmed value<input value={original} onChange={e => setOriginal(e.target.value)}/></label>
      <label>Reason<input value={reason} onChange={e => setReason(e.target.value)}/></label>
      <button className="rounds-button rounds-primary" disabled={!analysisReady || busy || !reason.trim()} onClick={() => update("reviews", {
        revision: record?.revision, field: selected.id, outcome: editOutcome, value: original.trim() || undefined, reason,
        observationId: selected.observations.find(o => o.panelId === activePanel?.id && o.text === original)?.id,
      })}>Save declaration review</button></div>}
    </>}
    {record?.violations?.length ? <details><summary>Inspection findings</summary>{record.violations.map(v=><div key={v.id} className="rounds-declaration"><span><b>{v.ruleTitle}</b><small>{v.description} · {v.remediation}</small></span><span>{v.status}</span></div>)}</details> : null}
    {record && <div className="rounds-fields">
      <div className="rounds-actions"><button className="rounds-button rounds-primary" disabled={busy || !analysisReady} onClick={() => update("reviews", { revision: record.revision, finalize: true })}>Save inspection</button>
       <button className="rounds-button" disabled={!analysisReady} onClick={() => { setMeta({ name: record.product.name, manufacturer: record.product.manufacturer, batchNo: record.product.batchNo, location: record.location }); setEditProduct(!editProduct); }}>Edit product</button></div>
      {editProduct && <div className="rounds-fields">{Object.entries(meta).map(([key, value]) => <label key={key}>{({ name: "Product", manufacturer: "Manufacturer", batchNo: "Batch", location: "Location" } as Record<string, string>)[key]}<input value={value} onChange={e => setMeta({ ...meta, [key]: e.target.value })}/></label>)}
       <button className="rounds-button" disabled={busy} onClick={() => update("reviews", { ...meta, revision: record.revision })}>Save product details</button></div>}
      {analysis&&<div className="rounds-fields"><button className="rounds-button" onClick={()=>request<typeof revisions>("/inspections/"+record.id+"/reports")
       .then(setRevisions).catch(error=>setError(error.message))}>Report revisions</button>
       {revisions.length>0&&<label>Export revision<select value={reportRevision} onChange={event=>setReportRevision(event.target.value)}>
        <option value="">Current inspection</option>{revisions.map(item=><option key={item.revision} value={item.revision}>Revision {item.revision} · {new Date(item.createdAt).toLocaleString("en-IN")}</option>)}
       </select></label>}</div>}
      {(analysis || record.analysisState === "legacy") && <div className="rounds-actions">{(["pdf","csv","json"] as const).map(kind => <button className="rounds-button" key={kind} onClick={() => exportFile(kind)}><FileDown size={16}/>{kind.toUpperCase()}</button>)}</div>}
      {record.reviews.length > 0 && <details><summary>Review history</summary>{record.reviews.map(review =>
       <p key={review.id}>{review.field.replaceAll("_"," ")} · {review.value.reason} · {review.actorId} · {new Date(review.createdAt).toLocaleString("en-IN")}</p>)}</details>}
    </div>}
   </section>
   <section className="rounds-card rounds-evidence" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); add(e.dataTransfer.files); }}>
    <div className="rounds-evidence-top"><h2>Package photos</h2><div className="rounds-actions">
     <button aria-pressed={boxes} onClick={() => setBoxes(!boxes)}>Highlight {boxes ? "on" : "off"}</button>
     <button aria-label="Zoom out" onClick={() => setZoom(Math.max(1, zoom - .25))}><ZoomOut size={18}/></button>
     <button aria-label="Fit photo" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
     <button aria-label="Zoom in" onClick={() => setZoom(Math.min(3, zoom + .25))}><ZoomIn size={18}/></button></div></div>
    <div className="rounds-viewer">{imageUrl ? <div className="rounds-photo-wrap" style={{ transform: "scale(" + zoom + ")" }}>
      {/* Evidence comes from authenticated application endpoints or local objects. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imageUrl} alt={activePanel?.label || "Historical package evidence"} onError={() => setError("This evidence image could not be loaded.")}/>
      {boxes && <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden>{historical && record?.detections?.filter(d => d.boxWidth>0 && d.boxHeight>0).map(d=><rect key={d.id} x={d.boxX} y={d.boxY} width={d.boxWidth} height={d.boxHeight} stroke="#18794e" strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none"/>)}{observations.map(o =>
        <rect key={o.id} x={o.box!.x} y={o.box!.y} width={o.box!.width} height={o.box!.height} vectorEffect="non-scaling-stroke"
         stroke={o.field === selected?.id ? "#ffcf52" : "#18794e"} strokeWidth={o.field === selected?.id ? "4" : "2"} fill="none"/>)}</svg>}</div>
      : <div className="rounds-drop"><Camera size={42}/><h3>{id ? "Evidence unavailable" : "Add package photos"}</h3><p>{id ? "No viewable photo is attached to this panel." : "Drop images here or choose files."}</p>
       {!id && <button className="rounds-button rounds-primary" onClick={() => fileInput.current?.click()}><ImagePlus size={18}/>Choose photos</button>}</div>}</div>
    <input type="file" ref={fileInput} hidden accept="image/jpeg,image/png,image/webp" multiple onChange={e => { if (e.target.files) add(e.target.files); e.target.value = ""; }}/>
    <div className="rounds-film"><button aria-label="Previous photo" onClick={() => move(-1)} disabled={panels.length < 2}><ChevronLeft size={19}/></button>
      {panels.map((p, i) => <button key={p.id} onClick={() => {setActive(i);setZoom(1);}} aria-pressed={active === i}>{p.label}{"state" in p && p.state === "failed" ? " · Retry" : ""}</button>)}
     <button aria-label="Next photo" onClick={() => move(1)} disabled={panels.length < 2}><ChevronRight size={19}/></button>
     {!id && <button aria-label="Add photos" disabled={!!operation} onClick={() => fileInput.current?.click()}><ImagePlus size={19}/></button>}</div>
    {!id && files.length > 0 && !operation && <div className="rounds-film">
     <button onClick={() => reorder(-1)} aria-label="Move photo earlier"><ArrowUp size={16}/></button><button onClick={() => reorder(1)} aria-label="Move photo later"><ArrowDown size={16}/></button>
     <button onClick={() => { URL.revokeObjectURL(files[active].url); setFiles(files.filter((_,i) => active !== i)); setActive(Math.max(0, active - 1)); }}>Remove photo</button></div>}
    {record&&activePanel&&analysisReady&&<div className="rounds-film">
      <input type="file" ref={replacementInput} hidden accept="image/jpeg,image/png,image/webp" onChange={e=>{const picked=e.target.files?.[0];if(picked)void replacePhoto(picked);e.target.value="";}}/>
      <button disabled={busy} onClick={()=>replacementInput.current?.click()}>Replace photo</button>
      {replacementOperation&&<button disabled={busy} onClick={()=>replacePhoto(replacementOperation.file)}>Retry replacement upload</button>}
      {record.panels[active]?.state==="failed"&&<button disabled={busy} onClick={()=>update("retry",{panelIds:[activePanel.id]})}>Retry analysis</button>}
    </div>}
   </section>
  </div>
 </main>;
}
