import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
process.env.PGLITE_DATA_DIR=':memory:';
process.env.AUTH_PROVIDER='legacy';
process.env.FIRESTORE_DOMAINS='';
process.env.OPENAI_API_KEY='';
process.env.GEMINI_API_KEY='';
process.env.AI_PROVIDER='RULE_BASED';
const { db } = await import('../src/db.js');
const { seed } = await import('../src/seed.js');
const { app } = await import('../src/app.js');
const { signToken } = await import('../src/auth.js');
test('personal itinerary HTTP create, reorder, save, reopen, ownership, version conflicts and delete', async () => {
  await db.migrate(); await seed();
  const server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin = 'http://127.0.0.1:'+(server.address() as AddressInfo).port+'/api/personal-itineraries';
  const http = global.fetch;
  global.fetch = (url,init) => String(url).startsWith(origin) ? http(url,init) : Promise.reject(Error('offline forecast'));
  const call = (suffix:string,method:string,body?:object,user='demo-leader') => fetch(origin+suffix,{
    method, headers:{authorization:'Bearer '+signToken(user),'content-type':'application/json'}, body: body && JSON.stringify(body)
  });
  try {
    const { catalogue } = await import('../src/repositories/index.js');
    const { placeView } = await import('../src/places.js');
    const places = (await catalogue().listPlaces({cityId:'dalat'})).filter(p=>placeView(p).geographyVerified).slice(0,2);
    assert.equal(places.length,2);
    const input = {name:'Lịch riêng',cityId:'dalat',tripDate:'2030-04-20',startMinute:540,budgetVnd:300000,items:places.map(p=>({placeId:p.id,durationMin:30}))};
    const create = await call('','POST',input);
    assert.equal(create.status,201, await create.clone().text());
    const original:any = await create.json();
    const path = '/'+original.id;
    const edited = {...input,startMinute:600,budgetVnd:85000,items:[{...input.items[1],durationMin:45},input.items[0]],expectedRevision:1};
    assert.equal((await call(path,'PUT',edited,'demo-member')).status,404);
    assert.equal((await call(path,'GET',undefined,'demo-member')).status,404);
    assert.equal((await call(path,'DELETE',{expectedRevision:1},'demo-member')).status,404);
    assert.equal((await call(path,'PUT',edited)).status,200);
    assert.equal((await call(path,'PUT',edited)).status,409);
    const read:any = await (await call(path,'GET')).json();
    assert.equal(read.revision,2); assert.equal(read.timeline[0].startMinute,600); assert.equal(read.budgetVnd,85000);
    assert.equal(read.timeline[0].placeId,places[1].id); assert.equal(read.totalMinutes,75+read.totalTravelMin);
    assert.ok(read.timeline.every((s:any)=>s.weather==='UNKNOWN'));
    assert.equal((await db.query('SELECT document FROM personal_itineraries WHERE id=$1',[original.id])).rows[0].document.revision,2);
    assert.equal((await call(path,'DELETE',{expectedRevision:2})).status,204);
    assert.equal((await call(path,'GET')).status,404);
    const generated = await call('/generate','POST',{...input,items:[]});
    assert.equal(generated.status,201);
    assert.equal(((await generated.json()) as any).engine,'RULE_BASED');
  } finally { global.fetch=http; server.close(); await db.close(); }
});
