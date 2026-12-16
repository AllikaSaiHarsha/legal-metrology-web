import { PrismaClient } from "@prisma/client";

const { ROUNDS_DEMO_MODE, ROUNDS_DEMO_EMAIL, DATABASE_URL } = process.env;
const target = new URL(DATABASE_URL);
if (ROUNDS_DEMO_MODE !== "1" || !ROUNDS_DEMO_EMAIL || !["localhost","127.0.0.1"].includes(target.hostname) || target.port !== "55432") {
 throw new Error("Run the fixture seed against the isolated local Rounds demo database.");
}
const prisma = new PrismaClient();
try {
 const officer = await prisma.user.findUnique({ where: { email: ROUNDS_DEMO_EMAIL } });
 if (officer?.teamId !== "demo" || officer.role !== "inspector") throw new Error("Create a demo inspector before seeding");
 const id = "rounds-demo-tea-example";
 await prisma.$transaction(async tx => {
  await tx.product.upsert({ where: { id }, update: {}, create: {
   id, name:"Example black tea", manufacturer:"Example Tea Works", category:"Food", mfgDate:"", expiryDate:"",
   batchNo:"DEMO", netQuantity:"250 g", mrp:null, complianceStatus:"pending",
  } });
  await tx.inspection.upsert({ where: { id }, update: {}, create: {
   id, productId:id, teamId:"demo", ownerId:officer.id, inspector:officer.name || "Demo officer",
   date:"2026-12-13", location:"Sample workspace", status:"in-progress", imageUrl:"", complianceScore:null,
  } });
  const route = await tx.route.findFirst({where:{teamId:"demo",name:"Example round"}});
  if(!route)await tx.route.create({data:{teamId:"demo",name:"Example round",date:new Date().toISOString().slice(0,10),
   assigneeId:officer.id,stops:{create:[{ordinal:0,name:"Example Grocer",address:"Demo Market",latitude:18.93,longitude:72.84,expected:1}]}}});
 });
 console.log("Demo sample inspection and visit created");
} finally { await prisma.$disconnect(); }
