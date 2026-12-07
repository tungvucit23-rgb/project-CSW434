import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {once} from 'node:events';
import {expensiveLimit} from '../src/http/limits.js';

test('same-IP authenticated members retain separate bounded weather/planning quotas',async()=>{
 const app=express();
 // Authentication is tested elsewhere. This fixture supplies two verified actors behind one loopback IP.
 app.use((req,_res,next)=>{req.userId=req.header('x-fixture-actor')||'';next();});
 app.get('/work',expensiveLimit,(_req,res)=>res.json({ok:true}));
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');
 const address=server.address();assert.ok(address&&typeof address!=='string');
 const url=`http://127.0.0.1:${address.port}/work`;
 try{
  for(let i=0;i<12;i++)assert.equal((await fetch(url,{headers:{'x-fixture-actor':'quota-owner'}})).status,200);
  assert.equal((await fetch(url,{headers:{'x-fixture-actor':'quota-owner'}})).status,429);
  assert.equal((await fetch(url,{headers:{'x-fixture-actor':'quota-member'}})).status,200);
 }finally{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
});
