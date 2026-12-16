"use client";
import React from "react";
export default function TopBar({title,subtitle,action}:{title:string;subtitle?:string;action?:React.ReactNode}){
 return <header className="rounds-title rounds-registry-header"><div><h1>{title}</h1>{subtitle&&<p>{subtitle}</p>}</div>{action}</header>;
}
