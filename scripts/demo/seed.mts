import { getAuth } from 'firebase-admin/auth';
import { firebaseApp,firestore } from '../../apps/server/src/firebase/admin.js';
import { db } from '../../apps/server/src/db.js';
import { seed } from '../../apps/server/src/seed.js';
import { migrateCore } from '../../apps/server/src/firebase/migrate-core.js';
import { seedCatalogue } from '../../apps/server/src/firebase/seed-catalogue.js';
import { config } from '../../apps/server/src/config.js';
import { todayVN } from '../../apps/server/src/utils.js';
const project=process.env.GOOGLE_CLOUD_PROJECT;
if(project!=='demo-di-chung-ldplayer' || config.firebase.authEmulatorHost!=='127.0.0.1:19420' || config.firebase.firestoreEmulatorHost!=='127.0.0.1:18420')
  throw Error('Seed only accepts the dedicated loopback LDPlayer emulator project.');
const fs=firestore();
const marker=fs.doc('demoSetup/ldplayer');
await db.migrate(); await seed();
await seedCatalogue(fs,(await db.query('SELECT * FROM cities')).rows,(await db.query('SELECT * FROM places')).rows);
if(!(await marker.get()).exists) {
  if(!(await fs.doc('groups/demo-group').get()).exists) {
    const result=await migrateCore(db,fs,{dryRun:false});
    if(result.problems.length || result.verification?.missing.length || result.verification?.mismatches.length)throw Error('Demo seed validation failed');
  }
  const auth=getAuth(firebaseApp());
  for(const persona of ['leader','member','third']) {
    const uid='demo-'+persona;
    try {await auth.getUser(uid);} catch(error) {
      if((error as {code:string}).code!=='auth/user-not-found')throw error;
      await auth.createUser({uid,email:persona+'@dichung.demo',password:'DemoOnly!437',displayName:persona});
    }
  }
  await fs.doc('groups/demo-group').update({tripDate:todayVN()});
  await marker.set({version:1,createdAt:new Date()});
}
await db.close();
console.log('PASS canonical catalogue, Firestore profiles and Auth demo accounts');
