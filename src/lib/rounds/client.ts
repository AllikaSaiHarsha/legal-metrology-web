import type { Assessment, PanelResult, PanelSpec } from "./types";

export interface InspectionDetail {
 id: string; revision: number; analysisState: string; status: string; inspector: string; date: string; location: string;
 product: { name: string; manufacturer: string; batchNo: string; netQuantity: string; mrp: number | null };
 isDemo?: boolean;
 assessment: Assessment | null;
 panels: Array<PanelSpec & { state: string; url: string | null; result: PanelResult | null }>;
 reviews: Array<{ id: string; actorId: string; field: string; createdAt: string; value: { reason: string; value?: string; original?: string } }>;
 legacyImage: string | null;
 violations?: {id:string; ruleTitle:string; description:string; remediation:string; status:string}[];
 detections?: {id:string; category:string|null; label:string; status:string; boxX:number; boxY:number; boxWidth:number; boxHeight:number}[];
}
export class RequestError extends Error {
 constructor(readonly status: number, message: string) { super(message); }
}

export async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
 const response = await fetch("/api/v2" + path, { method, cache: "no-store",
   ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
 const value = await response.json();
 if (!response.ok) throw new RequestError(response.status, value.error || "Request could not be completed");
 return value;
}

export async function submitInspection(operationId: string, files: Array<{id: string; file: File; label: string}>,
 visitId: string | null, location: string, applicability: Record<string, string>, progress: (done: number) => void) {
 const { id, receipt } = await request<{id: string; receipt: unknown}>("/inspections", "POST", { operationId, visitId, location, applicability });
 if (!receipt) {
  const panels = await Promise.all(files.map(async ({id, file, label}) => {
    const buffer = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    const sha256 = Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, "0")).join("");
    return {id, label, mime: file.type, byteLength: file.size, sha256};
  }));
  const { uploads } = await request<{uploads: Array<{id: string; uploaded: boolean; url: string; headers: HeadersInit}>}>("/inspections/" + id + "/panels", "POST", { panels });
  for (const [index, upload] of uploads.entries()) {
   if (!upload.uploaded) {
    const response = await fetch(upload.url, { method: "PUT", headers: upload.headers, body: files.find(file => file.id === upload.id)?.file });
    if (!response.ok && response.status !== 412) throw new Error("Photo upload failed. Retry to resume.");
   }
   progress(index + 1);
  }
  await request("/inspections/" + id + "/commit", "POST", {});
 }
 return id;
}
