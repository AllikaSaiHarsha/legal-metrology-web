import { NextResponse } from "next/server";
import { actor, requireAdmin } from "@/lib/rounds/auth";
import { fail, HttpError } from "@/lib/rounds/http";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";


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

    if (isSelf && isAdmin && role && role !== "admin") throw new HttpError(409, "Another administrator must change your role");
    if (email !== undefined && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400,"Enter a valid email");
    if (name !== undefined && (typeof name !== "string" || !name.trim())) throw new HttpError(400,"Enter an officer name");
    const updateData: {name?: string; email?: string; role?: string; password?: string} = { name: name?.trim(), email };
    
    // Only admins can change roles
    if (isAdmin && role) {
      updateData.role = role;
    }

    if (password) {
      if(typeof password!=="string"||password.length<8||Buffer.byteLength(password)>72)throw new HttpError(400,"Choose a password of 8 to 72 characters");
      updateData.password = await bcrypt.hash(password, 10);
    }

    const updatedUser = await prisma.$transaction(async tx => {
      const officer = await tx.user.update({
        where: { id, teamId: viewer.teamId },
        data: updateData,
        select: { id: true, name: true, email: true, role: true },
      });

      if (password) await tx.mobileSession.updateMany({where:{userId:id,revokedAt:null},data:{revokedAt:new Date()}});
      return officer;
    });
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

    await prisma.$transaction(async tx => {
      const officer = await tx.user.findFirst({where: {id, teamId: viewer.teamId}});
      if (!officer) throw new HttpError(404, "Officer not found");
      const pending = await tx.stop.count({where: {
        route: {teamId: viewer.teamId, assigneeId: id}, archivedAt: null,
        OR: [{visit: null}, {visit: {completedAt: null}}],
      }});
      if (pending) throw new HttpError(409, "Reassign unfinished visits before removing this officer.");
      await tx.mobileSession.updateMany({where:{userId:id,revokedAt:null},data:{revokedAt:new Date()}});
      await tx.user.delete({ where: { id, teamId: viewer.teamId } });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return fail(error);
  }
}
