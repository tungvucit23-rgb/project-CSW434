// Real provider acceptance; no HTTP doubles. Separate backend port and disposable group.
import {spawn} from 'node:child_process';
import {writeFile,mkdir,open} from 'node:fs/promises';
import {resolve} from 'node:path';
import {demoEnv,root,ready} from './demo/config.mjs';
const port=4022,api=`http://127.0.0.1:${port}/api`,results=[];
const plannerOnly=process.argv.includes('--planner-only'),infeasibleOnly=process.argv.includes('--infeasible-only');
await mkdir('artifacts/ai',{recursive:true});const log=await open('artifacts/ai/acceptance-server.log','a');
const server=spawn(process.execPath,['--import','tsx','src/index.ts'],{cwd:resolve(root,'apps/server'),env:{...demoEnv,PORT:String(port)},windowsHide:true,stdio:['ignore',log.fd,log.fd]});await log.close();
let group,token;
async function call(path,method='GET',body,actor=token){const r=await fetch(api+path,{method,headers:{'content-type':'application/json',...(actor?{authorization:'Bearer '+actor}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(85000)});return {status:r.status,body:r.status===204?null:await r.json()};}
async function test(name,path,body,method='POST'){
 await new Promise(resolve=>setTimeout(resolve,12000));
 const at=Date.now();const r=await call(path,method,body);const ai=r.body?.ai;
 const pass=r.status<300 && r.body?.engine==='LLM' && ai?.provider==='GEMINI' && ai.validation==='VALID';
 const entry={name,http:r.status,status:pass?'REAL_AI_PASS':'BLOCKED',elapsedMs:Date.now()-at,ai:ai||null,fallbackReason:r.body?.fallbackReason||null,errorCode:r.body?.code||null,placeIds:r.body?.recommendations?.map(x=>x.placeId)||r.body?.items?.map(x=>x.placeId)||[]};
 results.push(entry);console.log(JSON.stringify(entry));return r.body;
}
try{
 await ready(api+'/health',90000);
 const login=await call('/auth/demo','POST',{persona:'leader'},null);token=login.body.token;
 const member=(await call('/auth/demo','POST',{persona:'member'},null)).body;
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(Date.now()+86400000));
 const input={cityId:'dalat',tripDate:date,startHour:8,durationHours:12,budgetPerPersonVnd:500000,mode:'demo'};
 for(const [name,extra]of (plannerOnly||infeasibleOnly?[]:[['Nature',{categories:['NATURE']}],['Food',{categories:['FOOD_CAFES']}],['Low budget',{budgetPerPersonVnd:0}],['High budget',{budgetPerPersonVnd:2000000}]]))
  await test(name,'/ai/recommendations',{...input,...extra});
 group=(await call('/groups','POST',{name:'Real AI acceptance '+Date.now(),cityId:'dalat',tripDate:date,startHour:8,endHour:20,budgetPerPersonVnd:500000,mode:'DEMO'})).body;
 await call('/groups/join','POST',{code:group.inviteCode},member.token);
 await call(`/groups/${group.id}/preferences`,'PATCH',{categories:['Thiên nhiên'],environmentPreference:'ANY',travelStyles:['NATURE']});
 await call(`/groups/${group.id}/preferences`,'PATCH',{categories:['Văn hóa'],environmentPreference:'INDOOR',travelStyles:['CULTURE']},member.token);
 if(!plannerOnly&&!infeasibleOnly)await test('Mixed group preferences', '/ai/recommendations',{...input,groupId:group.id});
 const places=(await call('/places?cityId=dalat')).body.filter(p=>p.geographyVerified&&['dalat-01','dalat-03'].includes(p.id));
 for(const p of places)await call(`/groups/${group.id}/wishlist`,'POST',{placeId:p.id});
 if(!infeasibleOnly){
  await test('Group itinerary',`/groups/${group.id}/plans/generate`,{mode:'demo'});
  await test('Personal itinerary','/personal-itineraries/generate',{name:'Real AI acceptance',cityId:'dalat',tripDate:date,startMinute:480,budgetVnd:500000,items:places.slice(0,4).map(p=>({placeId:p.id,durationMin:60}))});
 }
 // DEMO weather is explicitly simulated even when the model is real.
 if(!plannerOnly&&!infeasibleOnly)await test('Rain-informed candidates','/ai/recommendations',{...input,environmentPreference:'INDOOR',limit:4});
 // Valid late window, not a schema-invalid hour: prove business infeasibility.
 const impossible=await call('/ai/recommendations','POST',{...input,durationHours:.5,startHour:23,categories:['NATURE'],environmentPreference:'OUTDOOR'});
 results.push({name:'Infeasible Discovery',status:impossible.status===200&&impossible.body?.recommendations?.length===0?'SAFE_EMPTY':'REVIEW',http:impossible.status,ai:impossible.body?.ai||null,candidateCount:impossible.body?.candidateCount,errorCode:impossible.body?.code||null});
 await call(`/groups/${group.id}`,'PATCH',{startHour:23,endHour:24});
 const infeasiblePlan=await call(`/groups/${group.id}/plans/generate`,'POST',{mode:'demo'});
 results.push({name:'Infeasible Planner',status:infeasiblePlan.status===422&&infeasiblePlan.body?.code==='NO_FEASIBLE_PLAN'?'SAFE_REJECTED':'REVIEW',http:infeasiblePlan.status,errorCode:infeasiblePlan.body?.code||null});
}finally{
 if(group&&token)await call(`/groups/${group.id}/membership`,'POST',{action:'dissolve'}).catch(()=>{});
 server.kill();
 const report={at:new Date().toISOString(),status:!plannerOnly&&!infeasibleOnly&&results.filter(x=>x.status==='REAL_AI_PASS').length===8&&results.filter(x=>['SAFE_EMPTY','SAFE_REJECTED'].includes(x.status)).length===2?'REAL_API_VERIFIED':'BLOCKED',results};
 await writeFile('artifacts/ai/real-acceptance-'+Date.now()+'.json',JSON.stringify(report,null,2));
 await writeFile('artifacts/ai/real-acceptance.json',JSON.stringify(report,null,2));
 if(report.status!=='REAL_API_VERIFIED')process.exitCode=1;
}
