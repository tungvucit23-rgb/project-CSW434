import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chromium } from '@playwright/test';

// Only run against the isolated PGlite preview. All three accounts are generated for this run.
const base='http://127.0.0.1:4000/api';
async function api(path, token, method='GET', body) {
  const response=await fetch(base+path,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
  assert.ok(response.ok,`${method} ${path} returned ${response.status}`);
  return response.json();
}
const health=await api('/health');
assert.equal(health.database,'pglite'); assert.equal(health.demoEnabled,true);
const accounts=await Promise.all(['A','B','C'].map(name=>api('/auth/register',null,'POST',{email:`${randomUUID()}@example.test`,password:randomUUID(),name:'QA '+name})));
const [owner,member,third]=accounts;
const city=(await api('/cities',owner.token)).find(c=>c.id==='dalat');
const tripDate=new Date(Date.now()+86400000).toISOString().slice(0,10);
const group=await api('/groups',owner.token,'POST',{name:'QA '+randomUUID(),cityId:city.id,tripDate,startHour:8,endHour:20,budgetPerPersonVnd:600000,mode:'DEMO'});
const path='/groups/'+group.id;
for(const account of [member,third]) await api('/groups/join',account.token,'POST',{code:group.inviteCode});
const places=(await api('/places?cityId='+city.id,member.token)).filter(p=>p.geographyVerified).slice(0,5);
for(const p of places) await api(path+'/wishlist',member.token,'POST',{placeId:p.id});
await api(path+'/comments',third.token,'POST',{content:'QA itinerary',placeId:places[0].id});
const first=await api(path+'/plans/generate',owner.token,'POST',{mode:'demo'});
const second=await api(path+'/plans/generate',owner.token,'POST',{mode:'demo'});
assert.notEqual(first.id,second.id);
for(const account of [owner,member]) await api('/plans/'+second.id+'/votes',account.token,'POST',{choice:'YES'});
for(const account of accounts){
 const detail=await api(path,account.token);
 assert.equal(detail.group.currentPlanId,second.id); assert.equal(detail.members.length,3);
 assert.equal(detail.plans.find(p=>p.id===second.id).yesVotes,2);
 assert.ok((await api('/notifications',account.token)).some(n=>n.planId===second.id));
}
console.log('PASS B — three accounts read the same official plan and notifications after voting on two proposals');
const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser=await chromium.launch({headless:true,...(existsSync(edge)?{executablePath:edge}:{})});
try{
 const context=await browser.newContext();
 const page=await context.newPage();
 await page.goto('http://127.0.0.1:8081');
 await page.evaluate(token=>localStorage.setItem('di-chung-token',token),member.token);
 await page.reload(); await page.getByRole('button',{name:'Mở chuyến đi của nhóm',exact:true}).waitFor();
 await context.setOffline(true);
 const denied=await page.evaluate(async ({url,token,placeId})=>{
  try {await fetch(url,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({content:'QA offline',placeId})});return false;}catch{return true;}
 },{url:base+path+'/comments',token:member.token,placeId:places[0].id});
 assert.ok(denied);await context.setOffline(false);await page.reload();
 await page.getByRole('button',{name:'Mở chuyến đi của nhóm',exact:true}).waitFor();
 const thread=await api(path+'/comments?placeId='+places[0].id,third.token);
 assert.equal(thread.filter(c=>c.content==='QA itinerary').length,1);
 assert.equal(thread.some(c=>c.content==='QA offline'),false);
 console.log('PASS D — offline transport rejects writes, session restores, acknowledged comment remains unique');
}finally{await browser.close();}
