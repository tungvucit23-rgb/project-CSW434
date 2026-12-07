import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { root,demoEnv,api,output } from './config.mjs';
import { populate } from './populate.mjs';
async function state() {
  const auth=await fetch(api+'/api/auth/demo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({persona:'leader'})}).then(r=>r.json());
  const headers={authorization:'Bearer '+auth.token};
  const groups=await fetch(api+'/api/groups',{headers}).then(r=>r.json());
  const detail=await fetch(api+'/api/groups/demo-group',{headers}).then(r=>r.json());
  const personal=await fetch(api+'/api/personal-itineraries',{headers}).then(r=>r.json());
  return {groups:groups.map(g=>g.id).sort(),plans:detail.plans.map(p=>p.id).sort(),wish:detail.wishlist.map(p=>p.id).sort(),personal:personal.map(p=>p.id).sort()};
}
await populate();
const before=await state();
const seed=spawnSync(process.execPath,['--import','tsx','scripts/demo/seed.mts'],{cwd:root,env:demoEnv,windowsHide:true,encoding:'utf8'});
assert.equal(seed.status,0,seed.stderr);
await populate();
const after=await state();
assert.deepEqual(after,before);
await writeFile(resolve(output,'seed-idempotence.json'),JSON.stringify({passed:true,counts:Object.fromEntries(Object.entries(after).map(([k,v])=>[k,v.length]))},null,2));
console.log('PASS repeated canonical seed and demo population create no duplicate groups, plans, wishlist or personal itineraries');
