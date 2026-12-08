/** Compare a retained pre-enrichment group with rich fixtures on the same running server. */
import {readFile,writeFile} from 'node:fs/promises';
const baseline=JSON.parse(await readFile('artifacts/demo-rich/backup-f2f3a3c/demo-presentation/checkpoint.json','utf8'));
const rich=JSON.parse(await readFile('artifacts/demo-rich/manifest.json','utf8'));
const a=JSON.parse(await readFile('artifacts/demo-rich/accounts.json','utf8'))[0];
const login=await fetch('http://127.0.0.1:19420/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:a.email,password:a.password,returnSecureToken:true})});
if(!login.ok)throw Error('Real emulator sign-in required');const session=await login.json();if(session.localId!==a.uid)throw Error('UID mismatch');
const records=[];
for(let round=0;round<12;round++)for(const [dataset,gid]of [['retained-baseline',baseline.context.groupId],['rich-community',rich.communityGroupId],['rich-main',rich.mainGroupId]])for(const kind of ['feedback','activity']){
 const path=kind==='feedback'?`/groups/${gid}/places/dalat-01/feedback`:`/groups/${gid}/place-activity`;
 const at=performance.now();const r=await fetch('http://127.0.0.1:4020/api'+path,{headers:{Authorization:'Bearer '+session.idToken}});const bytes=await r.arrayBuffer();
 if(!r.ok)throw Error('Benchmark HTTP '+r.status);const value=JSON.parse(new TextDecoder().decode(bytes));
 records.push({dataset,kind,round,ms:Math.round(100*(performance.now()-at))/100,responseBytes:bytes.byteLength,ratings:kind==='feedback'?value.rating.count:null,commentsOnPage:kind==='feedback'?value.comments.length:null,places:kind==='activity'?value.places.length:null});
}
const summaries=[];for(const dataset of ['retained-baseline','rich-community','rich-main'])for(const kind of ['feedback','activity']){
 const rows=records.filter(r=>r.dataset===dataset&&r.kind===kind&&r.round>0),times=rows.map(r=>r.ms).sort((a,b)=>a-b);
 summaries.push({dataset,kind,samples:rows.length,medianMs:times[Math.floor(times.length/2)],p95Ms:times[Math.min(times.length-1,Math.ceil(times.length*.95)-1)],responseBytes:rows[0].responseBytes,ratings:rows[0].ratings,commentsOnPage:rows[0].commentsOnPage,places:rows[0].places});
}
const result={at:new Date().toISOString(),scope:'Interleaved API reads of retained pre-enrichment group and rich groups on the same backend; first round excluded. Not a controlled before/after device FPS or production load benchmark.',summaries,records};
await writeFile('artifacts/demo-rich/performance.json',JSON.stringify(result,null,2));console.log(JSON.stringify(summaries));
