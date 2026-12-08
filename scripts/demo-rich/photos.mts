/** Three real, licensed catalogue photos; unknown photos remain empty. No generated UI/assets. */
import {access,mkdir,readFile,writeFile} from 'node:fs/promises';
process.env.DEMO_DATASET='DEMO_RICH';
const {demoEnv,runtime}=await import('../demo/config.mjs');Object.assign(process.env,demoEnv,{METADATA_SERVER_DETECTION:'none'});
const state=JSON.parse(await readFile(runtime+'/state.json','utf8'));
if(!(await fetch('http://127.0.0.1:4021/status',{headers:{'x-demo-control':state.key}})).ok)throw Error('Rich runtime required');
const {firestore}=await import('../../apps/server/src/firebase/admin.js');
await mkdir('artifacts/demo-rich/photos',{recursive:true});
const photos=[
 {id:'dalat-01',url:'https://upload.wikimedia.org/wikipedia/commons/a/aa/Xuan_Huong_Lake.jpg',author:'Tu',year:2005,license:'CC BY 2.0',licenseUrl:'https://creativecommons.org/licenses/by/2.0/',sourceUrl:'https://commons.wikimedia.org/wiki/File:Xuan_Huong_Lake.jpg'},
 {id:'dalat-08',url:'https://upload.wikimedia.org/wikipedia/commons/8/80/Da_Lat_Railway_Station_01.jpg',author:'saka-san',year:2007,license:'CC BY-SA 1.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/1.0/',sourceUrl:'https://commons.wikimedia.org/wiki/File:Da_Lat_Railway_Station_01.jpg'},
 {id:'dalat-20',url:'https://upload.wikimedia.org/wikipedia/commons/4/41/HangNgaCrazyHouse1.jpg',author:'Kelisi',year:2008,license:'CC BY-SA 3.0',licenseUrl:'https://creativecommons.org/licenses/by-sa/3.0/',sourceUrl:'https://commons.wikimedia.org/wiki/File:HangNgaCrazyHouse1.jpg'}
];
const results=await Promise.allSettled(photos.map(async p=>{
 const existing=await firestore().doc('places/'+p.id).get();
 let cached=false;try{await access('artifacts/demo-rich/photos/'+p.id+'.jpg');cached=true;}catch{}
 if(cached&&existing.get('imageUrl')==='http://127.0.0.1:4020/api/demo-rich/photos/'+p.id+'.jpg'&&existing.get('imageCredit')?.sourceUrl===p.sourceUrl)return {...existing.get('imageCredit'),status:'REUSED_VERIFIED_METADATA'};
 const response=await fetch(p.url,{headers:{'user-agent':'DiChungEducationalDemo/1.0'},signal:AbortSignal.timeout(15000)});if(!response.ok||!response.headers.get('content-type')?.startsWith('image/jpeg'))throw Error('Photo unavailable '+p.id+' HTTP '+response.status);
 const bytes=await response.arrayBuffer();if(bytes.byteLength>1000000)throw Error('Photo exceeds fixture byte budget');await writeFile('artifacts/demo-rich/photos/'+p.id+'.jpg',Buffer.from(bytes));return {...p,bytes:bytes.byteLength,status:response.status,verifiedAt:'2026-12-08'};
}));
for(const r of results){
 if(r.status!=='fulfilled')continue;const p=r.value,ref=firestore().doc('places/'+p.id),doc=await ref.get();
 const base=String(doc.get('description')).split('\nẢnh tư liệu:')[0];
 const credit=`Ảnh tư liệu: ${p.author}, ${p.year}, ${p.license} (${p.licenseUrl}). Nguồn: ${p.sourceUrl}. Ảnh gốc, hiển thị cắt khung; không xác nhận hiện trạng hôm nay.`;
 await ref.update({imageUrl:'http://127.0.0.1:4020/api/demo-rich/photos/'+p.id+'.jpg',description:base+'\n'+credit,imageCredit:p,dataQuality:'DEMO_RICH: attributed real photo; retained OSM geometry and unknown visitor facts'});
}
const verified=results.flatMap(r=>r.status==='fulfilled'?[r.value]:[]),unavailable=results.flatMap(r=>r.status==='rejected'?[String(r.reason?.message||'PHOTO_UNAVAILABLE')]:[]);
await writeFile('artifacts/demo-rich/photo-provenance.json',JSON.stringify({verified,unavailable},null,2));
console.log(JSON.stringify({status:unavailable.length?'PARTIAL':'PASS',verifiedPhotos:verified.length,unknownPhotosRemainUnknown:true}));process.exit(0);
