// Isolated, loopback-only test backend. Never reads production credentials.
const {randomBytes}=require('node:crypto');
const {spawn,spawnSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),https=require('node:https');
const root=path.resolve(__dirname,'..'),temp=process.env.TEMP;
const persistent=process.argv.includes('--persistent');
let password=randomBytes(24).toString('hex'),admin=randomBytes(32).toString('hex');
let database,env,tlsDirectory=temp;
function environment(){const url=new URL('postgresql://127.0.0.1:35439/cue_sync_dev');url.username='cue_dev';url.password=password;database=url.toString();env={...process.env,DATABASE_URL:database,DIRECT_URL:database,CUE_SYNC_ADMIN_TOKEN:admin,NEXT_TELEMETRY_DISABLED:'1'};}
environment();
function run(command,args,options={}){const r=spawnSync(command,args,{cwd:root,env,encoding:'utf8',...options});if(r.status!==0)throw Error('Development setup command failed: '+command);return r.stdout;}
let next,server,control,clubId,blocked=false,dropNext=false,uploads=[],stage='storage';
async function request(method,body){const r=await fetch('http://127.0.0.1:3101/api/device-sync/admin',{method,headers:{Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw Error('Admin HTTP '+r.status);return data;}
async function main(){
 if(persistent){const storage=require('./sync-dev-storage.cjs');const config=await storage.prepare();password=config.password;admin=config.admin;tlsDirectory=storage.home;environment();}
 else run('docker',['run','--rm','-d','--name','cue-emulator-sync-dev','-p','127.0.0.1:35439:5432','-e','POSTGRES_USER=cue_dev','-e','POSTGRES_DB=cue_sync_dev','-e','POSTGRES_PASSWORD='+password,'postgres:16']);
 for(let n=0;n<60;n++){const r=spawnSync('docker',['exec',persistent?'cue-sync-persistent-dev':'cue-emulator-sync-dev','pg_isready','-U','cue_dev'],{encoding:'utf8'});if(r.status===0)break;await new Promise(r=>setTimeout(r,1000));}
 stage='Prisma client generation';
 run(process.execPath,[path.join(root,'node_modules/prisma/build/index.js'),'generate','--schema','prisma/schema.prisma']);
 stage='development schema update';
 run(process.execPath,[path.join(root,'node_modules/prisma/build/index.js'),'db','execute','--file','prisma/device-sync.sql','--schema','prisma/schema.prisma']);
 // Website tables (Club/User/Table...) so phone owner sign-in can link a website club. Additive only.
 run(process.execPath,[path.join(root,'node_modules/prisma/build/index.js'),'db','execute','--file','prisma/website-dev.sql','--schema','prisma/schema.prisma']);
 if(persistent)require('./sync-dev-storage.cjs').markInitialized();
 stage='Next development server';
 next=spawn(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'dev','-H','127.0.0.1','-p','3101'],{cwd:root,env,stdio:['ignore','pipe','pipe']});
 // Drain pipes without echoing credentials or allowing long-running server logs to block its process.
 next.stdout.resume();next.stderr.resume();
 let nextReady=false;
 for(let n=0;n<120;n++){try{if((await fetch('http://127.0.0.1:3101/api/device-sync/admin')).status===401){nextReady=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 if(!nextReady)throw Error('Development Next server did not become ready');
 stage='HTTPS proxy';
 server=https.createServer({key:fs.readFileSync(path.join(tlsDirectory,persistent?'https-key.pem':'cue-sync-dev-key.pem')),cert:fs.readFileSync(path.join(tlsDirectory,persistent?'https-cert.pem':'cue-sync-dev-cert.pem'))},(req,res)=>{
  if(blocked){res.writeHead(503);res.end('Development network fault');return;}
  const parts=[];req.on('data',x=>parts.push(x));req.on('end',()=>{
   const body=Buffer.concat(parts);let event;try{event=JSON.parse(body).events?.[0];}catch{}
   const upstream=http.request({host:'127.0.0.1',port:3101,path:req.url,method:req.method,headers:{...req.headers,host:'localhost:3101'}},reply=>{
    if(event)uploads.push({eventId:event.id,kind:event.operation.kind,status:reply.statusCode});
    if(dropNext&&event&&reply.statusCode===200){dropNext=false;reply.resume();reply.on('end',()=>req.socket.destroy());return;}
    res.writeHead(reply.statusCode,reply.headers);reply.pipe(res);
   });upstream.on('error',()=>{res.writeHead(502);res.end('Development upstream unavailable');});upstream.end(body);
  });
 });
 await new Promise(r=>server.listen(3443,'127.0.0.1',r));
 control=http.createServer(async(req,res)=>{try{let body='';for await(const x of req)body+=x;const b=body?JSON.parse(body):{};
  let result;
  if(req.url==='/register'){const cache=request.registrations??=new Map();result=cache.get(b.deviceId);if(!result){result=await request('POST',clubId?{deviceId:b.deviceId,clubId}:{deviceId:b.deviceId,clubName:'Two-emulator DEV test'});cache.set(b.deviceId,result);}clubId=result.clubId;}
  else if(req.url==='/restore'&&!persistent){
   // Restore only this disposable DEV fixture after a host shutdown.
   const {PrismaClient}=require('../src/generated/client');const db=new PrismaClient({datasources:{db:{url:database}}});
   try{
    if(!b.clubId||!Array.isArray(b.devices)||!b.state?.tables)throw Error('Invalid fixture');
    await db.deviceSyncClub.create({data:{id:b.clubId,name:'Two-emulator DEV test (restored fixture)',revision:b.revision,state:b.state}});
    for(const device of b.devices)await db.deviceSyncDevice.create({data:{id:device.id,clubId:b.clubId,tokenHash:device.tokenHash}});
    clubId=b.clubId;result={restored:true,devices:b.devices.length,revision:b.revision};
   }finally{await db.$disconnect();}
  }
  else if(req.url==='/report')result=await request('GET');
  else if(req.url==='/revoke')result=await request('DELETE',{deviceId:b.deviceId});
  else if(req.url==='/fault'){blocked=!!b.blocked;dropNext=!!b.dropNext;result={blocked,dropNext};}
  else if(req.url==='/uploads')result=uploads;
  else if(req.url==='/stop'){res.end('{}');setTimeout(cleanup,50);return;}
  else {res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));
 }catch{res.writeHead(500);res.end('{"error":"Development control failed"}');}});
 await new Promise(r=>control.listen(3444,'127.0.0.1',r));
 console.log('READY: '+(persistent?'persistent':'disposable')+' DEV PostgreSQL; Next HTTP 3101; verified HTTPS 3443; loopback controller 3444. No credentials printed.');
 if(persistent){const storage=require('./sync-dev-storage.cjs');const reports=await request('GET');clubId=reports[0]?.id;try{console.log('Startup backup: '+storage.backup());}catch{console.error('Startup DEV backup failed; service remains available and previous backups are retained.');}setInterval(()=>{try{console.log('Hourly DEV backup: '+storage.backup());}catch{console.error('Hourly DEV backup failed; previous backups retained.');}},3600000);}
}
function cleanup(code=0){server?.close();control?.close();if(next)spawnSync('taskkill',['/pid',String(next.pid),'/T','/F'],{stdio:'ignore'});if(!persistent)spawnSync('docker',['stop','cue-emulator-sync-dev'],{stdio:'ignore'});process.exit(typeof code==='number'?code:0);}
process.on('SIGINT',cleanup);process.on('SIGTERM',cleanup);
main().catch(()=>{console.error('Isolated development setup failed at '+stage+'; no credentials printed.');cleanup(1);});
