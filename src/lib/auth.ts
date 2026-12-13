import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";

export async function demoOfficer() {
 if (process.env.ROUNDS_DEMO_MODE !== "1" || !process.env.ROUNDS_DEMO_EMAIL) return null;
 const user = await prisma.user.findUnique({ where: {email:process.env.ROUNDS_DEMO_EMAIL},
  select:{ id:true, name:true, email:true, role:true, teamId:true } });
 return user?.teamId === "demo" && user.role === "inspector" ? user : null;
}

export const authOptions: NextAuthOptions = {
 session:{ strategy:"jwt" },
 providers:[CredentialsProvider({
  name:"Officer credentials",
  credentials:{email:{label:"Email",type:"email"},password:{label:"Password",type:"password"},demo:{label:"Demo",type:"text"}},
  async authorize(credentials) {
   if (credentials?.demo === "1") return demoOfficer();
   const email = credentials?.email?.trim().toLowerCase();
   const password = credentials?.password;
   if (!email || !password || password.length > 256) return null;
   const user = await prisma.user.findUnique({ where:{email} });
   if (!user?.password || !await bcrypt.compare(password,user.password)) return null;
   return { id:user.id, email:user.email, name:user.name, role:user.role, teamId:user.teamId };
  },
 })],
 callbacks: {
  async jwt({token,user}) {
   if(user){token.id=user.id;token.role=(user as {role?:string}).role;}
   return token;
  },
  async session({session,token}) {
   if(session.user&&token.id){
    const user=await prisma.user.findUnique({where:{id:String(token.id)},select:{role:true,teamId:true}});
    Object.assign(session.user,{id:user?token.id:undefined,role:user?.role,teamId:user?.teamId});
   }
   return session;
  },
 },
 pages:{signIn:"/login"},
 secret:process.env.NEXTAUTH_SECRET,
};
