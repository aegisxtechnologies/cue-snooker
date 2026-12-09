import { accessAudit } from '@/lib/access-audit';
import { prisma } from '@/lib/prisma';
import { adminToken } from '@/lib/device-sync';
import { hashPassword,username,displayName,publicStaff,accessResponse,AccessError } from '@/lib/staff-auth';
export const dynamic='force-dynamic';
export const runtime='nodejs';
// Initial owner provisioning is available only to the independent device-sync administrator.
export async function POST(request:Request){
 if(!adminToken(request))return Response.json({error:'Unauthorized'},{status:401});
 try{
  const text=await request.text();if(text.length>8192)throw new AccessError(413,'TOO_LARGE','Request too large.');
  const body=JSON.parse(text),passwordHash=await hashPassword(body.password);
  const result=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM "DeviceSyncClub" WHERE id=${String(body.clubId)} FOR UPDATE`;
   const club=await tx.deviceSyncClub.findUniqueOrThrow({where:{id:String(body.clubId)}});
   if(body.action==='recover-owner'){
    if(body.expectedRevision!==club.revision)throw new AccessError(409,'REVISION_CHANGED','Read the current club revision before recovery.');
    const reason=typeof body.reason==='string'?body.reason.trim():'';
    if(reason.length<10||reason.length>300)throw new AccessError(400,'REASON_REQUIRED','Explain owner recovery in 10–300 characters.');
    const owner=await tx.deviceSyncStaff.findFirst({where:{clubId:club.id,username:username(body.username),role:'owner',disabled:false}});
    if(!owner)throw new AccessError(404,'NOT_FOUND','An active owner was not found.');
    await tx.deviceSyncStaff.update({where:{id:owner.id},data:{passwordHash,authVersion:{increment:1}}});
    await tx.deviceSyncStaffSession.updateMany({where:{staffId:owner.id},data:{revoked:true}});
    await accessAudit(tx,club.id,null,null,'owner.recovered',owner.id,{reason,administrator:true});
    return publicStaff(owner);
   }
   if(await tx.deviceSyncStaff.count({where:{clubId:club.id}}))throw new AccessError(409,'ALREADY_CONFIGURED','Staff access is already configured.');
   if(body.expectedRevision!==club.revision)throw new AccessError(409,'REVISION_CHANGED','Sync all devices and review pending changes before enabling staff access.');
   const owner=await tx.deviceSyncStaff.create({data:{clubId:club.id,username:username(body.username),name:displayName(body.name),role:'owner',passwordHash}});
   await tx.deviceSyncClub.update({where:{id:club.id},data:{staffRequired:true}});
   await accessAudit(tx,club.id,null,null,'owner.provisioned',owner.id,{username:owner.username});
   return publicStaff(owner);
  },{timeout:15000});
  return Response.json({owner:result,staffRequired:true},{status:body.action==='recover-owner'?200:201,headers:{'Cache-Control':'no-store'}});
 }catch(error){return accessResponse(error);}
}
