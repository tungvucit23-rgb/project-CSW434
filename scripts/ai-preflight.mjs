import { readFile,writeFile,mkdir } from 'node:fs/promises';
import {parse} from 'dotenv';
const env={...parse(await readFile(new URL('../apps/server/.env.ai.local',import.meta.url))),...process.env};
const provider=env.AI_PROVIDER||'RULE_BASED';
const result={provider,model:env.GEMINI_MODEL,status:'BLOCKED',reason:'NO_API_KEY',models:[]};
if(provider==='GEMINI'&&env.GEMINI_API_KEY){
 try{
  const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models',{headers:{'x-goog-api-key':env.GEMINI_API_KEY},signal:AbortSignal.timeout(20000)});
  result.reason='HTTP_'+r.status;
  if(r.ok){const body=await r.json();result.models=(body.models||[]).filter(m=>m.supportedGenerationMethods?.includes('generateContent')).map(m=>m.name.replace('models/',''));result.status=result.models.includes(result.model)?'MODEL_LISTED':'BLOCKED';result.reason=result.status==='MODEL_LISTED'?'GENERATION_STILL_REQUIRED':'MODEL_NOT_LISTED';}
 }catch{result.reason='NETWORK_OR_TIMEOUT';}
}
await mkdir('artifacts/ai',{recursive:true});await writeFile('artifacts/ai/preflight.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
if(result.status==='BLOCKED')process.exitCode=2;
