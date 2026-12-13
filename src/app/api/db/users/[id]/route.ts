import { NextResponse } from "next/server";
import { actor, requireAdmin } from "@/lib/rounds/auth";
import { fail, HttpError } from "@/lib/rounds/http";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer=await actor(req);

    const { id } = await params;
    const body = await req.json();
    
    const isAdmin = viewer.role === "admin";
    const isSelf = viewer.id === id;

    if (!isAdmin && !isSelf) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { name, password, role } = body;
    const email=typeof body.email==="string"?body.email.trim().toLowerCase():undefined;
    if(!await prisma.user.findFirst({where:{id,teamId:viewer.teamId}}))throw new HttpError(404,"Officer not found");
    if(role&&!["admin","inspector"].includes(role))throw new HttpError(400,"Invalid role");

    const updateData: any = { name, email };
    
    // Only admins can change roles
    if (isAdmin && role) {
      updateData.role = role;
    }

    if (password) {
      if(typeof password!=="string"||password.length<8||password.length>72)throw new HttpError(400,"Choose a password of 8 to 72 characters");
      updateData.password = await bcrypt.hash(password, 10);
    }

    const updatedUser = await prisma.user.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      }
    });

    if(password)await prisma.mobileSession.updateMany({where:{userId:id,revokedAt:null},data:{revokedAt:new Date()}});
    return NextResponse.json(updatedUser);
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer=await actor(req);
    requireAdmin(viewer);

    const { id } = await params;
    
    // Prevent self-deletion
    if (viewer.id === id) {
      return NextResponse.json({ error: "Cannot delete your own account" }, { status: 400 });
    }

    await prisma.user.delete({
      where: { id }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return fail(error);
  }
}
