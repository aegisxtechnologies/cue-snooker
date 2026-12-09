import { Capacitor,registerPlugin } from '@capacitor/core';
interface NativeApi {
 putSecret(options:{reference:string;value:string}):Promise<void>;
 getSecret(options:{reference:string}):Promise<{value:string}>;
 retainSecret(options:{reference:string}):Promise<void>;
 saveCsv(options:{name:string;content:string}):Promise<{saved:boolean}>;
}
const native=registerPlugin<NativeApi>('CueNative');
export interface SecretStore {put(reference:string,value:string):Promise<void>;get(reference:string):Promise<string>;retain(reference:string):Promise<void>}
export const nativeSecrets:SecretStore={
 put:(reference,value)=>native.putSecret({reference,value}),
 get:async reference=>(await native.getSecret({reference})).value,
 retain:reference=>native.retainSecret({reference})
};
export async function saveCsv(name:string,content:string){
 if(Capacitor.getPlatform()==='android')return (await native.saveCsv({name,content})).saved;
 const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return true;
}
