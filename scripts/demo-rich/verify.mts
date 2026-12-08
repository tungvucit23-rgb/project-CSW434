import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
process.env.DEMO_DATASET='DEMO_RICH';
const {demoEnv,runtime}=await import('../demo/config.mjs');Object.assign(process.env,demoEnv,{METADATA_SERVER_DETECTION:'none'});
const {firestore}=await import('../../apps/server/src/firebase/admin.js');
const {firestoreGroups:groups}=await import('../../apps/server/src/repositories/groups/firestore.js');
const fs=firestore(),m=JSON.parse(await readFile('artifacts/demo-rich/manifest.json','utf8'));
const users=JSON.parse(await readFile('artifacts/demo-rich/accounts.json','utf8'));
const community=await groups.getForMember(m.communityGroupId,users[3].uid);
await groups.joinByCode(users[0].uid,community.inviteCode);
const tokens:string[]=[];
for(const u of users.slice(0,4)){
 const r=await fetch('http://127.0.0.1:19420/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:u.email,password:u.password,returnSecureToken:true})});
 assert.equal(r.status,200);const session=await r.json();assert.equal(session.localId,u.uid);tokens.push(session.idToken);
}
const timings:any[]=[];
async function api(path:string,i=0,method='GET',body?:unknown,expected=200){
 const start=performance.now();const r=await fetch('http://127.0.0.1:4020/api'+path,{method,headers:{Authorization:'Bearer '+tokens[i],'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
 const value=await r.json();timings.push({path,ms:Math.round((performance.now()-start)*100)/100,status:r.status});assert.equal(r.status,expected,JSON.stringify(value));return value;
}
assert.equal((await api('/groups/'+m.mainGroupId)).members.length,3);
await api('/groups/'+m.mainGroupId,3,'GET',undefined,404);
const p='/groups/'+m.communityGroupId+'/places/dalat-01/feedback';
const first=await api(p);assert.equal(first.rating.count,27);assert.equal(first.comments.length,20);
const second=await api(p+'?cursor='+encodeURIComponent(first.nextCursor));assert.equal(second.comments.length,10);
assert.equal(new Set([...first.comments,...second.comments].map(c=>c.id)).size,30);
const personal=await api('/personal-itineraries',1);
for(let i=0;i<2;i++)if(!personal.some(p=>p.name===`[DEMO_RICH] Lịch cá nhân mẫu ${i+1}`))await api('/personal-itineraries',1,'POST',{name:`[DEMO_RICH] Lịch cá nhân mẫu ${i+1}`,cityId:'dalat',tripDate:community.tripDate,startMinute:480,budgetVnd:500000,items:['dalat-01','dalat-03','dalat-04'].map(placeId=>({placeId,durationMin:45}))},201);
for(let i=0;i<5;i++){
 assert.equal((await api('/places?cityId=dalat')).length,80);
 await api('/places?cityId=dalat&q='+encodeURIComponent('cafe'));
 await api(p);await api('/groups/'+m.mainGroupId+'/place-activity');
}
const votes=await fs.collection(`groups/${m.communityGroupId}/placeRatings`).get();
let count=0;for(const d of votes.docs){const v=await d.ref.collection('votes').get();assert.equal(v.size,d.get('count'));assert.equal(v.docs.reduce((s,x)=>s+x.get('stars'),0),d.get('sum'));count+=v.size;}
assert.equal(count,480);
const result={status:'PASS',dataset:'DEMO_RICH',scope:'API and Firestore; native UI rehearsal separate',mainMembers:3,communityRatingCount:count,pagination:{first:20,second:10,overlap:0},crossGroupAccessDenied:true,timings,baselineComparison:'NOT_MEASURED_YET',defaultPromoted:false};
await writeFile('artifacts/demo-rich/api-verification.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));process.exit(0);
