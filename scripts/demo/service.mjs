import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { resolve,extname,sep } from 'node:path';
import { root,runtime,ports,api,demoEnv,ready,project } from './config.mjs';
import { populate } from './populate.mjs';
Object.assign(process.env,demoEnv);
const state=JSON.parse(await readFile(resolve(runtime,'state.json'),'utf8'));
if(!process.env.FIREBASE_DEMO_CLI)throw Error('Missing managed Firebase CLI');

const node=process.execPath;
await mkdir(resolve(runtime,'exports'),{recursive:true});
function run(args, env=demoEnv) {
  return new Promise((resolvePromise,reject)=>{
    const child=spawn(node,args,{cwd:root,env,windowsHide:true,stdio:'inherit'});
    child.once('error',reject);child.once('exit',code=>code===0?resolvePromise():reject(Error('Child failed with code '+code)));
  });
}
// Imported snapshots already contain the demo data; preserve them without reseeding.
if(process.env.DEMO_IMPORTED!=='true')await run(['--import','tsx','scripts/demo/seed.mts']);
const backend=spawn(node,['--import','tsx','src/index.ts'],{cwd:resolve(root,'apps/server'),env:demoEnv,windowsHide:true,stdio:'inherit'});
process.on('exit',()=>backend.kill());
backend.on('error',error=>{console.error(error.message);process.exit(1);});
await ready(api+'/api/health');
if(process.env.DEMO_IMPORTED!=='true')await populate();
const webRoot=resolve(root,'apps/mobile/dist');
const web=createServer(async(req,res)=>{
  try {
    const path=resolve(webRoot,'.'+new URL(req.url,'http://localhost').pathname);
    const file=path===webRoot?resolve(webRoot,'index.html'):path;
    if(!file.startsWith(webRoot+sep))return res.writeHead(403).end();
    const bytes=await readFile(file);
    const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.png':'image/png','.ttf':'font/ttf','.json':'application/json'};
    res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'}).end(bytes);
  }catch{res.writeHead(404).end();}
});
web.listen(ports.web,'127.0.0.1');
let stopping=false;
async function snapshot() {
  const target=resolve(runtime,'exports',new Date().toISOString().replace(/[:.]/g,'-'));
  const response=await fetch('http://127.0.0.1:'+ports.hub+'/_admin/export',{
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({path:target,initiatedBy:'dichung-local-demo',targets:['auth','firestore']}),
    signal:AbortSignal.timeout(120000)
  });
  if(!response.ok)throw Error('Firebase export failed '+response.status);
  const manifest=JSON.parse(await readFile(resolve(target,'firebase-export-metadata.json'),'utf8'));
  if(!manifest.auth || !manifest.firestore)throw Error('Incomplete demo export');
  await writeFile(resolve(runtime,'latest.json'),JSON.stringify({path:target}));
  return target;
}
await snapshot();
const control=createServer(async(req,res)=>{
  if(req.headers['x-demo-control']!==state.key)return res.writeHead(403).end();
  if(req.url==='/status')return res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify({project,ready:true,pid:process.pid}));
  if(req.method==='POST' && req.url==='/stop' && !stopping) {
    stopping=true;
    try {await snapshot();}catch(error){stopping=false;return res.writeHead(500).end(error.message);}
    backend.kill();web.close();res.writeHead(200).end('Saved demo snapshot');
    control.close(()=>process.exit(0));
    return;
  }
  res.writeHead(404).end();
});
control.listen(ports.control,'127.0.0.1',()=>console.log('DEMO_READY '+project));
backend.once('exit',code=>{if(!stopping){console.error('Backend exited '+code);process.exit(1);}});
