/** DEMO_RICH fixtures use the existing private group feedback schema and mutation logic. */
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
process.env.DEMO_DATASET='DEMO_RICH';
const {demoEnv,root,runtime}=await import('../demo/config.mjs');
Object.assign(process.env,demoEnv,{METADATA_SERVER_DETECTION:'none'});
if(process.env.GOOGLE_CLOUD_PROJECT!=='demo-di-chung-ldplayer'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:18420'||!runtime.endsWith(resolve('artifacts/demo-rich/runtime').slice(root.length+1)))throw Error('Isolated rich emulator required');
const {firestore,firebaseApp}=await import('../../apps/server/src/firebase/admin.js');
const {getAuth}=await import('firebase-admin/auth');
const {Timestamp}=await import('firebase-admin/firestore');
const {firestoreGroups:groups}=await import('../../apps/server/src/repositories/groups/firestore.js');
const {firestoreCollaboration:collab}=await import('../../apps/server/src/repositories/collaboration/firestore.js');
const {saveFirestoreRating,firestoreFeedback}=await import('../../apps/server/src/repositories/collaboration/place-feedback.js');
const {firestoreCatalogue}=await import('../../apps/server/src/repositories/catalogue/firestore.js');
const {placeView}=await import('../../apps/server/src/places.js');
const fs=firestore(),auth=getAuth(firebaseApp()),out=resolve(root,'artifacts/demo-rich');
await mkdir(out,{recursive:true});
// Verify the managed service identity and dataset directory before any writes.
const managed=JSON.parse(await readFile(resolve(runtime,'state.json'),'utf8'));
if(managed.project!=='demo-di-chung-ldplayer')throw Error('Rich managed runtime missing');
const status=await fetch('http://127.0.0.1:4021/status',{headers:{'x-demo-control':managed.key}});
if(!status.ok)throw Error('Rich runtime not ready');
const marker=fs.doc('demoSetup/DEMO_RICH');
const existing=await marker.get();
if(existing.get('status')==='COMPLETE'){console.log(JSON.stringify(existing.data()));process.exit(0);}
if(existing.exists&&!process.argv.includes('--resume-setup'))throw Error('Incomplete seed retained; inspect before resuming to avoid duplicate comments');
if(!existing.exists)await marker.create({status:'SEEDING',dataset:'DEMO_RICH',createdAt:Timestamp.now()});
const roles=['owner','member-a','member-b'];
const names=['Minh Anh','Hoàng Nam','Thảo Vy'];
const people=Array.from({length:30},(_,i)=>({uid:i<3?'presentation-'+roles[i]:'demo-rich-person-'+String(i).padStart(2,'0'),email:i<3?roles[i]+'@presentation.test':`person${i}@demo-rich.test`,name:i<3?names[i]:`Bạn mẫu ${String(i-2).padStart(2,'0')} · DEMO`,password:'DemoOnly!437'}));
for(const [i,p] of people.entries()){
 try{const u=await auth.getUser(p.uid);if(u.email!==p.email)throw Error('UID collision');}catch(e){if((e as any).code!=='auth/user-not-found')throw e;await auth.createUser({uid:p.uid,email:p.email,displayName:p.name,password:p.password});}
 const ref=fs.doc('users/'+p.uid);
 if(!(await ref.get()).exists)await ref.create({name:p.name,email:p.email,avatarColor:['#5E3FA0','#347E64','#CB7B34'][i%3],schemaVersion:1,createdAt:Timestamp.now(),updatedAt:Timestamp.now(),demoDataset:'DEMO_RICH'});
}
// Existing coloured initials are application-owned avatars; no external portraits.
const date=new Date(Date.now()+86400000).toLocaleDateString('en-CA',{timeZone:'Asia/Ho_Chi_Minh'});
const base={cityId:'dalat',tripDate:date,startHour:8,endHour:20,budgetPerPersonVnd:500000,mode:'DEMO' as const};
const saved=existing.exists?JSON.parse(await readFile(resolve(out,'seed-progress.json'),'utf8')):null;
if(saved&&(await fs.collection('comments').where('groupId','==',saved.communityGroupId).limit(1).get()).size)throw Error('Cannot resume after comment writes');
const community=saved?await groups.getForMember(saved.communityGroupId,people[3].uid):(await groups.create(people[3].uid,{...base,name:'[DEMO_RICH] Cộng đồng mẫu · dữ liệu tổng hợp'})).group;
const main=saved?await groups.getForMember(saved.mainGroupId,people[0].uid):(await groups.create(people[0].uid,{...base,name:'[DEMO_RICH] Ba người bạn khám phá Đà Lạt'})).group;
await writeFile(resolve(out,'seed-progress.json'),JSON.stringify({mainGroupId:main.id,communityGroupId:community.id},null,2));
for(const p of people.slice(4))await groups.joinByCode(p.uid,community.inviteCode);
for(const p of people.slice(1,3))await groups.joinByCode(p.uid,main.inviteCode);
const preferences=[
 {categories:['Thiên nhiên','Tham quan'],travelStyles:['NATURE','PHOTOGRAPHY'],environmentPreference:'ANY' as const},
 {categories:['Cafe & thư giãn'],travelStyles:['FOOD_CAFES','RELAXATION'],environmentPreference:'ANY' as const},
 {categories:['Văn hóa','Tham quan'],travelStyles:['CULTURE','PHOTOGRAPHY'],environmentPreference:'INDOOR' as const}];
for(const [i,p] of people.entries())await groups.setPreferences(i<3?main.id:community.id,p.uid,preferences[i%3]);
const rows=await firestoreCatalogue.listPlaces({cityId:'dalat'}),places=rows.map(placeView);
const ids=['dalat-01','dalat-11','dalat-27','dalat-23',...places.filter(p=>p.category.includes('Cafe')||p.category.includes('Ẩm thực')).slice(0,5).map(p=>p.id),'dalat-03','dalat-04','dalat-06','dalat-08','dalat-20'];
if(ids.length!==14||new Set(ids).size!==14||ids.some(id=>!places.find(p=>p.id===id)?.geographyVerified))throw Error('Expected 14 distinct verified catalogue locations');
const authors=ids.map((_,i)=>i<4?0:i<9?1:2);
// Eleven prepared contributions, with three distinct live additions reserved (one per device).
const liveIndices=[3,8,13],prepared=ids.filter((_,i)=>!liveIndices.includes(i));
for(const pid of prepared)await collab.addToWishlist(main.id,people[authors[ids.indexOf(pid)]].uid,pid);
const reviewPlaces=[...ids,...places.filter(p=>p.geographyVerified&&!ids.includes(p.id)).slice(0,6).map(p=>p.id)];
const counts=[...Array(14).fill(27),24,22,20,18,12,6]; // 480 real stored scores, synthetic demo authors.
let reviews=0;
for(const [i,pid] of reviewPlaces.entries())for(let j=0;j<counts[i];j++){
 const r=(i*7+j*11)%100,stars=r<3?1:r<10?2:r<30?3:r<65?4:5;
 await saveFirestoreRating(community.id,pid,people[3+j].uid,stars);reviews++;
}
for(const [i,pid] of ids.entries())for(let j=0;j<3;j++){await saveFirestoreRating(main.id,pid,people[j].uid,3+(i+j)%3);reviews++;}
const comments=[
 'Mình muốn so sánh thời gian di chuyển trước khi chốt điểm này.',
 'Nhóm nên kiểm tra lại giờ mở cửa từ nguồn chính thức trước chuyến đi.',
 'Mình đề xuất dành một khoảng nghỉ giữa các điểm tham quan.',
 'Ngân sách mục tiêu là 500.000 đồng mỗi người; cần kiểm tra chi phí còn thiếu.',
 'Nếu dự báo mưa, nhóm mình cân nhắc thêm phương án trong nhà nhé.',
 'Mình muốn cân bằng tham quan, chụp ảnh và nghỉ ngơi trong lịch trình.',
 'Chúng ta chỉ chốt lịch sau khi các thành viên biểu quyết.',
 'Mình muốn dành thời gian ăn trưa và ghé một quán cafe.',
 'Nhóm nên kiểm tra lại đường đi và khả năng tiếp cận địa điểm.'
];
for(let i=0;i<260;i++)await collab.createComment(community.id,people[3+i%27].uid,{placeId:reviewPlaces[i<30?0:1+(i%19) ]},`[DEMO · nhận xét tổng hợp ${i+1}] ${comments[i%comments.length]}`);
for(let i=0;i<20;i++)await collab.createComment(main.id,people[i%3].uid,{placeId:ids[i%ids.length]},`[DEMO · chuẩn bị ${i+1}] ${comments[i%comments.length]}`);
// Verify every aggregation from stored votes, and exercise an actual second feedback page.
const aggregates=[];
for(const gid of [community.id,main.id])for(const summary of (await fs.collection(`groups/${gid}/placeRatings`).get()).docs){
 const votes=await summary.ref.collection('votes').get(),sum=votes.docs.reduce((s,v)=>s+v.get('stars'),0);
 if(sum!==summary.get('sum')||votes.size!==summary.get('count'))throw Error('Rating aggregate mismatch');
 const distribution=Object.fromEntries([1,2,3,4,5].map(s=>[s,votes.docs.filter(v=>v.get('stars')===s).length]));
 aggregates.push({groupId:gid,placeId:summary.id,count:votes.size,average:Math.round(10*sum/votes.size)/10,distribution});
}
const first=await firestoreFeedback(community.id,reviewPlaces[0],people[3].uid);
if(first.comments.length!==20||!first.nextCursor)throw Error('Pagination fixture missing');
const second=await firestoreFeedback(community.id,reviewPlaces[0],people[3].uid,first.nextCursor);
if(!second.comments.length||second.comments.some(c=>first.comments.some(f=>f.id===c.id)))throw Error('Pagination overlap');
const catalogueAudit=(await firestoreCatalogue.listPlaces({})).map(placeView).map(p=>({id:p.id,name:p.name,cityId:p.cityId,category:p.category,description:!!p.description,image:!!p.imageUrl,coordinates:p.geographyVerified?'OSM_SOURCED':'UNKNOWN',visitorInfo:p.visitorInfo,environment:p.environment,environmentEstimated:true,weatherSuitability:'CONDITIONAL_ON_FORECAST',tags:[p.category,p.environment],ratingScope:'GROUP_ONLY'}));
await writeFile(resolve(out,'catalogue-audit.json'),JSON.stringify(catalogueAudit,null,2));
await writeFile(resolve(out,'rating-verification.json'),JSON.stringify(aggregates,null,2));
await writeFile(resolve(out,'accounts.json'),JSON.stringify(people,null,2));
const result={status:'COMPLETE',dataset:'DEMO_RICH',accounts:30,reviews,comments:280,groupComments:20,preparedWishlist:prepared,liveAdditions:liveIndices.map(i=>({placeId:ids[i],actor:authors[i]})),wishlistIds:ids,mainGroupId:main.id,communityGroupId:community.id,places:catalogueAudit.length,dalat:places.length,pagination:{first:first.comments.length,second:second.comments.length,overlap:0},realAiStatus:'REAL_AI_BLOCKED',defaultPromoted:false};
await marker.set(result);await writeFile(resolve(out,'manifest.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify(result));process.exit(0);
