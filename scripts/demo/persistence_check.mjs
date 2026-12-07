import assert from 'node:assert/strict';
import { readFile,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { api,ports,runtime,project } from './config.mjs';
const r=await fetch('http://127.0.0.1:'+ports.auth+'/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator',{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'leader@dichung.demo',password:'DemoOnly!437',returnSecureToken:true})});
assert.equal(r.status,200);
const session=await r.json();
const headers={authorization:'Bearer '+session.idToken};
const groups=await fetch(api+'/api/groups',{headers}).then(r=>r.json());
const personal=await fetch(api+'/api/personal-itineraries',{headers}).then(r=>r.json());
const created=personal.find(p=>p.name==='LDPlayer Demo');
assert.ok(created,'Native-created itinerary must be readable through the API');
assert.equal(created.budgetVnd,350000);
assert.equal(created.items[0].durationMin,45);
const result={project,userId:session.localId,groups:groups.map(g=>g.id).sort(),itinerary:created};
const file=resolve(runtime,'persistence-before.json');
if(process.argv[2]==='after') {
  const previous=JSON.parse(await readFile(file,'utf8'));
  assert.deepEqual(result,previous);
  console.log('PASS STOP/START preserved Firebase Auth identity, group IDs and native-edited itinerary document');
}else {
  await writeFile(file,JSON.stringify(result,null,2));
  console.log('PASS native UI edit persisted in Firestore. Captured Auth and database baseline.');
  console.log(groups.map(g=>g.name).join('\n'));
}
