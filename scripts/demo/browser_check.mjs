import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { api,ports,root,output } from './config.mjs';
const edge='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser=await chromium.launch({headless:true,...existsSync(edge)?{executablePath:edge}:{}});
const report=[],errors=[];
const origin='http://127.0.0.1:'+ports.web;
async function request(path,token,method='GET',body) {
  const r=await fetch(api+'/api'+path,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  assert.ok(r.ok,path+' '+r.status);return r.json();
}
try {
  const ctx=await browser.newContext({viewport:{width:1440,height:1000}});
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin);
  for(const [route,expected] of [['login','Đăng nhập'],['register','Tạo tài khoản'],['forgotPassword','Gửi hướng dẫn đặt lại']]) {
    await page.evaluate(route=>{location.hash='#/'+route;},route);
    await page.getByRole('button',{name:expected,exact:true}).waitFor();
    report.push({route,platform:'browser',status:'PASS render'});
  }
  await page.evaluate(()=>{location.hash='#/login';});
  await page.getByLabel('Email',{exact:true}).fill('member@dichung.demo');
  await page.getByLabel('Mật khẩu',{exact:true}).fill('DemoOnly!437');
  await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
  await page.getByText('Một chuyến đi, nhiều niềm vui.',{exact:true}).last().waitFor();
  const auth=await request('/auth/demo',null,'POST',{persona:'member'});
  const group=await request('/groups/demo-group',auth.token);
  const plans=group.plans;
  const voting=plans.find(p=>p.status==='VOTING')||plans[0];
  const notification=(await request('/notifications',auth.token))[0];
  await page.evaluate(()=>{location.hash='#/groups';});
  await page.getByText(group.group.name,{exact:true}).first().click();
  const app=await readFile(resolve(root,'apps/mobile/App.tsx'),'utf8');
  const block=app.slice(app.indexOf('const titles:'),app.indexOf('const routeNames'));
  const routes=[...block.matchAll(/^  (\w+): "([^"]+)"/gm)].map(m=>({name:m[1],title:m[2]}));
  const ids={map:'city:dalat',recommendations:'city:dalat',itineraryMap:group.currentPlan.id,placeDetail:group.wishlist[0].id,planItem:group.currentPlan.items[0].id,proposal:voting.id,vote:voting.id,notificationDetail:notification?.id};
  for(const route of routes.filter(r=>!['login','register','forgotPassword'].includes(r.name))) {
    const id=ids[route.name];
    await page.evaluate(({name,id})=>{location.hash='#/'+name+(id?'/'+encodeURIComponent(id):'');},{name:route.name,id});
    if(['map','recommendations','itineraryMap'].includes(route.name))
      await page.frameLocator('iframe[title="Bản đồ du lịch tương tác"]').locator('.leaflet-container').waitFor({timeout:30000});
    else await page.getByText(route.title,{exact:true}).last().waitFor({timeout:30000});
    await page.waitForTimeout(300);
    assert.ok((await page.locator('body').innerText()).trim().length>30);
    report.push({route:route.name,platform:'browser',status:'PASS render'});
    console.log('PASS route '+route.name);
  }
  await page.reload();
  await page.getByText('Đi Chung cùng bạn',{exact:true}).last().waitFor();
  console.log('PASS Firebase SDK browser session reload');
  assert.equal(report.length,41);
  assert.deepEqual(errors,[]);
  await writeFile(resolve(output,'browser-routes.json'),JSON.stringify({routes:report,errors},null,2));
  console.log('41 browser routes verified with real local API');
}finally{await browser.close();}
