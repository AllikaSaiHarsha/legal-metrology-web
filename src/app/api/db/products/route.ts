import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { actor } from "@/lib/rounds/auth";
import { fail } from "@/lib/rounds/http";

export async function GET(request:Request) {
 try {
  const user=await actor(request);
  return NextResponse.json(await prisma.product.findMany({
   where:{ inspections:{ some:{teamId:user.teamId,deletedAt:null,status:{not:"draft"}} } },
   include:{ inspections:{where:{teamId:user.teamId,deletedAt:null,status:{not:"draft"}},select:{id:true,date:true,status:true}} },
   orderBy:{createdAt:"desc"},
  }));
 }catch(error){return fail(error);}
}
