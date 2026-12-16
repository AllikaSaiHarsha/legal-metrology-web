import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { actor } from "@/lib/rounds/auth";
import { fail, HttpError } from "@/lib/rounds/http";

export async function GET(request: Request) {
 try {
  if (!request.headers.has("cookie") && !request.headers.has("authorization")) throw new HttpError(426, "Update LegalMetrics and sign in to access the inspection registry");
  const user = await actor(request);
  const rows = await prisma.inspection.findMany({where:{teamId:user.teamId,deletedAt:null,status:{not:"draft"}},
   include:{ product:true, violations:true, detections:true, panels:{where:{supersededAt:null},orderBy:{ordinal:"asc"}} },
   orderBy:{createdAt:"desc"}});
  return NextResponse.json({
   inspections: rows.map(({id,productId,inspector,date,status,location,imageUrl,complianceScore,analysisState,revision,ownerId,panels,detections})=>{
    const imageUrls=panels.map(panel=>"/api/v2/inspections/"+id+"/evidence/"+panel.id);
    const legacyImage = /^\/uploads\/[\w.-]+$/.test(imageUrl) ? imageUrl : "";
    return {id,productId,inspector,date,status,location,imageUrl:imageUrls[0]||legacyImage,imageUrls,complianceScore,analysisState,revision,ownerId,detections};
   }),
   products: [...new Map(rows.map(row=>[row.productId,row.product])).values()],
   violations: rows.flatMap(row=>row.violations),
  },{headers:{"Cache-Control":"no-store"}});
 }catch(error){return fail(error);}
}
export async function POST(request:Request) {
 try {
  if (!request.headers.has("cookie") && !request.headers.has("authorization")) throw new HttpError(426, "Update LegalMetrics to synchronize inspections");
  await actor(request);
  throw new HttpError(409, "Use the versioned inspection upload API");
 } catch(error) {return fail(error);}
}
