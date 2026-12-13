import { Suspense } from "react";
import RoundsScanner from "@/components/RoundsScanner";

export default async function InspectionPage({params}:{params:Promise<{id:string}>}) {
 const {id}=await params;
 return <Suspense fallback={<p className="rounds-page">Loading inspection…</p>}><RoundsScanner inspectionId={id}/></Suspense>;
}
