import {readFile,writeFile}from'node:fs/promises';
const {groupId}=JSON.parse(await readFile('artifacts/ai/android-group.json','utf8'));
const base='http://127.0.0.1:4020/api';
const login=await fetch(base+'/auth/demo',{method:'POST',headers:{'content-type':'application/json'},body:'{"persona":"leader"}'}).then(r=>r.json());
const group=await fetch(base+'/groups/'+groupId,{headers:{authorization:'Bearer '+login.token}}).then(r=>r.json());
const evidence=group.plans.map(p=>({id:p.id,engine:p.engine,ai:p.ai,status:p.status,items:p.items.map(i=>i.placeId)}));
console.log(JSON.stringify(evidence,null,2));await writeFile('artifacts/ai/native-plans.json',JSON.stringify(evidence,null,2));
