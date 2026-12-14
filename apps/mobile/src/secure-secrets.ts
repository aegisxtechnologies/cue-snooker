import { Capacitor,registerPlugin } from '@capacitor/core';
interface NativeApi {
 putSecret(options:{reference:string;value:string}):Promise<void>;
 getSecret(options:{reference:string}):Promise<{value:string}>;
 retainSecret(options:{reference:string}):Promise<void>;
 retainSecrets(options:{references:string[]}):Promise<void>;
 saveCsv(options:{name:string;content:string}):Promise<{saved:boolean;uri?:string}>;
 shareCsv(options:{uri:string}):Promise<void>;
}
const native=registerPlugin<NativeApi>('CueNative');
export interface SecretStore {put(reference:string,value:string):Promise<void>;get(reference:string):Promise<string>;retain(reference:string):Promise<void>}
export const nativeSecrets:SecretStore={
 put:(reference,value)=>native.putSecret({reference,value}),
 get:async reference=>(await native.getSecret({reference})).value,
 retain:reference=>native.retainSecret({reference})
};
/**
 * Secrets for one club's database. Every club keeps its own current secret, so cleaning up after a save must
 * keep the other clubs' secrets: this remembers each club's current reference and keeps all of them.
 * A phone with one club behaves exactly as before (one reference is kept).
 */
const REFS='cue.secret.refs.v1';
const readRefs=():Record<string,string>=>{try{const v=JSON.parse(localStorage.getItem(REFS)??'{}');return v&&typeof v==='object'?v:{};}catch{return {};}};
const remember=(dbName:string,reference:string)=>{try{localStorage.setItem(REFS,JSON.stringify({...readRefs(),[dbName]:reference}));}catch{/* storage blocked: only this club's secret is kept */}};
export const secretsFor=(dbName:string):SecretStore=>({
 put:(reference,value)=>native.putSecret({reference,value}),
 get:async reference=>{const value=(await native.getSecret({reference})).value;remember(dbName,reference);return value;},
 retain:async reference=>{remember(dbName,reference);await native.retainSecrets({references:Array.from(new Set(Object.values(readRefs()).filter(r=>/^[a-f0-9-]{36}$/.test(r))))});}
});
/** Last file written by saveCsv, so the "Share" button can offer it. */
let lastSaved:{name:string;content:string;uri?:string}|null=null;
export async function saveCsv(name:string,content:string){
 if(Capacitor.getPlatform()==='android'){
  const result=await native.saveCsv({name,content});
  if(result.saved)lastSaved={name,content,uri:result.uri};
  return result.saved;
 }
 lastSaved={name,content};
 const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return true;
}
/** Opens the Android share sheet for the report file that was just saved (browser: shares the file, or saves it again). */
export async function shareSavedCsv(){
 if(!lastSaved)throw new Error('Export the report first.');
 if(Capacitor.getPlatform()==='android'){
  if(!lastSaved.uri)throw new Error('Export the report first.');
  await native.shareCsv({uri:lastSaved.uri});return;
 }
 const file=new File([lastSaved.content],lastSaved.name,{type:'text/csv'});
 if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file]}).catch(()=>undefined);return;}
 await saveCsv(lastSaved.name,lastSaved.content);
}
