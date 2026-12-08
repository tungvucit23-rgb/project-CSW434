import {mkdir,readFile,writeFile,cp,access} from 'node:fs/promises';
import {resolve} from 'node:path';
process.env.DEMO_DATASET='DEMO_RICH';
const {root,runtime}=await import('../demo/config.mjs');
await mkdir(runtime,{recursive:true});
const output=resolve(root,'artifacts/demo-rich/presentation');await mkdir(output,{recursive:true});
const exists=async p=>{try{await access(p);return true;}catch{return false;}};
if(!await exists(resolve(runtime,'latest.json'))){
 const baseline=JSON.parse(await readFile(resolve(root,'artifacts/demo/runtime/latest.json'),'utf8'));
 const copy=resolve(root,'artifacts/demo-rich/initial-baseline-export');
 await cp(baseline.path,copy,{recursive:true,errorOnExist:true,force:false});
 await writeFile(resolve(runtime,'latest.json'),JSON.stringify({path:copy}));
}
for(const name of ['build-info.json','helper','devices.json'])if(!await exists(resolve(output,name)))await cp(resolve(root,'artifacts/demo-presentation',name),resolve(output,name),{recursive:true});
console.log('DEMO_RICH storage initialized; baseline exports and checkpoints retained');
