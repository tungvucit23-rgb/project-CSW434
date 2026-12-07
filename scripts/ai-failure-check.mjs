import {spawn}from'node:child_process';
import {writeFile,open}from'node:fs/promises';
import {root,demoEnv,ready}from'./demo/config.mjs';
const log=await open('artifacts/ai/failure-server.log','a');
const p=spawn(process.execPath,['--import','tsx','src/index.ts'],{cwd:root+'/apps/server',env:{...demoEnv,PORT:'4023',AI_PROVIDER:'GEMINI',GEMINI_API_KEY:'invalid-acceptance-fixture'},windowsHide:true,stdio:['ignore',log.fd,log.fd]});await log.close();
try{
 const base='http://127.0.0.1:4023/api';await ready(base+'/health',60000);
 const session=await fetch(base+'/auth/demo',{method:'POST',headers:{'content-type':'application/json'},body:'{"persona":"leader"}'}).then(r=>r.json());
 const r=await fetch(base+'/ai/recommendations',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+session.token},body:JSON.stringify({cityId:'dalat',tripDate:'2026-12-08',startHour:8,durationHours:12,budgetPerPersonVnd:500000,mode:'demo'})});
 const body=await r.json();const result={http:r.status,status:r.ok&&body.engine==='RULE_BASED'&&body.ai?.providerStatus?.startsWith('LLM_HTTP_')?'SAFE_FALLBACK':'FAIL',ai:body.ai,count:body.recommendations?.length};
 await writeFile('artifacts/ai/provider-failure.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 if(result.status!=='SAFE_FALLBACK')process.exitCode=1;
}finally{p.kill();}
