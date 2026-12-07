import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { api,ports,output } from './config.mjs';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
async function call(path,token,body) {
  const r=await fetch(api+'/api'+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
  assert.ok(r.ok);return r.json();
}
try {
  const a=await call('/auth/demo',null,{persona:'leader'});
  const b=await call('/auth/demo',null,{persona:'member'});
  const detail=await call('/groups/demo-group',a.token);
  const proposal=detail.plans.filter(p=>p.status==='VOTING').sort((a,b)=>b.version-a.version)[0];
  assert.ok(proposal);
  const before=await call('/plans/'+proposal.id,a.token);
  assert.equal(before.myVote,'YES','First vote must have been cast through LDPlayer');
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:'+ports.web);
  await page.getByLabel('Email',{exact:true}).fill('member@dichung.demo');
  await page.getByLabel('Mật khẩu',{exact:true}).fill('DemoOnly!437');
  await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
  await page.getByText('Một chuyến đi, nhiều niềm vui.',{exact:true}).last().waitFor();
  await page.evaluate(id=>{location.hash='#/vote/'+id;},proposal.id);
  await page.getByRole('button',{name:'Đồng ý',exact:true}).click();
  await page.getByText('Biểu quyết đã đóng:',{exact:false}).waitFor({timeout:15000});
  for(const who of [a,b]) {
    assert.equal((await call('/groups/demo-group',who.token)).group.currentPlanId,proposal.id);
    assert.ok((await call('/notifications',who.token)).some(n=>n.planId===proposal.id));
  }
  await page.screenshot({path:resolve(output,'browser-approval.png'),fullPage:true});
  await writeFile(resolve(output,'cross-client.json'),JSON.stringify({proposalId:proposal.id,firstVote:'LDPlayer A',secondVote:'browser B',approved:true,notifications:true},null,2));
  console.log('PASS LDPlayer first vote + browser second vote approve the same persisted plan and notifications');
}finally{await browser.close();}
