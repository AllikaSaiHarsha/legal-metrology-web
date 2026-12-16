import type { InspectionDetail } from "./client";

const safe = (s: unknown) => s === null || s === undefined || s === "" ? "Unavailable" : String(s);
const valueText = (s: unknown) => safe(s).replaceAll("₹", "INR ");
function downloadFile(name: string, value: string, type: string) {
 const url = URL.createObjectURL(new Blob([value], { type }));
 const link = document.createElement("a");
 link.href = url; link.download = name; link.click();
 setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const csvCell = (v: unknown) => {
 const text = safe(v);
 return '"' + (/^[=+@\-\t\r]/.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"';
};

export async function downloadInspection(record: InspectionDetail, kind: "pdf"|"csv"|"json") {
 const name = "inspection-" + record.id + "-r" + record.revision;
 if (kind === "json") { downloadFile(name + ".json", JSON.stringify(record, null, 2), "application/json"); return; }
 const assessment = record.assessment;
 const rows = assessment?.fields.map(field => [field.label, field.outcome.replaceAll("_", " "), field.value, field.reason]) || record.detections?.map(d=>[d.category,d.status,d.label,"Historical reading"]) || [];
 if (kind === "csv") {
  const records = [["Inspection", "Revision", "Inspector", "Date", "Product", "Score", "Declaration", "Outcome", "Value", "Reason"],
   ...rows.map(row => [record.id, record.revision, record.inspector, record.date, record.product.name, assessment?.score, ...row])];
  downloadFile(name + ".csv", "\ufeff" + records.map(row => row.map(csvCell).join(",")).join("\r\n"), "text/csv;charset=utf-8"); return;
 }
 const [{ jsPDF }, { default: table }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
 const doc = new jsPDF();
 doc.setFillColor(16,62,49); doc.rect(0,0,210,37,"F"); doc.setTextColor(255,255,255);
 doc.setFontSize(21); doc.text("LegalMetrics", 14, 15);
 doc.setFontSize(12); doc.text(record.status === "completed" ? "Rule 6 inspection report" : "Draft inspection report", 14, 26);
 doc.setTextColor(21,49,39); doc.setFontSize(10);
 if(record.isDemo)doc.text("DEMONSTRATION REPORT",14,40);
 table(doc, { startY: 43, theme: "plain", body: [
  ["Inspection", record.id + " / Revision " + record.revision, "Captured", valueText(record.date)],
  ["Inspector", valueText(record.inspector), "Location", valueText(record.location)],
  ["Product", valueText(record.product.name), "Manufacturer", valueText(record.product.manufacturer)],
  ["Batch", valueText(record.product.batchNo), "Net quantity", valueText(record.product.netQuantity)],
  ["Compliance", valueText(assessment?.verdict?.replaceAll("_"," ")), "Score", assessment?.score == null ? "Unavailable" : assessment.score + "%" + (assessment.provisional ? " provisional" : "")],
 ] });
 table(doc, { head: [["Declaration", "Outcome", "Value", "Evidence / reason"]], body: rows.map(row => row.map(valueText)),
  headStyles: { fillColor: [18,89,64] }, styles: { fontSize: 8 } });
 if (record.violations?.length) table(doc, {head:[["Finding","Status","Description","Remediation"]], body:record.violations.map(v=>[v.ruleTitle,v.status,v.description,v.remediation].map(valueText))});
 const photos = record.panels.length ? record.panels : record.legacyImage ? [{id:"legacy",label:"Historical photo",url:record.legacyImage}] : [];
 for (const panel of photos) {
  if (!panel.url) continue;
  doc.addPage(); doc.text(panel.label + " evidence", 14, 16);
  try {
   const image = new Image();
   image.src = panel.url;
   await image.decode();
   const scale = Math.min(180 / image.naturalWidth, 227 / image.naturalHeight);
   const width = image.naturalWidth * scale; const height = image.naturalHeight * scale;
   const canvas = document.createElement("canvas");
   const bitmapScale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
   canvas.width = Math.round(image.naturalWidth * bitmapScale); canvas.height = Math.round(image.naturalHeight * bitmapScale);
   canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
   doc.addImage(canvas.toDataURL("image/jpeg", .82), "JPEG", 14, 24, width, height);
   doc.setDrawColor(18,89,64);
   for (const obs of assessment?.fields.flatMap(field => field.observations) || []) {
    if (obs.panelId === panel.id && obs.box) {
     const box = obs.box;
     doc.rect(14 + box.x * width / 1000, 24 + box.y * height / 1000, box.width * width / 1000, box.height * height / 1000);
    }
   }
  } catch { doc.text("Evidence image unavailable", 14, 29); }
 }
 if (record.reviews.length) {
  doc.addPage();
  table(doc, { head: [["Declaration", "Officer", "Time", "Original", "Change / reason"]],
   body: record.reviews.map(r => [r.field, r.actorId, r.createdAt, r.value.original, (r.value.value || "") + " " + r.value.reason].map(valueText)) });
 }
 doc.addPage(); doc.text("Inspector signature: __________________________________", 14, 27);
 if (!assessment) doc.text("Historical record. A versioned assessment is unavailable.", 14, 40);
 doc.save(name + ".pdf");
}
