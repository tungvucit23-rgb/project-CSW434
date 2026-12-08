import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {demoEnv,root,project,ports,runtime} from '../demo/config.mjs';
Object.assign(process.env,demoEnv);
if(project!=='demo-di-chung-ldplayer'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:18420'||process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:19420')throw Error('Dedicated local emulator required');
// This process is emulator-only. Do not probe Google Compute metadata on a local laptop.
process.env.METADATA_SERVER_DETECTION='none';
const {firestore,firebaseApp}=await import('../../apps/server/src/firebase/admin.js');
const {getAuth}=await import('firebase-admin/auth');
const {Timestamp}=await import('firebase-admin/firestore');
const fs=firestore(),auth=getAuth(firebaseApp());
const presentationOutput=resolve(root,process.env.DEMO_DATASET==='DEMO_RICH'?'artifacts/demo-rich/presentation':'artifacts/demo-presentation');
const command=process.argv[2],id=process.argv[3];
const people=['owner','member-a','member-b'].map((role,i)=>({uid:'presentation-'+role,email:role+'@presentation.test',password:'DemoOnly!437',name:['Minh Anh','Hoàng Nam','Thảo Vy'][i],role:i===0?'OWNER':'MEMBER'}));
let result:unknown;
if(command==='seed'){
 for(const p of people){
  try{const existing=await auth.getUser(p.uid);if(existing.email!==p.email)throw Error('Presentation UID collision');}
  catch(error){if((error as {code?:string}).code!=='auth/user-not-found')throw error;await auth.createUser({uid:p.uid,email:p.email,password:p.password,displayName:p.name});}
  const ref=fs.doc('users/'+p.uid);
  if(!(await ref.get()).exists)await ref.set({name:p.name,email:p.email,avatarColor:['#5E3FA0','#347E64','#CB7B34','#4B6FA1','#B66287'][people.indexOf(p)],schemaVersion:1,createdAt:Timestamp.now(),updatedAt:Timestamp.now()});
 }
 await mkdir(presentationOutput,{recursive:true});
 await writeFile(resolve(presentationOutput,'accounts.json'),JSON.stringify(people,null,2));
 result={status:'PASS',accounts:people.map(({password,...p})=>p),project};
}else if(command==='reset-copy'){
 const source=fs.doc('groups/'+id),doc=await source.get();
 if(!doc.exists||!(String(doc.get('name')).startsWith('[LIVE]')||(process.env.DEMO_DATASET==='DEMO_RICH'&&String(doc.get('name')).startsWith('[DEMO_RICH]'))))throw Error('Owned presentation fixture group required');
 const members=await source.collection('members').get();
 if(members.size!==3||members.docs.some(d=>!people.some(p=>p.uid===d.id)))throw Error('Expected exactly three presentation members');
 const copy=fs.collection('groups').doc();
 const batch=fs.batch();batch.create(copy,{...doc.data(),id:copy.id,name:'[RESET-TEST] Safe copy '+Date.now(),currentPlanId:null,resetTestSourceId:id});
 for(const collection of ['members','wishlist']){
  const items=await source.collection(collection).get();
  for(const item of items.docs)batch.create(copy.collection(collection).doc(item.id),item.data());
 }
 await batch.commit();result={sourceId:id,copyId:copy.id,fixtureOnly:true};
}else if(command==='group'){
 const doc=await fs.doc('groups/'+id).get();
 const members=await fs.collection('groups/'+id+'/members').get();
 const wishlist=await fs.collection('groups/'+id+'/wishlist').get();
 result={exists:doc.exists,group:doc.data(),members:members.docs.map(d=>({id:d.id,...d.data()})),wishlist:wishlist.docs.map(d=>({id:d.id,...d.data()}))};
}else if(command==='plan'){
 const doc=await fs.doc('plans/'+id).get();const votes=await fs.collection('plans/'+id+'/votes').get();
 result={exists:doc.exists,plan:doc.data(),votes:votes.docs.map(d=>({id:d.id,...d.data()}))};
}else if(command==='personal'){
 const [uid,pid]=id.split('/');if(!people.some(p=>p.uid===uid))throw Error('Presentation identity required');
 const doc=await fs.doc('users/'+uid+'/personalItineraries/'+pid).get();result={exists:doc.exists,document:doc.data()};
}else if(command==='visitor-info'){
 const doc=await fs.doc('places/'+id).get();result={exists:doc.exists,visitorInfoOverride:doc.get('visitorInfoOverride')??null};
}else if(command==='catalogue'){
 const docs=await fs.collection('places').where('cityId','==','dalat').get();
 const visible=docs.docs.filter(d=>d.get('catalogVisible')===true);
 result={count:visible.length,totalCount:docs.size,ids:visible.map(d=>d.id)};
}else if(command==='ai'){
 const docs=await fs.collection('aiExecutions').where('groupId','==',id).get();
 result=docs.docs.map(doc=>{const d=doc.data();return {id:doc.id,task:d.task,provider:d.provider,model:d.model,ai:d.ai??null,status:d.status,engine:d.engine,attemptNo:d.attemptNo,validationErrors:d.validationErrors,recommendations:d.task==='DISCOVERY'?d.output?.recommendations:undefined};});
}else if(command==='snapshot'){
 const path=resolve(runtime,'exports','presentation-'+Date.now());
 await mkdir(path,{recursive:true});
 const r=await fetch('http://127.0.0.1:'+ports.hub+'/_admin/export',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({path,initiatedBy:'dichung-presentation',targets:['auth','firestore']}),signal:AbortSignal.timeout(120000)});
 if(!r.ok)throw Error('Snapshot export failed');
 const manifest=JSON.parse(await readFile(resolve(path,'firebase-export-metadata.json'),'utf8'));
 if(!manifest.auth||!manifest.firestore)throw Error('Incomplete snapshot');
 await writeFile(resolve(runtime,'latest.json'),JSON.stringify({path}));
 result={status:'PASS',snapshot:path};
}else throw Error('Unknown presentation data command');
console.log(JSON.stringify(result));
process.exit(0);
