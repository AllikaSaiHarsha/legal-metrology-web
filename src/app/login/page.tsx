"use client";
import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { ScanLine } from "lucide-react";

export default function Login() {
 const [email,setEmail]=useState("");
 const [password,setPassword]=useState("");
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [ready,setReady]=useState(false);
 useEffect(()=>setReady(true),[]);
 async function submit(demo=false) {
  setBusy(true);setError("");
  try{
   const result=await signIn("credentials",{redirect:false,email,password,demo:demo?"1":"0"});
   if(!result?.ok)throw new Error(demo?"Demo workspace unavailable.":"Check your email and password.");
   const next=new URLSearchParams(location.search).get("callbackUrl");
   const callback=next?new URL(next,location.origin):null;
   location.assign(callback?.origin===location.origin?callback.pathname+callback.search:"/");
  }catch(err){setError((err as Error).message);setBusy(false);}
 }
 return <main className="rounds-login">
 <section><ScanLine size={37}/><h1>LegalMetrics</h1><p>Package inspections and field visits for Legal Metrology officers.</p></section>
 <form className="rounds-card rounds-settings" onSubmit={e=>{e.preventDefault();void submit();}}>
 <h2>Officer sign-in</h2><div className="rounds-fields">
 <label>Officer email<input required disabled={!ready} type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)}/></label>
 <label>Password<input required disabled={!ready} type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
 {error&&<p className="rounds-alert" role="alert">{error}</p>}
 <button className="rounds-button rounds-primary" disabled={busy||!ready}>{busy?"Signing in…":"Sign in"}</button>
 {process.env.NEXT_PUBLIC_ROUNDS_DEMO==="1"&&<button type="button" className="rounds-button" onClick={()=>submit(true)} disabled={busy||!ready}>Open sample workspace</button>}
 </div></form></main>;
}
