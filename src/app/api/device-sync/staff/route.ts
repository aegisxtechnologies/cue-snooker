import { randomUUID, randomBytes } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { digest } from '@/lib/device-sync';
import { AccessError,accessResponse,deviceFor,staffFor,publicStaff,publicGrant,username,displayName,hashPassword,verifyPassword,staffHeaders } from '@/lib/staff-auth';
import { isStaffRole } from '@/core/staff-access';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function OPTIONS(){return new Response(null,{status:204,headers:staffHeaders});}
export async function GET(request:Request){
 try{
  const device=await deviceFor(request,request.headers.get('X-Cue-Device-Id'));
  const session=await staffFor(prisma,device,request.headers.get('X-Cue-Staff-Token'));
  const staff=session.staff.role==='owner'?await prisma.deviceSyncStaff.findMany({where:{clubId:device.clubId},orderBy:{createdAt:'asc'},select:{id:true,username:true,name:true,role:true,disabled:true}}):[];
  return Response.json({session:publicGrant(session),staff},{headers:staffHeaders});
 }catch(error){return accessResponse(error);}
}
export async function POST(request:Request){
 try{
  const text=await request.text();if(text.length>8192)throw new AccessError(413,'TOO_LARGE','Request is too large.');
  const body=JSON.parse(text),device=await deviceFor(request,body.deviceId);
  const result=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM "DeviceSyncClub" WHERE id=${device.clubId} FOR UPDATE`;
   const currentDevice=await tx.deviceSyncDevice.findUniqueOrThrow({where:{id:device.id}});
   if(currentDevice.revoked)throw new AccessError(401,'DEVICE_REQUIRED','Device access was revoked.');
   if(body.action==='login'){
    if(currentDevice.loginLockedUntil&&currentDevice.loginLockedUntil.getTime()>Date.now())return {status:429,data:{code:'LOGIN_LIMIT',error:'Too many attempts. Wait one minute and try again.'}};
    const login=username(body.username),user=await tx.deviceSyncStaff.findUnique({where:{clubId_username:{clubId:device.clubId,username:login}}});
    const valid=await verifyPassword(body.password,user?.passwordHash);
    if(!valid||!user||user.disabled){
     const failures=currentDevice.loginLockedUntil?1:currentDevice.loginFailures+1;
     await tx.deviceSyncDevice.update({where:{id:device.id},data:{loginFailures:failures,loginLockedUntil:failures>=8?new Date(Date.now()+60000):null}});
     return {status:401,data:{code:'INVALID_LOGIN',error:'Username or password was not accepted.'}};
    }
    await tx.deviceSyncDevice.update({where:{id:device.id},data:{loginFailures:0,loginLockedUntil:null}});
    const token=randomBytes(32).toString('base64url');
    const session=await tx.deviceSyncStaffSession.create({data:{id:randomUUID(),staffId:user.id,deviceId:device.id,tokenHash:digest(token),authVersion:user.authVersion,expiresAt:new Date(Date.now()+12*60*60*1000)},include:{staff:true}});
    return {status:200,data:{session:publicGrant(session),token}};
   }
   const actor=await staffFor(tx,currentDevice,request.headers.get('X-Cue-Staff-Token'));
   if(body.action==='logout'){
    await tx.deviceSyncStaffSession.update({where:{id:actor.id},data:{revoked:true}});
    return {status:200,data:{signedOut:true}};
   }
   if(actor.staff.role!=='owner')throw new AccessError(403,'OWNER_REQUIRED','Only an owner can manage staff accounts.');
   if(body.action==='create'){
    if(!isStaffRole(body.role))throw new AccessError(400,'INVALID_ROLE','Choose Owner, Manager or Staff.');
    const user=await tx.deviceSyncStaff.create({data:{clubId:device.clubId,username:username(body.username),name:displayName(body.name),role:body.role,passwordHash:await hashPassword(body.password)}});
    return {status:201,data:{staff:{...publicStaff(user),disabled:user.disabled}}};
   }
   if(body.action==='update'){
    const target=await tx.deviceSyncStaff.findUnique({where:{id:String(body.staffId)}});
    if(!target||target.clubId!==device.clubId)throw new AccessError(404,'NOT_FOUND','Staff member was not found.');
    const role=body.role??target.role,disabled=body.disabled??target.disabled;
    if(!isStaffRole(role)||typeof disabled!=='boolean')throw new AccessError(400,'INVALID_ROLE','Choose a valid role and account status.');
    if(target.role==='owner'&&!target.disabled&&(role!=='owner'||disabled)){
     const owners=await tx.deviceSyncStaff.count({where:{clubId:device.clubId,role:'owner',disabled:false}});
     if(owners<=1)throw new AccessError(409,'LAST_OWNER','Keep at least one active owner.');
    }
    const passwordHash=body.password?await hashPassword(body.password):undefined;
    const user=await tx.deviceSyncStaff.update({where:{id:target.id},data:{role,disabled,passwordHash,authVersion:{increment:1}}});
    await tx.deviceSyncStaffSession.updateMany({where:{staffId:target.id},data:{revoked:true}});
    return {status:200,data:{staff:{...publicStaff(user),disabled:user.disabled}}};
   }
   throw new AccessError(400,'INVALID_ACTION','Unknown staff action.');
  },{timeout:15000});
  return Response.json(result.data,{status:result.status,headers:staffHeaders});
 }catch(error){return accessResponse(error);}
}
