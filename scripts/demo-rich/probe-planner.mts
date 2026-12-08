/** Diagnostic inference against persisted rich facts; never substitutes for native acceptance. */
import {readFile,writeFile} from 'node:fs/promises';
process.env.DEMO_DATASET='DEMO_RICH';
const {demoEnv}=await import('../demo/config.mjs');Object.assign(process.env,demoEnv);
const {firestore}=await import('../../apps/server/src/firebase/admin.js');
const {SYSTEM_PROMPT,modelVisitOptions,modelOutputSchema,validateOutput}=await import('../../apps/server/src/planner.js');
const {responsesJson,aiEvidence,safeAiError}=await import('../../apps/server/src/llm.js');
const m=JSON.parse(await readFile('artifacts/demo-rich/manifest.json','utf8'));
const docs=(await firestore().collection('aiExecutions').where('groupId','==',m.mainGroupId).get()).docs;
const input=docs.find(d=>d.get('task')==='INITIAL'&&d.get('inputFacts')?.allowedPlaces?.length===14)?.get('inputFacts');
if(!input)throw Error('Persisted fourteen-place diagnostic input required');
const started=Date.now();let result:any,previousValidationError='',invalidCandidate:unknown=null;
for(let attempt=1;attempt<=2;attempt++)try{
 const output=await responsesJson({name:'rich_planner_diagnostic',schema:modelOutputSchema(input),instructions:SYSTEM_PROMPT+' Copy exact visitOptions entries. Leave a travelMatrix gap after the previous end. Use only the neutral reason and place fact required by the schema.',context:{...input,visitOptions:modelVisitOptions(input),invalidCandidate},previousValidationError});
 invalidCandidate=output;
 const valid=validateOutput(output,input);result={status:'PASS',nativeAcceptance:false,candidates:14,stops:valid.items.length,attempt,output,ai:aiEvidence(started,output,true,'OK')};break;
}catch(error){previousValidationError=error instanceof Error?error.message:safeAiError(error);result={status:'FAIL',nativeAcceptance:false,error:previousValidationError,invalidCandidate};}
await writeFile('artifacts/demo-rich/planner-schema-probe.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));process.exit(result.status==='PASS'?0:1);
