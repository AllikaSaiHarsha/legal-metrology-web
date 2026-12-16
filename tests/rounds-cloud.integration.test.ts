import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { test, expect, vi } from "vitest";
import { signedObject, uploadSlot, verifyObject } from "@/lib/rounds/storage";
import { runAnalysis } from "@/lib/rounds/cloud-worker";
import { claimJob, finishJob } from "@/lib/rounds/operations";
import { prisma } from "@/lib/prisma";
import type { Assessment, PanelResult } from "@/lib/rounds/types";

vi.mock("@/lib/rounds/operations", () => ({ claimJob: vi.fn(), finishJob: vi.fn() }));
const makeLabel = async (large=false) => {
  const rows = [
    'TEST FIXTURE • NOT FOR SALE', 'SAMPLE BLACK TEA', 'Net weight: 250 g     MRP: Rs. 100.00 incl. all taxes',
    'Unit sale price: Rs. 0.40 per g', 'Packed: Dec 2026     Best before: Dec 2027',
    'Packed by Example Foods, Test Road, Hyderabad 500001, India',
    'Country of origin: India', 'Consumer care: help@example.invalid', 'Batch: TEST-01',
  ];
  const svg='<svg width="1600" height="1100" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="white"/>'+
    rows.map((t,i)=>'<text x="60" y="'+(98+i*110)+'" font-family="Arial" font-size="'+(i===1?68:42)+'" fill="black">'+t+'</text>').join('')+'</svg>';
  const label=sharp(Buffer.from(svg)).removeAlpha();
  return large?label.png({compressionLevel:0}).toBuffer():label.jpeg().toBuffer();
};

// Opt-in only. Exercise real storage and inference on a generated label without changing inspection records.
test.skipIf(process.env.RUN_ROUNDS_CLOUD_PROBE !== "1")("private storage to hosted vision and assessment", async () => {
  const inspectionId=randomUUID(), id=randomUUID(), image=await makeLabel(true);
  const panel={id,objectKey:"evidence/"+inspectionId+"/"+id,mime:"image/png",byteLength:image.length,
    sha256:createHash("sha256").update(image).digest("hex")};
  expect(image.length).toBeGreaterThan(4500000);
  expect(await prisma.$queryRaw`SELECT 1::int AS live`).toEqual([{live:1}]);
  console.log("DB connection verified");
  const slot=await uploadSlot(panel);
  expect(new URL(slot.url).hostname.endsWith(".storage.supabase.co")).toBe(true);
  const upload=await fetch(slot.url,{method:"PUT",headers:slot.headers,redirect:"error",body:new Uint8Array(image)});
  if(!upload.ok)throw Error("Large upload failed: "+upload.status);
  try {
    expect(await verifyObject(panel)).toBe(true);
    expect(await verifyObject(panel)).toBe(true);
    console.log("Verified staged and final private object",image.length,"bytes");
    const url=(await signedObject(panel.objectKey,"GET",undefined,true)).url;
    vi.mocked(claimJob).mockResolvedValue({job:{id:"test",inspectionId,leaseToken:"test",attempts:1,
      applicability:{},reviews:{},previous:[],panels:[{id,url}]}});
    vi.mocked(finishJob).mockResolvedValue({state:"complete"});
    await runAnalysis("test");
    const result=vi.mocked(finishJob).mock.calls[0][1];
    const a=result.assessment as Assessment, p=(result.panels as PanelResult[])[0];
    console.log("Live inference",p.state,p.model,p.observations.length,"readings,",a.fields.length,"fields");
    expect(p.state).toBe("complete");
    expect(p.observations.length).toBeGreaterThan(0);
    expect(a.fields).toHaveLength(9);
  } finally {
    for (const key of [panel.objectKey,"staging/"+panel.objectKey]) {
      const r=await fetch(await signedObject(key,"DELETE",undefined,true),{redirect:"error"});
      if(!r.ok && r.status!==404)throw Error("Test fixture cleanup failed: "+r.status);
    }
    console.log("Isolated evidence removed");
  }
},180000);
