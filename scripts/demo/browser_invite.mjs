import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { api,ports,output } from './config.mjs';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
try {
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:'+ports.web);
  await page.getByLabel('Email',{exact:true}).fill('member@dichung.demo');
  await page.getByLabel('Mật khẩu',{exact:true}).fill('DemoOnly!437');
  await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
  await page.getByText('Một chuyến đi, nhiều niềm vui.',{exact:true}).last().waitFor();
  await page.evaluate(()=>{location.hash='#/groups';});
  const invitation=page.getByText('Lời mời · LDPlayer UI Group',{exact:true});
  await invitation.waitFor();
  await page.getByRole('button',{name:'Chấp nhận',exact:true}).first().click();
  await invitation.waitFor({state:'hidden'});
  const auth=await fetch(api+'/api/auth/demo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({persona:'member'})}).then(r=>r.json());
  const groups=await fetch(api+'/api/groups',{headers:{authorization:'Bearer '+auth.token}}).then(r=>r.json());
  const group=groups.find(g=>g.name==='LDPlayer UI Group');
  assert.equal(group.memberCount,2);
  await writeFile(resolve(output,'invitation-ui.json'),JSON.stringify({groupId:group.id,createdBy:'LDPlayer A',acceptedBy:'browser B',memberCount:2},null,2));
  console.log('PASS native create/invite -> browser accept -> Firestore two members');
}finally{await browser.close();}
