const {execFileSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path');
const {connect,pause}=require('./emulator-ui.cjs');
const adb=process.env.LOCALAPPDATA+'/Android/Sdk/platform-tools/adb.exe';
async function main(){
 const directory=path.resolve(__dirname,'../docs/test-evidence');fs.mkdirSync(directory,{recursive:true});
 for(const [serial,port,label] of [['emulator-5554',9223,'a'],['emulator-5556',9224,'b']]){
  const d=await connect(serial,port);
  try{
   await d.nav('dashboard');await d.evaluate('document.querySelector("main>details").open=false;window.scrollTo(0,0)');await pause(1000);
   const file=path.join(directory,'2026-12-02-emulator-'+label+'.png');
   fs.writeFileSync(file,execFileSync(adb,['-s',serial,'exec-out','screencap','-p'],{timeout:20000}));
   const crash=execFileSync(adb,['-s',serial,'logcat','-d','-b','crash'],{encoding:'utf8',timeout:20000});
   const exits=execFileSync(adb,['-s',serial,'shell','dumpsys','activity','exit-info','com.aegisx.cue.dev'],{encoding:'utf8',timeout:20000});
   console.log(JSON.stringify({serial,screenshot:file,cueInCrashBuffer:crash.includes('com.aegisx.cue.dev'),fatalExit:/reason=[456] [(]/.test(exits),expectedStops:(exits.match(/USER[ _]REQUESTED/g)||[]).length}));
  }finally{d.close();}
 }
}
main().catch(e=>{console.error('Evidence capture failed: '+e.message);process.exitCode=1;});
