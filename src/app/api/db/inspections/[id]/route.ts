import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { actor } from "@/lib/rounds/auth";
import { fail } from "@/lib/rounds/http";
import { inspection } from "@/lib/rounds/inspections";

export async function DELETE(request:Request, {params}:{params:Promise<{id:string}>}) {
 try {
  const user=await actor(request);
  const {id}=await params;
  await inspection(user,id,true);
  await prisma.inspection.update({where:{id},data:{deletedAt:new Date(),deletedBy:user.id}});
  return NextResponse.json({success:true});
 }catch(error){return fail(error);}
}
