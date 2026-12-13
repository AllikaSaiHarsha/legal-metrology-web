import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { actor, requireOwner } from "@/lib/rounds/auth";
import { fail, HttpError, input, string } from "@/lib/rounds/http";

export async function GET(request:Request) {
 try {
  const user=await actor(request);
  return NextResponse.json(await prisma.violation.findMany({where:{inspection:{teamId:user.teamId,deletedAt:null}},
   orderBy:{createdAt:"desc"},include:{inspection:{include:{product:true}}}}));
 }catch(error){return fail(error);}
}
export async function PATCH(request:Request) {
 try {
  const user=await actor(request);
  const body=await input(request);
  const id=string(body.id,"finding ID");
  const reason=string(body.reason,"resolution reason",2000);
  if(!["resolved","open","under-review"].includes(body.status))throw new HttpError(400,"Invalid finding status");
  const row=await prisma.violation.findFirst({where:{id,inspection:{teamId:user.teamId,deletedAt:null}},include:{inspection:true}});
  if(!row)throw new HttpError(404,"Finding not found");
  requireOwner(user,row.inspection.ownerId);
  return NextResponse.json(await prisma.$transaction(async tx=>{
   const next=await tx.violation.update({where:{id},data:{status:body.status}});
   await tx.reviewEvent.create({data:{inspectionId:row.inspectionId,actorId:user.id,revision:row.inspection.revision,
     field:"finding:"+id,value:{original:row.status,value:next.status,reason}}});
   return next;
  }));
 }catch(error){return fail(error);}
}
