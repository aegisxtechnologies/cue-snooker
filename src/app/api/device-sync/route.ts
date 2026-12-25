import { accessAudit } from '@/lib/access-audit';
import { prisma } from '@/lib/prisma';
import { digest } from '@/lib/device-sync';
import { refreshClubStats } from '@/lib/club-stats';
import { applyEvent, type State, type Event } from '@/core/club-sync';
import { syncEntitlementOf } from '@/lib/pro-auth';
import { onlyWebEditsSince } from '@/lib/web-club';
import { noteConflict } from '@/lib/sync-conflicts';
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
  // Set inside the transaction; the cast keeps TypeScript from narrowing it to null, since it cannot see the callback assign it.
  let changed=null as {id:string;state:State;revision:number}|null;
  const result=await prisma.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM "DeviceSyncClub" WHERE id=${device.clubId} FOR UPDATE`;
   const currentDevice=await tx.deviceSyncDevice.findUniqueOrThrow({where:{id:device.id}});
   if(currentDevice.revoked || currentDevice.clubId!==device.clubId || currentDevice.tokenHash!==device.tokenHash)throw new AccessError(401,'DEVICE_REQUIRED','Device access was revoked.');
   const club=await tx.deviceSyncClub.findUniqueOrThrow({where:{id:device.clubId}});
   const extra = club.proClubId ? await tx.proClub.findUnique({where:{id:club.proClubId}}) : null;
   const owner = club.websiteClubId ? await tx.user.findFirst({where:{clubId:club.websiteClubId,role:'owner',supabaseId:{not:null}},select:{supabaseId:true}}) : null;
   const ownerId = extra?.ownerSupabaseId ?? owner?.supabaseId;
   if ((club.websiteClubId || club.proClubId) && !ownerId) throw new AccessError(403,'OWNER_REQUIRED','This club needs an owner account to sync.');
   if (extra?.archivedAt) throw new AccessError(403,'CLUB_ARCHIVED','This club is archived. Restore it to resume sync.');
   const entitlement = ownerId ? await syncEntitlementOf(ownerId, tx) : undefined;
   const plan = entitlement ? { ownerId, entitlement } : undefined;
   if (ownerId && entitlement && !entitlement.features.includes('sync')) {
    const retainedExtra = entitlement.activeClubId ? await tx.proClub.findFirst({
     where:{id:entitlement.activeClubId,ownerSupabaseId:ownerId,archivedAt:null},
     select:{syncClub:{select:{id:true}}},
    }) : null;
    const retainedClub = retainedExtra?.syncClub ? retainedExtra.syncClub.id === club.id : !!club.websiteClubId;
    const retainedDevice = retainedClub && entitlement.state === 'paused' ? await tx.deviceSyncDevice.findFirst({
     where:{clubId:club.id,revoked:false,staffSessions:{some:{staff:{supabaseId:ownerId,role:'owner',disabled:false}}}},
     orderBy:[{createdAt:'asc'},{id:'asc'}],select:{id:true},
    }) : null;
    return { proRequired:true, code:'PRO_REQUIRED', error:'Cloud sync is paused. Your changes stay on this phone.', plan, retainedDevice:retainedDevice?.id===currentDevice.id };
   }
   await tx.deviceSyncDevice.update({where:{id:device.id},data:{lastSeen:new Date()}});
   const staffToken=request.headers.get('X-Cue-Staff-Token');
   let staffSession=null;
   if(club.staffRequired){
    if(body.protocol!==3)throw new AccessError(426,'UPGRADE_REQUIRED','Update Cue DEV before signing in. Existing data is preserved.');
    if(!body.events.length&&!staffToken)return {clubId:club.id,revision:club.revision,staffRequired:true,staffSession:null,state:null,acknowledged:[],plan};
    staffSession=await staffFor(tx,currentDevice,staffToken);
   }
   let state=club.state as unknown as State,revision=club.revision;const acknowledged:string[]=[];
   if((state.ledger?.length||state.logs.some(l=>l.initialPaid!==undefined))&&body.protocol!==3)throw new AccessError(426,'UPGRADE_REQUIRED','Update Cue before using accounting records.');
   if(body.inspectEvents!==undefined){
    if(!staffSession||staffSession.staff.role!=='owner'||body.events.length||!Array.isArray(body.inspectEvents)||body.inspectEvents.length>1000)throw new AccessError(403,'OWNER_REQUIRED','An owner must review preserved changes.');
    const applied:string[]=[];
    for(const candidate of body.inspectEvents as Event[]){
     const receipt=await tx.deviceSyncReceipt.findUnique({where:{clubId_eventId:{clubId:club.id,eventId:candidate.id}}});
     if(receipt){
      if(receipt.deviceId!==device.id||receipt.digest!==digest(JSON.stringify(candidate)))throw new AccessError(400,'EVENT_MISMATCH','An event ID has different contents. Keep the archive and contact the administrator.');
      applied.push(candidate.id);
     }
    }
    return {clubId:club.id,state,revision,applied,acknowledged:[],staffRequired:true};
   }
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
    if(Date.parse(event.occurredAt)>Date.now()+300000)throw new AccessError(400,'CLOCK_AHEAD','Device clock is ahead. Correct the clock before syncing.');
    const receipt=await tx.deviceSyncReceipt.findUnique({where:{clubId_eventId:{clubId:club.id,eventId:event.id}}});
    const hash=digest(JSON.stringify(event));
    if(receipt){
     if(receipt.deviceId!==device.id||receipt.digest!==hash)throw new Error('Event ID already used');
     if(staffSession&&receipt.actorId&&receipt.actorId!==staffSession.staffId)throw new AccessError(403,'ACTOR_MISMATCH','This receipt belongs to another staff member.');
     acknowledged.push(event.id);continue;
    }
    let approvedRebase=false;
    // A phone that has not yet pulled the owner's website edits is only behind, not in conflict: when every newer revision was a website
    // edit and this is an online start/stop/log, the shared rules below decide against the current club and a refusal is still a conflict.
    const lagging=body.reviewRevision===undefined&&event.baseRevision<revision&&!event.offline&&['start','stop','log'].includes(event.operation.kind)
     &&await onlyWebEditsSince(tx,club.id,event.baseRevision,revision);
    if(!lagging&&(event.baseRevision!==revision||body.reviewRevision!==undefined)){
     const reviewToken=request.headers.get('X-Cue-Review-Token');
     if(!reviewToken||body.reviewRevision!==revision){await noteConflict(tx,club.id,device.id,staffSession?.staffId??null,event,revision);return {conflict:true};}
     const reviewer=await staffFor(tx,currentDevice,reviewToken).catch(()=>{throw new AccessError(401,'REVIEW_EXPIRED','The Owner review session expired. Sign in again; original changes are preserved.');});
     if(reviewer.staff.role!=='owner')throw new AccessError(403,'OWNER_REQUIRED','Only an owner can approve conflict retries.');
     approvedRebase=true;
     await accessAudit(tx,club.id,reviewer.staffId,device.id,'conflict.retried',event.id,{originalRevision:event.baseRevision,reviewedRevision:revision,originalActor:event.actor?.id??null});
    }
    if(event.operation.kind==='handover'){
     const target=await tx.deviceSyncDevice.findUnique({where:{id:event.operation.nextDeviceId}});
     if(!target||target.revoked||target.clubId!==club.id)throw new Error('Target device is not registered to this club');
    }
    const actor=staffSession?{id:staffSession.staffId,name:staffSession.staff.name,sessionId:staffSession.id}:undefined;
    try{state=applyEvent(state,{...event,actor},device.id,approvedRebase);}
    catch(error){if(lagging){await noteConflict(tx,club.id,device.id,staffSession?.staffId??null,event,revision);return {conflict:true};}throw error;}
    revision++;
    await tx.deviceSyncReceipt.create({data:{clubId:club.id,eventId:event.id,deviceId:device.id,digest:hash,actorId:staffSession?.staffId,staffSessionId:staffSession?.id,action:event.operation.kind}});
    acknowledged.push(event.id);
   }
   await tx.deviceSyncClub.update({where:{id:club.id},data:{state:JSON.parse(JSON.stringify(state)),revision}});
   if(revision!==club.revision)changed={id:club.id,state,revision};
   return {clubId:club.id,state,revision,acknowledged,staffRequired:club.staffRequired,staffSession:staffSession?publicGrant(staffSession):null,plan};
  });
  // Owner console figures for the new revision, computed after the phone has its response.
  if(changed)await refreshClubStats(changed.id,changed.state,changed.revision);
  return Response.json(result,{status:'proRequired' in result?402:'conflict' in result?409:200,headers});
 }catch(error){return accessResponse(error);}
}
