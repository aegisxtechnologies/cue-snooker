import { accessAudit } from '@/lib/access-audit';
import { randomUUID, randomBytes } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { digest } from '@/lib/device-sync';
import { AccessError,accessResponse,deviceFor,staffFor,publicStaff,publicGrant,username,displayName,hashPassword,verifyPassword,staffHeaders } from '@/lib/staff-auth';
import { cloudStaffAccess, handleProStaff, isProStaffAction } from '@/lib/pro-staff';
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
  const text=await request.text();if(text.length>65536)throw new AccessError(413,'TOO_LARGE','Request is too large.');
  const body=JSON.parse(text),device=await deviceFor(request,body.deviceId);
  const result=await prisma.$transaction(async tx=>{
   // A team creation can lock several clubs. Serialize those writes before taking any club row lock.
   if(body.action==='team-create')await tx.$executeRaw`SELECT pg_advisory_xact_lock(1926231081)`;
   await tx.$queryRaw`SELECT id FROM "DeviceSyncClub" WHERE id=${device.clubId} FOR UPDATE`;
   const currentDevice=await tx.deviceSyncDevice.findUniqueOrThrow({where:{id:device.id}});
   if(currentDevice.revoked||currentDevice.clubId!==device.clubId||currentDevice.tokenHash!==device.tokenHash)throw new AccessError(401,'DEVICE_REQUIRED','Device access was revoked.');
   if(isProStaffAction(body.action))return handleProStaff(tx,currentDevice,request,body);
   if(body.action==='login'){
    await cloudStaffAccess(tx,device.clubId);
    if(currentDevice.loginLockedUntil&&currentDevice.loginLockedUntil.getTime()>Date.now())return {status:429,data:{code:'LOGIN_LIMIT',error:'Too many attempts. Wait one minute and try again.'}};
    const login=username(body.username),user=await tx.deviceSyncStaff.findUnique({where:{clubId_username:{clubId:device.clubId,username:login}}});
    const valid=await verifyPassword(body.password,user?.passwordHash);
    if(!valid||!user||user.disabled){
     const failures=currentDevice.loginLockedUntil?1:currentDevice.loginFailures+1;
     await tx.deviceSyncDevice.update({where:{id:device.id},data:{loginFailures:failures,loginLockedUntil:failures>=8?new Date(Date.now()+60000):null}});
     await accessAudit(tx,device.clubId,null,device.id,'login.denied');
     return {status:401,data:{code:'INVALID_LOGIN',error:'Username or password was not accepted.'}};
    }
    await tx.deviceSyncDevice.update({where:{id:device.id},data:{loginFailures:0,loginLockedUntil:null}});
    const token=randomBytes(32).toString('base64url');
    const session=await tx.deviceSyncStaffSession.create({data:{id:randomUUID(),staffId:user.id,deviceId:device.id,tokenHash:digest(token),authVersion:user.authVersion,expiresAt:new Date(Date.now()+12*60*60*1000)},include:{staff:true}});
    await accessAudit(tx,device.clubId,user.id,device.id,'login.succeeded',session.id);
    return {status:200,data:{session:publicGrant(session),token}};
   }
   const actor=await staffFor(tx,currentDevice,request.headers.get('X-Cue-Staff-Token'));
   if(body.action==='logout'){
    await tx.deviceSyncStaffSession.update({where:{id:actor.id},data:{revoked:true}});
    await accessAudit(tx,device.clubId,actor.staffId,device.id,'session.logout',actor.id);
    return {status:200,data:{signedOut:true}};
   }
   if(body.action==='sessions'){
    const staffId=body.staffId?String(body.staffId):actor.staffId;
    if(staffId!==actor.staffId&&actor.staff.role!=='owner')throw new AccessError(403,'OWNER_REQUIRED','Only an owner can view another staff member’s sessions.');
    const target=await tx.deviceSyncStaff.findFirst({where:{id:staffId,clubId:device.clubId}});
    if(!target)throw new AccessError(404,'NOT_FOUND','Staff member was not found.');
    const sessions=await tx.deviceSyncStaffSession.findMany({where:{staffId,revoked:false,authVersion:target.authVersion,expiresAt:{gt:new Date()}},orderBy:{createdAt:'desc'},take:100,select:{id:true,deviceId:true,createdAt:true,expiresAt:true}});
    // The phone's name, so an owner can tell which phone a person is signed in on.
    const deviceIds=[...new Set(sessions.map(s=>s.deviceId))];
    const names=new Map((deviceIds.length?await tx.deviceSyncDevice.findMany({where:{id:{in:deviceIds},clubId:device.clubId},select:{id:true,name:true,model:true}}):[]).map(d=>[d.id,d.name||d.model||'']));
    return {status:200,data:{sessions:sessions.map(s=>({...s,deviceName:names.get(s.deviceId)||'',current:s.id===actor.id}))}};
   }
   if(body.action==='revoke-session'){
    const target=await tx.deviceSyncStaffSession.findUnique({where:{id:String(body.sessionId)},include:{staff:true}});
    if(!target||target.staff.clubId!==device.clubId)throw new AccessError(404,'NOT_FOUND','Session was not found.');
    if(target.staffId!==actor.staffId&&actor.staff.role!=='owner')throw new AccessError(403,'OWNER_REQUIRED','Only an owner can revoke another person’s session.');
    await tx.deviceSyncStaffSession.update({where:{id:target.id},data:{revoked:true}});
    await accessAudit(tx,device.clubId,actor.staffId,device.id,'session.revoked',target.id,{staffId:target.staffId});
    return {status:200,data:{revoked:true}};
   }
   if(body.action==='change-password'){
    if(currentDevice.loginLockedUntil&&currentDevice.loginLockedUntil.getTime()>Date.now())return {status:429,data:{code:'LOGIN_LIMIT',error:'Too many attempts. Wait one minute.'}};
    if(!await verifyPassword(body.currentPassword,actor.staff.passwordHash)){
     const failures=currentDevice.loginLockedUntil?1:currentDevice.loginFailures+1;
     await tx.deviceSyncDevice.update({where:{id:device.id},data:{loginFailures:failures,loginLockedUntil:failures>=8?new Date(Date.now()+60000):null}});
     await accessAudit(tx,device.clubId,actor.staffId,device.id,'password.change-denied',actor.staffId);
     return {status:401,data:{code:'INVALID_LOGIN',error:'Current password was not accepted.'}};
    }
    const passwordHash=await hashPassword(body.password);
    await tx.deviceSyncStaff.update({where:{id:actor.staffId},data:{passwordHash,authVersion:{increment:1}}});
    await tx.deviceSyncStaffSession.updateMany({where:{staffId:actor.staffId},data:{revoked:true}});
    await accessAudit(tx,device.clubId,actor.staffId,device.id,'password.changed',actor.staffId);
    return {status:200,data:{changed:true}};
   }
   if(actor.staff.role!=='owner')throw new AccessError(403,'OWNER_REQUIRED','Only an owner can manage staff accounts.');
   if(body.action==='record-review'){
    if(typeof body.reason!=='string'||body.reason.trim().length<3||body.reason.length>300||![body.archivedIds,body.retriedIds].every(ids=>Array.isArray(ids)&&ids.length<=1000&&ids.every(id=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,100}$/.test(id))))throw new AccessError(400,'INVALID_REVIEW','Invalid review metadata.');
    await accessAudit(tx,device.clubId,actor.staffId,device.id,'conflict.reviewed',null,{revision:body.revision,reason:body.reason.trim(),archivedIds:body.archivedIds,retriedIds:body.retriedIds});
    return {status:200,data:{recorded:true}};
   }
   if(body.action==='audit'){
    if(body.beforeId&&!await tx.deviceSyncAccessAudit.findFirst({where:{id:String(body.beforeId),clubId:device.clubId}}))throw new AccessError(404,'NOT_FOUND','Audit cursor was not found.');
    const audit=await tx.deviceSyncAccessAudit.findMany({where:{clubId:device.clubId},orderBy:[{createdAt:'desc'},{id:'desc'}],take:51,...(body.beforeId?{cursor:{id:String(body.beforeId)},skip:1}:{})});
    return {status:200,data:{audit:audit.slice(0,50),hasMore:audit.length>50}};
   }
   if(body.action==='create'||body.action==='update'){
    const club=await tx.deviceSyncClub.findUniqueOrThrow({where:{id:device.clubId},select:{websiteClubId:true,proClubId:true}});
    if(club.websiteClubId||club.proClubId)throw new AccessError(403,'USE_PRO_STAFF','Open Staff and roles to manage this club’s team.');
   }
   if(body.action==='create'){
    if(!isStaffRole(body.role))throw new AccessError(400,'INVALID_ROLE','Choose Owner, Manager or Staff.');
    const user=await tx.deviceSyncStaff.create({data:{clubId:device.clubId,username:username(body.username),name:displayName(body.name),role:body.role,passwordHash:await hashPassword(body.password)}});
    await accessAudit(tx,device.clubId,actor.staffId,device.id,'staff.created',user.id,{name:user.name,username:user.username,role:user.role});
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
    await accessAudit(tx,device.clubId,actor.staffId,device.id,'staff.updated',user.id,{before:{role:target.role,disabled:target.disabled},after:{role,disabled},passwordReset:!!passwordHash});
    return {status:200,data:{staff:{...publicStaff(user),disabled:user.disabled}}};
   }
   throw new AccessError(400,'INVALID_ACTION','Unknown staff action.');
  },{timeout:15000});
  return Response.json(result.data,{status:result.status,headers:staffHeaders});
 }catch(error){return accessResponse(error);}
}
