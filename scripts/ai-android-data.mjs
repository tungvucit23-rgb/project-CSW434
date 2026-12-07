import {writeFile,mkdir}from'node:fs/promises';
const base='http://127.0.0.1:4020/api';
async function call(path,token,body,method=body?'POST':'GET'){
 const r=await fetch(base+path,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
 if(!r.ok)throw Error(path+' HTTP '+r.status);return r.json();
}
const people=[];for(const persona of ['leader','member','third'])people.push(await call('/auth/demo',null,{persona}));
const [leader,member,third]=people;
let group=(await call('/groups',leader.token)).find(g=>g.name==='AI Gemini Demo');
if(!group)group=await call('/groups',leader.token,{name:'AI Gemini Demo',cityId:'dalat',tripDate:'2026-12-08',startHour:8,endHour:20,budgetPerPersonVnd:500000,mode:'DEMO'});
for(const actor of [member,third])await call('/groups/join',actor.token,{code:group.inviteCode});
for(const placeId of ['dalat-01','dalat-03'])await call('/groups/'+group.id+'/wishlist',leader.token,{placeId});
for(const [actor,categories]of [[leader,['Thiên nhiên']],[member,['Văn hóa']]])await call('/groups/'+group.id+'/preferences',actor.token,{categories,environmentPreference:'ANY',travelStyles:[]},'PATCH');
await mkdir('artifacts/ai',{recursive:true});await writeFile('artifacts/ai/android-group.json',JSON.stringify({groupId:group.id,name:group.name}));
console.log('Prepared separate AI Gemini Demo group; existing demo groups preserved');
