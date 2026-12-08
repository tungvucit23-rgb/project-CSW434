/** Prepare a fresh rich rehearsal without deleting the diagnostic run or copying any votes/plans. */
import {readFile,writeFile} from 'node:fs/promises';
process.env.DEMO_DATASET='DEMO_RICH';
const {demoEnv,runtime}=await import('../demo/config.mjs');Object.assign(process.env,demoEnv,{METADATA_SERVER_DETECTION:'none'});
const state=JSON.parse(await readFile(runtime+'/state.json','utf8'));
if(!(await fetch('http://127.0.0.1:4021/status',{headers:{'x-demo-control':state.key}})).ok)throw Error('Rich runtime identity mismatch');
const {firestore}=await import('../../apps/server/src/firebase/admin.js');
const {firestoreGroups:groups}=await import('../../apps/server/src/repositories/groups/firestore.js');
const {firestoreCollaboration:collab}=await import('../../apps/server/src/repositories/collaboration/firestore.js');
const {saveFirestoreRating}=await import('../../apps/server/src/repositories/collaboration/place-feedback.js');
const fs=firestore(),m=JSON.parse(await readFile('artifacts/demo-rich/manifest.json','utf8'));
const runKey=process.argv.find(arg=>arg.startsWith('--run-key='))?.slice(10);
if(runKey&&!/^[a-zA-Z0-9_-]{1,100}$/.test(runKey))throw Error('Invalid explicit run key');
const runMarker=runKey?fs.doc('demoSetup/rich-run-'+runKey):null;
if(runMarker&&(await runMarker.get()).exists)throw Error('This run key was already dispatched; reconcile its marker before another request');
const finalAfterReconciliation=process.argv.includes('--final-after-reconciliation')||!!runKey;
if(!runKey&&(m.finalScenarioPrepared||(m.scenarioPrepared&&!finalAfterReconciliation)))throw Error('Fresh scenario already prepared; retained to avoid duplicate fixtures');
const checkpoint=JSON.parse(await readFile('artifacts/demo-rich/presentation/checkpoint.json','utf8'));
if(checkpoint.status!=='COMPLETE')throw Error('Finish or reconcile the diagnostic rehearsal before preparing a fresh scenario');
if(runMarker)await runMarker.create({status:'CREATING',previousMainGroupId:m.mainGroupId});
const users=JSON.parse(await readFile('artifacts/demo-rich/accounts.json','utf8')).slice(0,3);
const original=await groups.getForMember(m.mainGroupId,users[0].uid);
const tripDate=runKey?new Date(Date.now()+86400000).toLocaleDateString('en-CA',{timeZone:'Asia/Ho_Chi_Minh'}):original.tripDate;
const group=(await groups.create(users[0].uid,{name:'[DEMO_RICH] Đà Lạt · rehearsal '+Date.now(),cityId:'dalat',tripDate,startHour:8,endHour:20,budgetPerPersonVnd:500000,mode:'DEMO'})).group;
await writeFile('artifacts/demo-rich/new-scenario-progress.json',JSON.stringify({previous:m.mainGroupId,groupId:group.id}));
for(const u of users.slice(1))await groups.joinByCode(u.uid,group.inviteCode);
for(const [i,u] of users.entries())await groups.setPreferences(group.id,u.uid,await groups.getPreferences(m.mainGroupId,u.uid));
for(const pid of m.preparedWishlist){const i=m.wishlistIds.indexOf(pid),actor=i<4?0:i<9?1:2;await collab.addToWishlist(group.id,users[actor].uid,pid);}
if(!finalAfterReconciliation)for(const [i,pid]of m.wishlistIds.entries())for(let j=0;j<3;j++)await saveFirestoreRating(group.id,pid,users[j].uid,3+(i+j)%3);
const comments=(await fs.collection('comments').where('groupId','==',m.mainGroupId).where('deletedAt','==',null).get()).docs.filter(d=>d.get('content').startsWith('[DEMO'));
const preparedComments=finalAfterReconciliation?15:18;
for(let i=0;i<preparedComments;i++){const d=comments[i];await collab.createComment(group.id,d.get('userId'),{placeId:d.get('placeId')},d.get('content'));}
const adjusted:string[]=[];
if(finalAfterReconciliation){
 // Trim only synthetic community fixture excess through the existing reversible soft-delete logic.
 // Keep the thirty-comment first-place pagination fixture and all diagnostic main groups intact.
 const excess=(await fs.collection('comments').where('groupId','==',m.communityGroupId).where('deletedAt','==',null).get()).docs.filter(d=>d.get('placeId')!=='dalat-01'&&d.get('content').startsWith('[DEMO'));
 for(const d of excess.slice(-20)){await collab.deleteComment(d.id,d.get('userId'));adjusted.push(d.id);}
 await writeFile('artifacts/demo-rich/fixture-adjustments.json',JSON.stringify({syntheticOnly:true,softDeletedCommentIds:adjusted,reason:'Bound the active demonstration corpus while retaining diagnostic runs and all tombstoned records',paginationFixtureRetained:true},null,2));
}
await writeFile('artifacts/demo-rich/manifest-before-new-scenario.json',JSON.stringify(m,null,2));
const result={...m,mainGroupId:group.id,previousMainGroupId:m.mainGroupId,groupComments:preparedComments,reviews:m.reviews+(finalAfterReconciliation?0:42),comments:m.comments+preparedComments-adjusted.length,scenarioPrepared:true,finalScenarioPrepared:finalAfterReconciliation,realAiStatus:'REAL_AI_BLOCKED',acceptance:'NOT_RUN'};
result.comments=0;
for(const g of (await fs.collection('groups').get()).docs.filter(d=>String(d.get('name')).startsWith('[DEMO_RICH]')))result.comments+=(await fs.collection('comments').where('groupId','==',g.id).where('deletedAt','==',null).get()).size;
if(runMarker)await runMarker.set({status:'COMPLETE',mainGroupId:group.id,previousMainGroupId:m.mainGroupId});
await fs.doc('demoSetup/DEMO_RICH').set(result);await writeFile('artifacts/demo-rich/manifest.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));process.exit(0);
