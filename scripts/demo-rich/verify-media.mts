import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {get} from 'node:http';
const results=[];
for(const id of ['dalat-01','dalat-08','dalat-20']){
 const start=performance.now(),url='http://127.0.0.1:4020/api/demo-rich/photos/'+id+'.jpg';
 const r=await fetch(url);assert.equal(r.status,200);assert.match(r.headers.get('content-type')||'',/image\/jpeg/);
 const bytes=Buffer.from(await r.arrayBuffer()),local=await readFile('artifacts/demo-rich/photos/'+id+'.jpg');
 assert.equal(createHash('sha256').update(bytes).digest('hex'),createHash('sha256').update(local).digest('hex'));
 const conditional=await new Promise<number|undefined>((resolve,reject)=>{get(url,{headers:{'if-none-match':r.headers.get('etag')!}},response=>{response.resume();resolve(response.statusCode);}).on('error',reject);});assert.equal(conditional,304);
 results.push({id,status:r.status,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),conditionalStatus:conditional,cacheControl:r.headers.get('cache-control'),elapsedMs:Math.round((performance.now()-start)*100)/100});
}
const {demoEnv}=await import('../demo/config.mjs');Object.assign(process.env,demoEnv,{DEMO_DATASET:'BASELINE'});
const {app}=await import('../../apps/server/src/app.js');
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
const port=(server.address() as {port:number}).port;
const disabled=await fetch(`http://127.0.0.1:${port}/api/demo-rich/photos/dalat-01.jpg`);assert.equal(disabled.status,401);
server.close();
const result={status:'PASS',photos:results,baselinePublicMediaDisabled:true,scope:'Real local HTTP, exact cached file bytes and conditional 304; no device FPS claim'};
await writeFile('artifacts/demo-rich/media-verification.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));process.exit(0);
