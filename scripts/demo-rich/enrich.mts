import {readFile,writeFile} from 'node:fs/promises';
process.env.DEMO_DATASET='DEMO_RICH';
const {demoEnv,runtime}=await import('../demo/config.mjs');Object.assign(process.env,demoEnv,{METADATA_SERVER_DETECTION:'none'});
const state=JSON.parse(await readFile(runtime+'/state.json','utf8'));
if(!(await fetch('http://127.0.0.1:4021/status',{headers:{'x-demo-control':state.key}})).ok)throw Error('Rich runtime identity mismatch');
const {firestore}=await import('../../apps/server/src/firebase/admin.js');
const {firestoreCatalogue}=await import('../../apps/server/src/repositories/catalogue/firestore.js');
const {placeView}=await import('../../apps/server/src/places.js');
const checked='2026-12-08';
const updates=[
 {id:'dalat-20',entranceFeeVnd:80000,openingHours:'Mo-Su 08:30-18:00',sourceUrl:'https://crazyhouse.vn/tham-quan',note:'Listed sightseeing price for visitors at least 1.4 m tall; lower height bands have separate prices. Not a total trip cost.'},
 {id:'dalat-03',entranceFeeVnd:null,openingHours:null,sourceUrl:'https://baotanglamdong.com.vn/contact',note:'UNKNOWN: source conflict. Contact page says 07:30-17:30; tickets page also says 08:00-17:00; prior OSM hours differ. Zero-valued ticket form is not accepted as verified free entry.'}
];
for(const {id,...facts}of updates)await firestore().doc('places/'+id).update({visitorInfoOverride:{...facts,visitDurationMin:null,environmentEstimated:true,verifiedAt:checked}});
const audit=(await firestoreCatalogue.listPlaces({})).map(placeView).map(p=>({...p,tags:{status:'UNKNOWN_NOT_IN_CURRENT_SCHEMA'},ratingScope:'PRIVATE_GROUP_ONLY',imageStatus:p.imageUrl?'SOURCE_RECORDED':'UNKNOWN'}));
await writeFile('artifacts/demo-rich/catalogue-audit.json',JSON.stringify(audit,null,2));
await writeFile('artifacts/demo-rich/source-verification.json',JSON.stringify({checkedAt:checked,updates,museumConflictingSource:'https://baotanglamdong.com.vn/tickets',unknownValuesPreserved:true},null,2));
console.log(JSON.stringify({status:'PASS',locations:audit.length,dalat:audit.filter(p=>p.cityId==='dalat').length,vungtau:audit.filter(p=>p.cityId==='vungtau').length,verifiedVungtau:audit.filter(p=>p.cityId==='vungtau'&&p.geographyVerified).length,updates}));process.exit(0);
