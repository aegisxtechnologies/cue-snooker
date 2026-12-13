const {execFileSync}=require('node:child_process');
const adb=process.env.LOCALAPPDATA+'/Android/Sdk/platform-tools/adb.exe';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function shell(serial,...args){return execFileSync(adb,['-s',serial,...args],{encoding:'utf8',timeout:40000}).trim();}
async function acceptNativeDialog(serial){
 const fs=require('node:fs'),path=require('node:path'),local=path.join(process.env.TEMP,'cue-dialog-'+serial+'.xml');
 for(let attempt=0;attempt<3;attempt++){
 await pause(400);
 shell(serial,'shell','uiautomator','dump','/sdcard/cue-dialog.xml');
 execFileSync(adb,['-s',serial,'pull','/sdcard/cue-dialog.xml',local],{stdio:'pipe',timeout:10000});
 const xml=fs.readFileSync(local,'utf8'),button=xml.match(/<node[^>]*resource-id="android:id\/button1"[^>]*>/)?.[0];
 const bounds=button?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
 if(!bounds)continue;
 shell(serial,'shell','input','tap',String(Math.floor((+bounds[1]+ +bounds[3])/2)),String(Math.floor((+bounds[2]+ +bounds[4])/2)));return;
 }
 throw Error('Native confirmation button missing');
}
async function connect(serial,port,options={}){
 let target;const deadline=Date.now()+30000;
 while(!target&&Date.now()<deadline){
  try{
   const pid=shell(serial,'shell','pidof','com.aegisx.cue.dev');
   if(pid){shell(serial,'forward','tcp:'+port,'localabstract:webview_devtools_remote_'+pid);
    const targets=await(await fetch('http://127.0.0.1:'+port+'/json',{signal:AbortSignal.timeout(2000)})).json();
    target=targets.find(t=>t.url.startsWith('https://localhost'));
   }
  }catch{/* WebView's debug socket appears after the Android activity starts. */}
  if(!target)await pause(300);
 }
 if(!target)throw Error('Cue WebView not ready after 30 seconds: '+serial);
 const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 let id=0;const pending=new Map(),dialogs=[];
 ws.onmessage=({data})=>{const msg=JSON.parse(data);if(msg.id){const p=pending.get(msg.id);if(p){pending.delete(msg.id);msg.error?p.reject(Error(msg.error.message)):p.resolve(msg.result);}}else if(msg.method==='Page.javascriptDialogOpening'){dialogs.push(msg.params.message);if(options.nativeDialogs){setImmediate(async()=>{try{await acceptNativeDialog(serial);}catch{for(const p of pending.values())p.reject(Error('Native confirmation could not be tapped; inspect the emulator.'));pending.clear();}});}else void send('Page.handleJavaScriptDialog',{accept:true});}};
 function send(method,params={}){return new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});ws.send(JSON.stringify({id:key,method,params}));setTimeout(()=>{if(pending.has(key)){pending.delete(key);reject(Error('CDP timeout '+method));}},20000).unref();});}
 await send('Page.enable');
 async function evaluate(expression){const x=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(x.exceptionDetails)throw Error((x.exceptionDetails.exception?.description||x.exceptionDetails.text).split('\n')[0]);return x.result?.value;}
 const text=()=>evaluate('document.body?.innerText || ""');
 async function wait(test,timeout=30000){const until=Date.now()+timeout;do{const value=await test();if(value)return value;await pause(250);}while(Date.now()<until);throw Error('UI condition timed out on '+serial);}
 async function click(label){const found=await evaluate('(()=>{const b=[...document.querySelectorAll("button")].find(e=>e.innerText.trim()==='+JSON.stringify(label)+');if(!b||b.disabled)return false;b.click();return true;})()');if(!found)throw Error('Button unavailable: '+label+' on '+serial);await pause(250);}
 // Stopping asks for confirmation in a sheet; the card button only opens it. The sheet closes once the stop is stored.
 async function stop(label='Stop'){await click(label);await click('Stop without a bill');await wait(async()=>!(await text()).includes('Keep the timer running'),10000);}
 async function input(label,value){await evaluate('(()=>{const e=document.querySelector('+JSON.stringify('[aria-label="'+label+'"]')+');if(!e)throw Error("Input missing");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,'+JSON.stringify(value)+');e.dispatchEvent(new Event("input",{bubbles:true}));})()');await pause(150);}
 async function nav(route){await evaluate('location.hash='+JSON.stringify('/'+route));await pause(350);}
 async function status(){return evaluate('(()=>{const s=document.querySelector("main>details");return {summary:s?.querySelector("summary")?.innerText,text:s?.querySelector("p")?.innerText,error:s?.querySelector("[role=status]")?.innerText};})()');}
 async function open(){await evaluate('document.querySelector("main>details").open=true');}
 async function sync(){await open();await click('Sync now');await wait(async()=>!await evaluate('[...document.querySelectorAll("button")].find(b=>b.innerText==="Sync now")?.disabled'));return status();}
 async function checkpoint(){return evaluate('(async()=>{const r=await Capacitor.Plugins.CapacitorSQLite.query({database:"cue_club_v1",statement:"SELECT value FROM cue_checkpoint WHERE id=1",values:[]});const c=JSON.parse(r.values[0].value);return {deviceId:c.deviceId,clubId:c.clubId,revision:c.revision,state:c.state,pending:c.pending,error:c.error,archives:c.archives.length};})()');}
 return {serial,send,evaluate,text,wait,click,stop,input,nav,status,open,sync,checkpoint,dialogs,close:()=>ws.close()};
}
async function control(route,body){const r=await fetch('http://127.0.0.1:3444/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});if(!r.ok)throw Error('Test control '+r.status);return r.json();}
module.exports={connect,pause,shell,control};
if(require.main===module)(async()=>{const serial=process.argv[2]||'emulator-5554';const d=await connect(serial,serial.endsWith('5554')?9223:9224);console.log((await d.text()).slice(0,5000));console.log(JSON.stringify(await d.status()));d.close();})().catch(e=>{console.error(e.message);process.exitCode=1;});
