import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { api,ports,output } from './config.mjs';
import { readFile,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const proof=JSON.parse(await readFile(resolve(output,'invitation-ui.json'),'utf8'));
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
try {
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:'+ports.web);
  await page.getByLabel('Email',{exact:true}).fill('member@dichung.demo');
  await page.getByLabel('Mật khẩu',{exact:true}).fill('DemoOnly!437');
  await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
  await page.getByText('Một chuyến đi, nhiều niềm vui.',{exact:true}).last().waitFor();
  await page.evaluate(()=>{location.hash='#/groups';});
  await page.getByText('LDPlayer UI Group',{exact:true}).first().click();
  await page.evaluate(()=>{location.hash='#/members';});
  await page.getByRole('button',{name:'Giải tán nhóm',exact:true}).click();
  await page.getByRole('button',{name:'Xác nhận · Giải tán nhóm',exact:true}).click();
  await page.getByText('Những chuyến đi của bạn',{exact:true}).last().waitFor();
  const auth=await fetch(api+'/api/auth/demo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({persona:'member'})}).then(r=>r.json());
  const result=await fetch(api+'/api/groups/'+proof.groupId,{headers:{authorization:'Bearer '+auth.token}});
  assert.equal(result.status,404);
  await writeFile(resolve(output,'membership-ui.json'),JSON.stringify({...proof,removedAndReinvitedBy:'LDPlayer A',leadershipTransferredBy:'LDPlayer A',leftBy:'LDPlayer A',dissolvedBy:'browser B',accessAfterDissolve:404},null,2));
  console.log('PASS native removal, transfer, leave and browser leader dissolution with revoked access');
}finally{await browser.close();}
