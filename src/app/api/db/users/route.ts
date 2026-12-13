import { NextResponse } from "next/server";
import { actor, requireAdmin } from "@/lib/rounds/auth";
import { fail } from "@/lib/rounds/http";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

export async function GET(request:Request) {
  try {
    const viewer=await actor(request);
    requireAdmin(viewer);
    const users = await prisma.user.findMany({
      where:{teamId:viewer.teamId},
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        // specifically excluding password!
      },
      orderBy: {
        name: "asc"
      }
    });

    return NextResponse.json(users);
  } catch (error) {
    console.error("Failed to fetch users:", error);
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const viewer=await actor(req);
    requireAdmin(viewer);

    const body = await req.json();
    const { name, password, role } = body;
    const email=typeof body.email==="string"?body.email.trim().toLowerCase():"";

    if (!email || typeof password!=="string" || password.length < 8 || password.length > 72 || !name || (role && !["admin","inspector"].includes(role))) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email }
    });

    if (existingUser) {
      return NextResponse.json({ error: "User with this email already exists" }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
        role: role || "inspector",
        teamId:viewer.teamId,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      }
    });

    return NextResponse.json(newUser, { status: 201 });
  } catch (error) {
    return fail(error);
  }
}
