import { mkdir,writeFile,copyFile,readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { root,output } from './config.mjs';
await mkdir(output,{recursive:true});
const apk=resolve(root,'apps/mobile/android/app/build/outputs/apk/release/app-release.apk');
await copyFile(apk,resolve(output,'DiChung-1.0.0-LDPlayer-Demo.apk'));
const bytes=await readFile(apk);
await writeFile(resolve(output,'APK_METADATA.json'),JSON.stringify({sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,version:'1.0.0',variant:'release',profile:'local-demo',abi:['arm64-v8a','x86_64'],api:'http://127.0.0.1:4020',auth:'http://127.0.0.1:19420',project:'demo-di-chung-ldplayer'},null,2));
for(const action of ['START','STOP','CHECK','RESET']) {
  const cmd=action.toLowerCase();
  const wrapper='@echo off\r\nchcp 65001 >nul\r\ncd /d "%~dp0"\r\nnode scripts\\demo\\launch.mjs '+cmd+'\r\nif errorlevel 1 (pause & exit /b 1)\r\n';
  await writeFile(resolve(root,action+'_DEMO.bat'),wrapper);
  await writeFile(resolve(output,action+'_DEMO.bat'),wrapper.replace('cd /d "%~dp0"','cd /d "%~dp0..\\.."'));
}
for(const name of ['DEMO_ACCOUNTS.md','DEMO_GUIDE.md','DEMO_TEST_REPORT.md']) {
  const content=await readFile(resolve(root,'docs/demo',name),'utf8');
  await writeFile(resolve(output,name),content.replaceAll('(../team/','(../../docs/team/').replaceAll('(../qa/','(../../docs/qa/'));
}
console.log('Demo kit prepared '+output);
