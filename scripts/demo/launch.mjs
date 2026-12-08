import { spawn,execFileSync } from 'node:child_process';
import { readFile,writeFile,mkdir,rename,stat,open } from 'node:fs/promises';
import { resolve,dirname } from 'node:path';
import { existsSync,readdirSync } from 'node:fs';
import { randomBytes,createHash } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { io } from 'socket.io-client';
import { root,runtime,output,ports,api,project,firebaseConfig,demoEnv,ready } from './config.mjs';
const action=process.argv[2]||'check';
await mkdir(runtime,{recursive:true});
const stateFile=resolve(runtime,'state.json');
const configFile=resolve(runtime,'firebase.json');
await writeFile(configFile,JSON.stringify(firebaseConfig,null,2));
const readState=async()=>JSON.parse(await readFile(stateFile,'utf8').catch(()=> '{}'));
const exec=(file,args)=>execFileSync(file,args,{cwd:root,encoding:'utf8',windowsHide:true,stdio:'pipe',timeout:30000});
async function managed(path,method='GET') {
  const state=await readState();
  return fetch('http://127.0.0.1:'+ports.control+path,{method,headers:{'x-demo-control':state.key||''},signal:AbortSignal.timeout(method==='POST'?120000:3000)});
}
async function waitShutdown() {
  const until=Date.now()+60000;
  while(Date.now()<until) {
    try {await fetch('http://127.0.0.1:'+ports.hub+'/emulators',{signal:AbortSignal.timeout(1000)});}
    catch {return;}
    await new Promise(r=>setTimeout(r,500));
  }
  throw Error('Firebase is still shutting down. Read the managed runtime log.');
}
function ldTools() {
  const candidates=[process.env.LDPLAYER_HOME,'C:/LDPlayer/LDPlayer9','D:/LDPlayer/LDPlayer9'];
  try {
    const detected=exec('powershell.exe',['-NoProfile','-Command',"(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | Where-Object DisplayName -Match 'LDPlayer' | Select-Object -First 1).DisplayIcon"]).trim().replace(/^"|"$/g,'');
    if(detected)candidates.push(dirname(detected));
  }catch{}
  const directory=candidates.find(p=>p && existsSync(resolve(p,'ldconsole.exe')) && existsSync(resolve(p,'adb.exe')));
  if(!directory)throw Error('Set LDPLAYER_HOME to the installed LDPlayer directory.');
  return {console:resolve(directory,'ldconsole.exe'),adb:resolve(directory,'adb.exe')};
}
function firebaseCli() {
  const local=resolve(root,'node_modules/firebase-tools/lib/bin/firebase.js');
  if(existsSync(local))return local;
  const cache=resolve(process.env.LOCALAPPDATA,'npm-cache/_npx');
  for(const name of existsSync(cache)?readdirSync(cache):[]) {
    const file=resolve(cache,name,'node_modules/firebase-tools/lib/bin/firebase.js');
    if(existsSync(file))return file;
  }
  throw Error('Install Firebase CLI using npm install --save-dev firebase-tools before demo.');
}
async function android(launch = true) {
  const tools=ldTools(),index=process.env.LDPLAYER_INDEX||'0';
  if(!exec(tools.console,['list2']).split(/\r?\n/).some(line=>line.startsWith(index+',') && line.split(',')[4]==='1')) {
    if(!launch)throw Error('LDPlayer is stopped');
    exec(tools.console,['launch','--index',index]);
  }
  let serial='';
  const until=Date.now()+180000;
  while(Date.now()<until) {
    try {
      serial=exec(tools.console,['adb','--index',index,'--command','get-serialno']).trim().split(/\r?\n/).find(s=>s.startsWith('emulator-')||/^127\.0\.0\.1:\d+$/.test(s))||'';
      if(serial && exec(tools.adb,['-s',serial,'shell','getprop','sys.boot_completed']).trim()==='1')break;
    }catch{}
    await new Promise(r=>setTimeout(r,1500));
  }
  if(!serial)throw Error('LDPlayer ADB not ready');
  for(const port of [ports.api,ports.auth])exec(tools.adb,['-s',serial,'reverse','tcp:'+port,'tcp:'+port]);
  const abi=exec(tools.adb,['-s',serial,'shell','getprop','ro.product.cpu.abilist']).trim();
  if(!abi.includes('x86_64')&&!abi.includes('arm64-v8a'))throw Error('Unsupported LDPlayer ABI '+abi);
  return {...tools,serial,abi};
}
async function check() {
  let fails=0;
  const test=async(name,fn)=>{try{await fn();console.log('PASS '+name);}catch(e){fails++;console.log('FAIL '+name+' '+e.message);}};
  await test('managed runtime',async()=>{if(!(await managed('/status')).ok)throw Error('Not ready');});
  await test('Backend Firestore health',async()=>{const r=await ready(api+'/api/health',5000);const h=await r.json();if(!h.firestore?.ready||!h.firestore.domains.includes('core'))throw Error('Firestore core unavailable');});
  for(const [name,url] of [['Firebase Auth','http://127.0.0.1:'+ports.auth+'/emulator/v1/projects/'+project+'/config'],['Firestore','http://127.0.0.1:'+ports.firestore+'/']])
    await test(name,async()=>{const r=await fetch(url,{signal:AbortSignal.timeout(3000)});if(r.status>=500)throw Error('Service unavailable');});
  await test('APK',()=>stat(resolve(output,'DiChung-1.0.0-LDPlayer-Demo.apk')));
  await test('LDPlayer, ABI and ADB reverse',async()=>{const a=await android();console.log(a.serial+' '+a.abi);});
  await test('REST and Socket.IO',async()=>{
    const r=await fetch(api+'/api/auth/demo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({persona:'leader'})});
    if(!r.ok)throw Error('Demo auth unavailable');
    const {token}=await r.json();
    await new Promise((resolvePromise,reject)=>{
      const socket=io(api,{auth:{token},transports:['websocket'],timeout:10000,reconnection:false});
      const timer=setTimeout(()=>{socket.disconnect();reject(Error('Socket timeout'));},12000);
      socket.once('connect',()=>socket.emit('group:join',{groupId:'demo-group'},ack=>{clearTimeout(timer);socket.disconnect();ack?.ok?resolvePromise():reject(Error('Room denied'));}));
      socket.once('connect_error',e=>{clearTimeout(timer);socket.disconnect();reject(e);});
    });
  });
  if(fails)throw Error(fails+' demo checks failed');
}
try {
  if(action==='start' || action==='services') {
    if(action==='start') {
      const metadata=JSON.parse(await readFile(resolve(output,'APK_METADATA.json'),'utf8'));
      const apkBytes=await readFile(resolve(output,'DiChung-1.0.0-LDPlayer-Demo.apk'));
      if(createHash('sha256').update(apkBytes).digest('hex')!==metadata.sha256)throw Error('Demo APK checksum mismatch. Re-run scripts/demo/package.mjs after building.');
    }
    let running=false;
    try{running=(await managed('/status')).ok;}catch{}
    if(!running) {
      const cli=firebaseCli();
      exec('java',['-version']);
      const javaHome=process.env.DEMO_JAVA_HOME || (existsSync('C:/Program Files/Java/jdk-21') ? 'C:/Program Files/Java/jdk-21' : process.env.JAVA_HOME);
      const env = {
  ...demoEnv,
  FIREBASE_DEMO_CLI: cli,
  JAVA_HOME: javaHome
};

const originalPath =
  process.env.Path || process.env.PATH || '';

for (const key of Object.keys(env)) {
  if (key.toLowerCase() === 'path') {
    delete env[key];
  }
}

env.PATH = [
  resolve(javaHome, 'bin'),
  ...originalPath.split(';').filter(
    p => !/jdk-17|Oracle\\Java\\javapath/i.test(p)
  )
].join(';');

console.log('Firebase JAVA_HOME:', env.JAVA_HOME);
console.log('Firebase Java PATH:', env.PATH.split(';')[0]);
      const previousState=await readState();
      if(previousState.starter && Date.now()-previousState.startedAt<300000) {
        let alive=false;
        try{process.kill(previousState.starter,0);alive=true;}catch{}
        if(alive)throw Error('Demo startup is already running. Wait for its result.');
      }
      const key=randomBytes(32).toString('hex');
      await writeFile(stateFile,JSON.stringify({key,project,starter:process.pid,startedAt:Date.now()}));
      const log=await open(resolve(runtime,'services.log'),'a');
      const args=[cli,'emulators:exec','--only','auth,firestore','--ui','--project',project,'--config',configFile,'--non-interactive'];
      try {
        const latest=JSON.parse(await readFile(resolve(runtime,'latest.json'),'utf8'));
        if(existsSync(resolve(latest.path,'firebase-export-metadata.json'))) {
          args.push('--import',latest.path);
          env.DEMO_IMPORTED='true';
        }
      } catch {}
      args.push('node "'+resolve(root,'scripts/demo/service.mjs')+'"');
      const child=spawn(process.execPath,args,{cwd:runtime,env,windowsHide:true,detached:true,stdio:['ignore',log.fd,log.fd]});
      child.unref();await log.close();
      const start=Date.now();
      while(Date.now()-start<300000) {
        if(child.exitCode!==null)throw Error('Firebase runtime exited. Read artifacts/demo/runtime/services.log');
        try{if((await managed('/status')).ok){running=true;break;}}catch{}
        await new Promise(r=>setTimeout(r,1500));
      }
      if(!running)throw Error('Demo startup failed. Read artifacts/demo/runtime/services.log');
    }
    // Presentation manages its dedicated instances; never start legacy instance 0 here.
    if(action==='services') { console.log('SHARED DEMO SERVICES READY'); process.exit(0); }
    const device=await android();
    const apk=resolve(output,'DiChung-1.0.0-LDPlayer-Demo.apk');
    const meta=JSON.parse(await readFile(resolve(output,'APK_METADATA.json'),'utf8'));
    const installed=resolve(runtime,'installed-'+device.serial.replace(/[^a-z0-9]/gi,'')+'.json');
    let previous='';try{previous=await readFile(installed,'utf8');}catch{}
    if(previous!==meta.sha256 || !exec(device.adb,['-s',device.serial,'shell','pm','path','vn.dichung.travel']).includes('package:')) {
      exec(device.adb,['-s',device.serial,'install','-r',apk]);
      await writeFile(installed,meta.sha256);
    }
    exec(device.adb,['-s',device.serial,'shell','am','start','-W','-n','vn.dichung.travel/.MainActivity']);
    await check();
    console.log('DEMO STARTED. Browser collaborator http://127.0.0.1:'+ports.web);
  }else if(action==='check')await check();
  else if(action==='restart') {
    if(!(await managed('/status')).ok)throw Error('Managed demo must be running before restart.');
    const saved=await managed('/stop','POST');
    if(!saved.ok)throw Error(await saved.text());
    console.log(await saved.text());
    await waitShutdown();
    const latest=JSON.parse(await readFile(resolve(runtime,'latest.json'),'utf8'));
    const manifest=JSON.parse(await readFile(resolve(latest.path,'firebase-export-metadata.json'),'utf8'));
    if(!manifest.auth || !manifest.firestore)throw Error('Incomplete restart snapshot; services remain stopped.');
    await new Promise((done,reject)=>{
      const child=spawn(process.execPath,[resolve(root,'scripts/demo/launch.mjs'),'services'],{cwd:root,env:process.env,windowsHide:true,stdio:'inherit'});
      child.once('error',reject);
      child.once('exit',code=>code===0?done():reject(Error('Managed restart failed: '+code)));
    });
  }
  else if(action==='stop') {
    let status;
    try{status=await managed('/status');}catch{}
    if(!status?.ok)console.log('Demo is already stopped.');
    else {
      try {const device=await android(false);exec(device.adb,['-s',device.serial,'shell','am','force-stop','vn.dichung.travel']);}catch {}
      const r=await managed('/stop','POST');
      if(!r.ok)throw Error(await r.text());
      console.log(await r.text());await waitShutdown();
    }
  }else if(action==='reset') {
    const prompt=createInterface({input:process.stdin,output:process.stdout});
    const answer=await prompt.question('Reset ONLY local LDPlayer demo data? Type RESET to confirm: ');prompt.close();
    if(answer!=='RESET'){console.log('Reset cancelled.');process.exit(0);}
    try{const r=await managed('/status');if(r.ok){const s=await managed('/stop','POST');if(!s.ok)throw Error(await s.text());await waitShutdown();}}catch(error){if(error.message!=='fetch failed')throw error;}
    const pointer=resolve(runtime,'latest.json');
    if(existsSync(pointer))await rename(pointer,resolve(runtime,'latest-before-reset-'+Date.now()+'.json'));
    console.log('Snapshots preserved. Run START_DEMO to create fresh local demo data.');
  }else throw Error('Unknown action '+action);
}catch(error){console.error('FAIL '+error.message);process.exitCode=1;}
