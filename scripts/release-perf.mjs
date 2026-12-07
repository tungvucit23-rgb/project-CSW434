import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { existsSync } from 'node:fs';
import { chromium } from '@playwright/test';
const api='http://127.0.0.1:4000/api';
const health=await fetch(api+'/health').then(r=>r.json());
assert.equal(health.database,'pglite');assert.equal(health.demoEnabled,true);
const auth=await fetch(api+'/auth/demo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({persona:'leader'})}).then(r=>r.json());
const headers={authorization:'Bearer '+auth.token};
const groups=await fetch(api+'/groups',{headers}).then(r=>r.json());const group=groups[0];
const result={};
for(const [name,path] of Object.entries({health:'/health',cities:'/cities',places:'/places?cityId=dalat',group:'/groups/'+group.id})){
  const samples=[];
  for(let i=0;i<11;i++){
    const start=performance.now();const r=await fetch(api+path,{headers});assert.equal(r.status,200);await r.arrayBuffer();
    if(i) samples.push(performance.now()-start);
  }
  samples.sort((a,b)=>a-b);
  result[name]={requests:samples.length,p50Ms:+samples[4].toFixed(1),maxMs:+samples.at(-1).toFixed(1)};
}
const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser=await chromium.launch({headless:true,...(existsSync(edge)?{executablePath:edge}:{})});
try{
 const page=await browser.newPage();
 await page.addInitScript(token=>{if(window===top)localStorage.setItem('di-chung-token',token)},auth.token);
 const paths=[];page.on('request',r=>paths.push(new URL(r.url()).pathname));
 await page.goto('http://127.0.0.1:8081');await page.getByRole('button',{name:'Mở chuyến đi của nhóm',exact:true}).waitFor();
 await page.waitForTimeout(700); paths.length=0;
 const updated=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/groups');
 const route='/groups/'+group.id+'/wishlist';
 const wishes=await fetch(api+route,{headers}).then(r=>r.json());assert.ok(wishes.length);
 const res=await fetch(api+route+'/'+wishes[0].id,{method:'PATCH',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({note:'QA refresh '+Date.now()})});assert.ok(res.ok);
 await updated;await page.waitForTimeout(450);
 result.wishlistEvent={citiesRequests:paths.filter(p=>p==='/api/cities').length,groupDetailRequests:paths.filter(p=>p==='/api/groups/'+group.id).length};
 console.log(JSON.stringify(result));
}finally{await browser.close();}
