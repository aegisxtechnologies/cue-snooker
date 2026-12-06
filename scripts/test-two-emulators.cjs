// Drives the actual React DOM inside two Android WebViews; native SQLite and HTTPS remain real.
const assert=require('node:assert/strict');
const {connect,control,pause,shell}=require('./emulator-ui.cjs');
async function main(){
 const mode=process.argv[2]||'inspect',serial=process.argv[3]||'emulator-5554';
 const d=await connect(serial,serial.endsWith('5554')?9223:9224);
 try{
 await d.wait(async()=> (await d.text()).includes('Device & sync'));await d.open();
 if(mode==='pair'){
  const before=await d.checkpoint();const reg=await control('register',{deviceId:before.deviceId});
  await d.input('Development backend URL','https://10.0.2.2:3443');await d.input('Device pairing token',reg.token);
  await d.click('Pair registered device');
  await d.wait(async()=>{const c=await d.checkpoint();return c.clubId===reg.clubId;},45000);
  await d.sync();const after=await d.checkpoint();
  console.log(JSON.stringify({device:serial,paired:after.clubId===reg.clubId,revision:after.revision,tables:after.state.tables.length,logs:after.state.logs.length,pending:after.pending.length,error:after.error,archives:after.archives}));
 }else{
  console.log(await d.text());const c=await d.checkpoint();console.log(JSON.stringify({revision:c.revision,tables:c.state.tables,sessions:c.state.sessions,logs:c.state.logs,pending:c.pending.length,error:c.error,archives:c.archives}));
 }
 }finally{d.close();}
}
main().catch(e=>{console.error('Emulator check failed: '+e.message);process.exitCode=1;});
