import { Suspense } from "react";
import RoundsScanner from "@/components/RoundsScanner";

export default function ScanPage() {
 return <Suspense fallback={<p className="rounds-page">Opening scanner…</p>}><RoundsScanner/></Suspense>;
}
