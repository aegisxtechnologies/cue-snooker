import { accessAudit } from '@/lib/access-audit';
import { prisma } from '@/lib/prisma';
import { adminToken, digest, newDeviceToken, overview } from '@/lib/device-sync';
import { emptyState } from '@/core/club-sync';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function GET(request:Request) {
 if (!adminToken(request)) return Response.json({error:'Unauthorized'},{status:401});
 return Response.json(await overview(),{headers:{'Cache-Control':'no-store'}});
}
export async function POST(request:Request) {
 if (!adminToken(request)) return Response.json({error:'Unauthorized'},{status:401});
 try {
   const body=await request.json();
   if (typeof body.deviceId!=='string' || !/^[a-zA-Z0-9-]{1,100}$/.test(body.deviceId)) throw new Error();
   const token=newDeviceToken();
   const result=await prisma.$transaction(async tx=>{
     const club=body.clubId
       ? await tx.deviceSyncClub.findUniqueOrThrow({where:{id:String(body.clubId)}})
       : await tx.deviceSyncClub.create({data:{name:String(body.clubName || 'New club').slice(0,100),state:JSON.parse(JSON.stringify(emptyState()))}});
     await tx.deviceSyncDevice.create({data:{id:body.deviceId,clubId:club.id,tokenHash:digest(token)}});
     await accessAudit(tx,club.id,null,body.deviceId,'device.registered',body.deviceId,{administrator:true});
     return {clubId:club.id,deviceId:body.deviceId,token};
   });
   return Response.json(result,{status:201,headers:{'Cache-Control':'no-store'}});
 } catch { return Response.json({error:'Registration failed; check club and unique device ID'},{status:400}); }
}
export async function DELETE(request:Request) {
 if (!adminToken(request)) return Response.json({error:'Unauthorized'},{status:401});
 try{
  const {deviceId}=await request.json();
  await prisma.$transaction(async tx=>{
   const device=await tx.deviceSyncDevice.findUniqueOrThrow({where:{id:String(deviceId)}});
   await tx.$queryRaw`SELECT id FROM "DeviceSyncClub" WHERE id=${device.clubId} FOR UPDATE`;
   await tx.deviceSyncDevice.update({where:{id:device.id},data:{revoked:true}});
   await tx.deviceSyncStaffSession.updateMany({where:{deviceId:device.id},data:{revoked:true}});
   await accessAudit(tx,device.clubId,null,device.id,'device.revoked',device.id,{administrator:true});
  });
  return Response.json({revoked:true});
 }catch{return Response.json({error:'Device revocation failed.'},{status:400});}
}
