/** Read acceptance from persisted data and native evidence; never manufacture success. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
process.env.DEMO_DATASET='DEMO_RICH';
const {demoEnv,runtime}=await import('../demo/config.mjs');Object.assign(process.env,demoEnv,{METADATA_SERVER_DETECTION:'none'});
const state=JSON.parse(await readFile(runtime+'/state.json','utf8'));
assert.ok((await fetch('http://127.0.0.1:4021/status',{headers:{'x-demo-control':state.key}})).ok);
const {firestore,firebaseApp}=await import('../../apps/server/src/firebase/admin.js');
const {getAuth}=await import('firebase-admin/auth');
const {firestoreCatalogue}=await import('../../apps/server/src/repositories/catalogue/firestore.js');
const {firestorePlans}=await import('../../apps/server/src/repositories/plans/firestore.js');
const {firestoreGroups}=await import('../../apps/server/src/repositories/groups/firestore.js');
const {categoryCode,styleMatches}=await import('../../apps/server/src/travel-facts.js');
const fs=firestore(),m=JSON.parse(await readFile('artifacts/demo-rich/manifest.json','utf8'));
const run=JSON.parse(await readFile('artifacts/demo-rich/presentation/rehearsal-latest.json','utf8'));
assert.equal(run.context.groupId,m.mainGroupId,'Latest evidence is not the active rich scenario');
const users=JSON.parse(await readFile('artifacts/demo-rich/accounts.json','utf8'));
assert.equal(new Set(users.map(u=>u.uid)).size,30);
for(const u of users)assert.equal((await getAuth(firebaseApp()).getUser(u.uid)).email,u.email);
let allAuth=0,pageToken: string|undefined;
do{const page=await getAuth(firebaseApp()).listUsers(1000,pageToken);allAuth+=page.users.length;pageToken=page.pageToken;}while(pageToken);
const richGroups=(await fs.collection('groups').get()).docs.filter(g=>String(g.get('name')).startsWith('[DEMO_RICH]'));
const distribution={1:0,2:0,3:0,4:0,5:0};let reviews=0,comments=0;const aggregates=[];
for(const g of richGroups){
 const members=await g.ref.collection('members').get(),memberIds=new Set(members.docs.map(d=>d.id));
 for(const total of (await g.ref.collection('placeRatings').get()).docs){
  const votes=await total.ref.collection('votes').get();let sum=0;
  for(const vote of votes.docs){const stars=vote.get('stars');assert.ok(stars>=1&&stars<=5&&Number.isInteger(stars));assert.ok(memberIds.has(vote.id));sum+=stars;distribution[stars as keyof typeof distribution]++;reviews++;}
  assert.equal(sum,total.get('sum'));assert.equal(votes.size,total.get('count'));
  aggregates.push({groupId:g.id,placeId:total.id,count:votes.size,average:Math.round(sum/votes.size*10)/10});
 }
 const entries=(await fs.collection('comments').where('groupId','==',g.id).where('deletedAt','==',null).get()).docs;
 for(const c of entries){assert.ok(memberIds.has(c.get('userId')));assert.ok(c.get('createdAt'));assert.ok(c.get('content').startsWith('[DEMO')||c.get('content').startsWith('[LIVE]'));}comments+=entries.length;
}
const group=await fs.doc('groups/'+m.mainGroupId).get(),members=await group.ref.collection('members').get(),wishlist=await group.ref.collection('wishlist').get();
assert.equal(members.size,3);assert.equal(wishlist.size,14);
assert.ok(reviews>=400&&reviews<=600);assert.ok(comments>=200&&comments<=300);
const executions=(await fs.collection('aiExecutions').where('groupId','==',m.mainGroupId).get()).docs;
const wishlistIds=wishlist.docs.map(d=>d.id).sort();
const balancedInputs=executions.filter(d=>d.get('task')==='INITIAL'&&JSON.stringify((d.get('inputFacts')?.allowedPlaces??[]).map((p:any)=>p.id).sort())===JSON.stringify(wishlistIds));
assert.ok(balancedInputs.length,'Persisted Planner audit must show all fourteen wishlist destinations');
const fullWishlistContext={status:'PASS',groupId:m.mainGroupId,wishlistIds,plannerExecutionIds:balancedInputs.map(d=>d.id),candidateCount:14};
const official=await fs.doc('plans/'+group.get('currentPlanId')).get();
assert.equal(official.get('status'),'APPROVED');
const votes=await official.ref.collection('votes').get();
assert.equal(votes.docs.filter(d=>d.get('choice')==='YES').length,2);assert.equal(votes.docs.filter(d=>d.get('choice')==='NO').length,1);
const real=run.realAiStatus==='REAL_AI_VERIFIED';
const clean=run.workflowComplete&&run.deviceCount===3&&run.retryCount===0&&run.runtimeErrorCount===0;
const timeOk=run.durationSeconds>=420&&run.durationSeconds<=480;
const actualPlaces=await firestoreCatalogue.listPlaces({});
const alternatives=[];
for(const option of run.context.richProposalComparison){
 const plan=await firestorePlans.get(option.planId,users[0].uid);assert.ok(plan);
 const compatibility=[];
 for(const user of users.slice(0,3)){
  const pref=await firestoreGroups.getPreferences(m.mainGroupId,user.uid);
  const matched=plan.items.filter(item=>pref.categories.some(c=>categoryCode(c)===categoryCode(item.place.category))||pref.travelStyles.some(s=>styleMatches(s,categoryCode(item.place.category),item.place.environment))||pref.environmentPreference===item.place.environment).map(item=>item.placeId);
  compatibility.push({uid:user.uid,name:user.name,matchedDestinationIds:matched,rule:'Matches saved category, travel style or indoor/outdoor preference; not a satisfaction probability'});
 }
 alternatives.push({...option,source:plan.ai?.provider??'RULE_BASED',totalEstimatedCostVnd:plan.totalCostVnd,totalDurationMin:plan.totalDurationMin,unknownCostCount:plan.unknownCostCount,timeline:plan.items.map(item=>({placeId:item.placeId,startsAt:item.startsAt,endsAt:item.endsAt,reason:item.reason})),route:plan.items.map(item=>({placeId:item.placeId,latitude:item.place.latitude,longitude:item.place.longitude})),routeKind:'Sourced coordinates joined by estimated straight segments; no verified road-route time',preferenceCompatibility:compatibility});
}
assert.equal(alternatives.length,3);
for(const option of alternatives)assert.ok(option.stopCount>=5&&option.stopCount<=7,'Each final proposal needs five to seven stops');
assert.equal(new Set(alternatives.map(option=>option.timeline.map(item=>item.placeId).sort().join(','))).size,3);
const logText=async(file:string)=>{const bytes=await readFile('artifacts/demo-rich/'+file);return bytes.toString(bytes[0]===255&&bytes[1]===254?'utf16le':'utf8');};
const logPass=async(file:string)=>{const s=await logText(file);assert.match(s,/fail 0/);return Number(/pass (\d+)/.exec(s)?.[1]);};
const controllerLog=await logText('controller-regression-final.log');assert.match(controllerLog,/\bOK\b/);
const testResults={server:{passed:await logPass('server-regression-final.log'),emulatorSkipped:Number(/skipped (\d+)/.exec(await logText('server-regression-final.log'))?.[1])},firestore:{passed:await logPass('firestore-regression-final.log')},provider:{passed:await logPass('provider-regression.log')},targeted:{passed:await logPass('targeted-regression-final.log'),overlapsOtherSuites:true},controller:{passed:Number(/Ran (\d+) tests/.exec(controllerLog)?.[1])}};
const result={
 at:new Date().toISOString(),dataset:'DEMO_RICH',acceptance:real&&clean&&timeOk?'PASS':'BLOCKED',
 destinations:{total:actualPlaces.length,dalat:actualPlaces.filter(p=>p.city_id==='dalat').length,vungtau:actualPlaces.filter(p=>p.city_id==='vungtau').length,unverifiedVungtauExcludedFromMain:17},
 accounts:{dataset:users.length,totalAuthWithPreservedBaseline:allAuth,mainGroup:members.size},
 reviews,comments,ratingDistribution:distribution,wishlist:wishlist.size,preparedWishlist:m.preparedWishlist.length,liveWishlistAdditions:m.liveAdditions.length,
 alternatives,fullWishlistContext,official:{id:official.id,stops:official.get('items').length,status:official.get('status'),votes:{yes:2,no:1}},
 ai:{status:run.realAiStatus,featureVerification:run.context.aiFeatureVerification,discovery:run.context.discoveryEvidence,planner:run.context.providers},scenes:run.scenes,
 durationSeconds:run.durationSeconds,wallSeconds:run.wallSeconds,retries:run.retryCount,runtimeErrors:run.runtimeErrorCount,regression:testResults,
 reset:JSON.parse(await readFile('artifacts/demo-rich/presentation/reset-safety-runtime.json','utf8')).status,
 persistence:JSON.parse(await readFile('artifacts/demo-rich/presentation/data-restore-runtime.json','utf8')).status,
 performance:'performance.json; retained fixture API comparison, not device FPS',
 apk:'artifacts/demo-rich/presentation/DiChung-Presentation.apk',apkSha256:run.context.apkSha256,startupScript:'START_DEMO_RICH.bat',baselineCommit:'f2f3a3c',sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),defaultPromoted:false,
 notes:['Prepared group/membership/preferences are explicitly labelled; scene 03 does not claim live creation.','Historical diagnostic rich groups are retained; corpus counts include them.','Twenty excess synthetic comments are soft-deleted and retained as tombstones; comment count is active visible content.','Synthetic scores are private group feedback, not public community ratings.','Missing fees, hours and travel facts are not presented as verified.']
};
await writeFile('artifacts/demo-rich/acceptance.json',JSON.stringify(result,null,2));
assert.equal(result.reset,'PASS');assert.equal(result.persistence,'PASS');
await writeFile('artifacts/demo-rich/rating-verification-final.json',JSON.stringify(aggregates,null,2));
await fs.doc('demoSetup/DEMO_RICH').update({realAiStatus:run.realAiStatus,reviews,comments,acceptance:result.acceptance});
console.log(JSON.stringify({acceptance:result.acceptance,accounts:result.accounts,reviews,comments,wishlist:wishlist.size,officialStops:result.official.stops,ai:run.realAiStatus,seconds:run.durationSeconds,clean,timeOk}));process.exit(0);
