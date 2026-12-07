import {chromium}from'@playwright/test';
import {readFile,writeFile}from'node:fs/promises';
import assert from'node:assert/strict';
const plans=JSON.parse(await readFile('artifacts/ai/native-plans.json','utf8'));
const plan=plans.find(p=>p.ai?.provider==='GEMINI'&&p.ai.validation==='VALID');assert.ok(plan);
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
try{
 const page=await browser.newPage();await page.goto('http://127.0.0.1:8086/#/login');
 await page.getByLabel('Email',{exact:true}).fill('member@dichung.demo');await page.getByLabel('Mật khẩu',{exact:true}).fill('DemoOnly!437');await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await page.getByText('Một chuyến đi, nhiều niềm vui.',{exact:true}).last().waitFor();
 await page.evaluate(id=>{location.hash='#/vote/'+id;},plan.id);
 if(plan.status!=='APPROVED'){
  const response=page.waitForResponse(r=>r.url().includes('/plans/'+plan.id+'/votes')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Đồng ý',exact:true}).click();
  assert.ok((await response).ok());
 }
 await page.getByText('GEMINI · Đã kiểm định',{exact:true}).waitFor();
 await page.getByText('Đã thông qua',{exact:true}).waitFor();
 await page.screenshot({path:'artifacts/ai/browser-gemini-approved.png',fullPage:true});
 const session=await fetch('http://127.0.0.1:4020/api/auth/demo',{method:'POST',headers:{'content-type':'application/json'},body:'{"persona":"member"}'}).then(r=>r.json());
 const {groupId}=JSON.parse(await readFile('artifacts/ai/android-group.json','utf8'));
 const detail=await fetch('http://127.0.0.1:4020/api/groups/'+groupId,{headers:{authorization:'Bearer '+session.token}}).then(r=>r.json());
 assert.equal(detail.group.currentPlanId,plan.id);assert.equal(detail.currentPlan.ai.provider,'GEMINI');
 const result={status:'PASS',clients:['LDPlayer leader','Browser member'],planId:plan.id,provider:detail.currentPlan.ai.provider,planStatus:detail.currentPlan.status,yesVotes:detail.currentPlan.yesVotes};
 await writeFile('artifacts/ai/approval.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await browser.close();}
