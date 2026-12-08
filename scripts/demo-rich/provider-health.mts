import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {providerConfig} from '../../apps/server/src/llm.js';
import {providerHealth,providerJson,responseEvidence,safeAiError} from '../../apps/server/src/ai-provider.js';
const config=providerConfig();
const report:any={at:new Date().toISOString(),provider:config.provider,configuredModel:config.model,timeoutMs:config.timeoutMs,realAiStatus:'REAL_AI_BLOCKED'};
try{report.metadata=await providerHealth(config);}catch(e){report.metadata={error:safeAiError(e)};}
// Minimal diagnostic inference, never counted as accepted Discovery or Planner.
try{
 const value=await providerJson(config,{name:'health',schema:{type:'object',properties:{ok:{type:'boolean'}},required:['ok']},instructions:'Return {"ok":true}.',context:{diagnostic:true},maxTokens:128});
 report.inference={output:value,evidence:responseEvidence(value)};
}catch(e){report.inference={error:safeAiError(e)};}
await mkdir(resolve('artifacts/demo-rich'),{recursive:true});
await writeFile(resolve('artifacts/demo-rich/provider-health.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report));
