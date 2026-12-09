import { applyEvent,type Event,type State } from './club-sync';
export type ReviewChoice='retry'|'archive';
export function reconcile(server:State,pending:Event[],applied:string[],choices:Record<string,ReviewChoice>,deviceId:string){
 let state=structuredClone(server);const retry:Event[]=[];
 for(const event of pending){
  if(applied.includes(event.id))continue;
  if(choices[event.id]==='archive')continue;
  if(choices[event.id]!=='retry')throw Error('Choose Retry or Keep in archive for each saved change.');
  // Event identity, author, time, offline ownership and financial inputs stay unchanged.
  if(event.operation.kind==='start'&&(event.operation.rate===undefined||event.operation.duration===undefined))throw Error('This earlier queued timer has no pinned price. Keep it in the archive and enter a reviewed bill separately.');
  try{state=applyEvent(state,event,deviceId,true);}catch(error){throw Error(event.operation.kind+': '+(error instanceof Error?error.message:'Cannot retry')+'. Keep this change in the archive or reconcile its bill separately.');}
  retry.push(structuredClone(event));
 }
 return {state,pending:retry};
}
