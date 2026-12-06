import { prisma } from '@/lib/prisma';
import { digest } from '@/lib/device-sync';
import { applyEvent, type State, type Event } from '@/core/club-sync';
import { mayPerform } from '@/core/staff-access';
import { AccessError,accessResponse,deviceFor,staffFor,publicGrant,staffHeaders as headers } from '@/lib/staff-auth';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function OPTIONS(){return new Response(null,{status:204,headers});}
export async function POST(request:Request){
 try{
  const text=await request.text();if(text.length>1000000)return Response.json({error:'Request too large'},{status:413,headers});
  const body=JSON.parse(text);if(!Array.isArray(body.events)||body.events.length>1)throw new Error('Send at most one event');
  const device=await deviceFor(request,body.deviceId);
  const result=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM "DeviceSyncClub" WHERE id=${device.clubId} FOR UPDATE`;
   const currentDevice=await tx.deviceSyncDevice.findUniqueOrThrow({where:{id:device.id}});
   if(currentDevice.revoked)throw new AccessError(401,'DEVICE_REQUIRED','Device access was revoked.');
   const club=await tx.deviceSyncClub.findUniqueOrThrow({where:{id:device.clubId}});
   await tx.deviceSyncDevice.update({where:{id:device.id},data:{lastSeen:new Date()}});
   const staffToken=request.headers.get('X-Cue-Staff-Token');
   let staffSession=null;
   if(club.staffRequired){
    if(body.protocol!==2)throw new AccessError(426,'UPGRADE_REQUIRED','Update Cue DEV before signing in. Existing data is preserved.');
    if(!body.events.length&&!staffToken)return {clubId:club.id,revision:club.revision,staffRequired:true,staffSession:null,state:null,acknowledged:[]};
    staffSession=await staffFor(tx,currentDevice,staffToken);
   }
   let state=club.state as unknown as State,revision=club.revision;const acknowledged:string[]=[];
   for(const event of body.events as Event[]){
    if(staffSession){
     if(!event.actor){
      if(body.approveLegacy!==true||staffSession.staff.role!=='owner')throw new AccessError(403,'LEGACY_REVIEW','An owner must review changes queued before staff sign-in.');
     }else{
      if(event.actor.id!==staffSession.staffId)throw new AccessError(403,'ACTOR_MISMATCH','Sign in as the original staff member to upload these changes.');
      const original=await tx.deviceSyncStaffSession.findUnique({where:{id:event.actor.sessionId}});
      if(!original||original.staffId!==staffSession.staffId||original.deviceId!==device.id)throw new AccessError(403,'ACTOR_MISMATCH','The original staff session does not match this device.');
     }
     if(!mayPerform(publicGrant(staffSession).user.role,event.operation))throw new AccessError(403,'ROLE_REJECTED','Your current role cannot perform this action. Local changes are preserved.');
    }
    const receipt=await tx.deviceSyncReceipt.findUnique({where:{clubId_eventId:{clubId:club.id,eventId:event.id}}});
    const hash=digest(JSON.stringify(event));
    if(receipt){
     if(receipt.deviceId!==device.id||receipt.digest!==hash)throw new Error('Event ID already used');
     if(staffSession&&receipt.actorId&&receipt.actorId!==staffSession.staffId)throw new AccessError(403,'ACTOR_MISMATCH','This receipt belongs to another staff member.');
     acknowledged.push(event.id);continue;
    }
    if(event.baseRevision!==revision)return {conflict:true};
    if(event.operation.kind==='handover'){
     const target=await tx.deviceSyncDevice.findUnique({where:{id:event.operation.nextDeviceId}});
     if(!target||target.revoked||target.clubId!==club.id)throw new Error('Target device is not registered to this club');
    }
    const actor=staffSession?{id:staffSession.staffId,name:staffSession.staff.name,sessionId:staffSession.id}:undefined;
    state=applyEvent(state,{...event,actor},device.id);revision++;
    await tx.deviceSyncReceipt.create({data:{clubId:club.id,eventId:event.id,deviceId:device.id,digest:hash,actorId:staffSession?.staffId,staffSessionId:staffSession?.id,action:event.operation.kind}});
    acknowledged.push(event.id);
   }
   await tx.deviceSyncClub.update({where:{id:club.id},data:{state:JSON.parse(JSON.stringify(state)),revision}});
   return {clubId:club.id,state,revision,acknowledged,staffRequired:club.staffRequired,staffSession:staffSession?publicGrant(staffSession):null};
  });
  return Response.json(result,{status:'conflict' in result?409:200,headers});
 }catch(error){return accessResponse(error);}
}
