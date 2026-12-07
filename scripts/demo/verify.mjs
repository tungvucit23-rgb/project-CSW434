import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import { api,ports,project,runtime } from './config.mjs';
import { writeFile,readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const results=[];
async function call(path,token,method='GET',body,status=[200,201,204]) {
  const r=await fetch(api+'/api'+path,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(120000)});
  assert.ok(status.includes(r.status),method+' '+path+' '+r.status);
  return r.status===204?null:r.json();
}
const check=async(name,work)=>{await work();results.push(name);console.log('PASS '+name);};
const sockets=[];
try {
  const health=await call('/health');
  assert.deepEqual(health.firestore.domains,['catalogue','core']);
  const people=[];
  for(const persona of ['leader','member','third'])people.push(await call('/auth/demo',null,'POST',{persona}));
  const [a,b,c]=people;
  let dalat;
  await check('80 Dalat and 40 Vung Tau records from Firestore',async()=>{
    dalat=await call('/places?cityId=dalat',a.token);
    assert.equal(dalat.length,80);assert.equal((await call('/places?cityId=vungtau',a.token)).length,40);
  });
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(Date.now()+86400000));
  await check('Vung Tau sourced markers and AI Discovery return real catalogue IDs',async()=>{
    const rows=await call('/places?cityId=vungtau',a.token);
    assert.equal(rows.filter(p=>p.geographyVerified).length,23);
    const result=await call('/ai/recommendations',a.token,'POST',{cityId:'vungtau',tripDate:date,budgetPerPersonVnd:600000,startHour:8,durationHours:12,mode:'demo'});
    assert.equal(result.engine,'RULE_BASED');
    assert.ok(result.recommendations.length>0);
    assert.ok(result.recommendations.every(r=>r.place.cityId==='vungtau' && r.place.geographyVerified && rows.some(p=>p.id===r.placeId)));
  });
  const marker='LD E2E '+Date.now();
  const group=await call('/groups',a.token,'POST',{name:marker,cityId:'dalat',tripDate:date,startHour:8,endHour:20,budgetPerPersonVnd:600000,mode:'DEMO'});
  const path='/groups/'+group.id;
  const command=(who,body)=>call(path+'/membership',who.token,'POST',body);
  await check('Independent accounts accept and decline actual invitations',async()=>{
    await command(a,{action:'invite',email:b.user.email});await command(a,{action:'invite',email:c.user.email});
    assert.ok((await call('/invitations',c.token)).some(i=>i.groupId===group.id));
    await command(c,{action:'decline'});await command(a,{action:'invite',email:c.user.email});
    await command(b,{action:'accept'});await command(c,{action:'accept'});
    assert.equal((await call(path,b.token)).members.length,3);
  });
  const p=dalat.filter(p=>p.geographyVerified).slice(0,4);
  await check('Wishlist realtime reaches an independent authorized client',async()=>{
    const socket=io(api,{auth:{token:b.token},transports:['websocket'],reconnection:false});sockets.push(socket);
    await new Promise((resolvePromise,reject)=>{socket.once('connect',resolvePromise);socket.once('connect_error',reject);});
    assert.equal((await socket.timeout(8000).emitWithAck('group:join',{groupId:group.id})).ok,true);
    const event=new Promise((resolvePromise,reject)=>{const timer=setTimeout(()=>reject(Error('No wishlist event')),15000);socket.once('wishlist:updated',()=>{clearTimeout(timer);resolvePromise();});});
    for(const place of p)await call(path+'/wishlist',a.token,'POST',{placeId:place.id});
    await event;assert.equal((await call(path,b.token)).wishlist.length,4);
  });
  await call(path+'/comments',b.token,'POST',{placeId:p[0].id,content:'E2E realtime comment'});
  let plan;
  await check('Two RULE_BASED proposals, majority approval and notifications',async()=>{
    await call(path+'/plans/generate',a.token,'POST',{mode:'demo'});
    plan=await call(path+'/plans/generate',a.token,'POST',{mode:'demo'});
    assert.equal(plan.engine,'RULE_BASED');
    await call('/plans/'+plan.id+'/votes',a.token,'POST',{choice:'YES'});
    await call('/plans/'+plan.id+'/votes',b.token,'POST',{choice:'YES'});
    for(const who of people) {
      assert.equal((await call(path,who.token)).group.currentPlanId,plan.id);
      assert.ok((await call('/notifications',who.token)).some(n=>n.planId===plan.id));
    }
  });
  await check('Rain DEMO uses labelled simulated weather without overriding approved plan',async()=>{
    const result=await call(path+'/weather?mode=demo',a.token);
    assert.equal(result.demo,true);
    await call(path+'/weather/check',a.token,'POST',{mode:'demo'});
    assert.equal((await call(path,a.token)).group.currentPlanId,plan.id);
  });
  await check('Personal create edit reopen ownership and delete persist in Firestore',async()=>{
    const input={name:marker,cityId:'dalat',tripDate:date,startMinute:480,budgetVnd:500000,items:p.slice(0,2).map(p=>({placeId:p.id,durationMin:45}))};
    const item=await call('/personal-itineraries',a.token,'POST',input),url='/personal-itineraries/'+item.id;
    await call(url,b.token,'GET',undefined,[404]);
    const edited=await call(url,a.token,'PUT',{...input,expectedRevision:1,startMinute:540,items:[input.items[1],input.items[0]]});
    assert.equal((await call(url,a.token)).timeline[0].placeId,p[1].id);
    assert.equal(edited.revision,2);
    await call(url,a.token,'DELETE',{expectedRevision:2});
    await call(url,a.token,'GET',undefined,[404]);
  });
  await check('Membership changes preserve approved history and revoke access',async()=>{
    await command(a,{action:'transfer',userId:b.user.id});
    await command(a,{action:'leave'});
    await call(path,a.token,'GET',undefined,[404]);
    assert.equal((await call('/plans/'+plan.id,b.token)).yesVotes,2);
    await command(b,{action:'remove',userId:c.user.id});
    await call(path,c.token,'GET',undefined,[404]);
    await command(b,{action:'dissolve'});
    await call(path,b.token,'GET',undefined,[404]);
  });
  await writeFile(resolve(runtime,'verification.json'),JSON.stringify({project,at:new Date().toISOString(),results},null,2));
  console.log(results.length+' local demo journeys passed');
}finally{for(const socket of sockets)socket.disconnect();}
