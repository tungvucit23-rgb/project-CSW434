import test from 'node:test';
import assert from 'node:assert/strict';
import {providerJson,responseEvidence,safeAiError,type ProviderConfig} from '../src/ai-provider.js';
import {sameConstraints} from '../src/repositories/plans/constraints.js';
const c:ProviderConfig={provider:'GEMINI',key:'local-test-fixture',model:'test-model',baseUrl:'https://example.invalid/v1beta',timeoutMs:1000};
const args={name:'test',schema:{type:'object',properties:{placeId:{type:'string'}},required:['placeId']},instructions:'Select a real place',context:{ids:['place-1']}};
test('Gemini uses header authentication, JSON schema and actual returned model',async()=>{
 const output=await providerJson(c,args,async(url,init)=>{
  assert.ok(!String(url).includes(c.key!));const body=JSON.parse(String(init?.body));
  assert.deepEqual(body.generationConfig.responseJsonSchema,args.schema);
  assert.equal((init!.headers as any)['x-goog-api-key'],c.key);
  assert.deepEqual(JSON.parse(body.contents[0].parts[0].text).context,args.context);
  return Response.json({modelVersion:'actual-version',candidates:[{finishReason:'STOP',content:{parts:[{text:'{"placeId":"place-1"}'}]}}]});
 });
 assert.deepEqual(output,{placeId:'place-1'});assert.equal(responseEvidence(output)?.model,'actual-version');
});
test('OpenAI wire protocol remains compatible',async()=>{
 await providerJson({...c,provider:'OPENAI'},args,async(_,init)=>{
  const body=JSON.parse(String(init?.body));assert.equal(body.text.format.strict,true);assert.equal(body.store,false);
  return Response.json({status:'completed',output_text:'{"placeId":"place-1"}'});
 });
});
for(const status of [401,429,503])test('Provider HTTP '+status+' is a safe fallback code',async()=>{
 await assert.rejects(()=>providerJson(c,args,async()=>new Response('sensitive provider error',{status})),new RegExp('LLM_HTTP_'+status));
});
test('Timeout, invalid JSON and truncated generation never become a valid answer',async()=>{
 await assert.rejects(()=>providerJson(c,args,async()=>{throw new DOMException('secret','TimeoutError');}),/LLM_TIMEOUT/);
 await assert.rejects(()=>providerJson(c,args,async()=>Response.json({candidates:[{finishReason:'MAX_TOKENS'}]})),/LLM_INCOMPLETE/);
 await assert.rejects(()=>providerJson(c,args,async()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'not json'}]}}]})),/LLM_INVALID_JSON/);
 assert.equal(safeAiError(Error('https://secret-url?key=hidden')),'LLM_INVALID_OR_UNAVAILABLE');
});
test('RULE_BASED and missing keys make zero network calls',async()=>{
 const fail=async()=>{assert.fail('must not call network');};
 await assert.rejects(()=>providerJson({...c,provider:'RULE_BASED'},args,fail),/LLM_NOT_CONFIGURED/);
 await assert.rejects(()=>providerJson({...c,key:''},args,fail),/LLM_NOT_CONFIGURED/);
});
test('AI metadata survives a constraint comparison without bypassing business changes',()=>{
 const trip={cityId:'dalat',tripDate:'2026-12-08',startHour:8,endHour:20,budgetPerPersonVnd:100000,mode:'DEMO'};
 assert.ok(sameConstraints(trip,{...trip,ai:{provider:'GEMINI'}}));
 assert.ok(!sameConstraints(trip,{...trip,endHour:19,ai:{provider:'GEMINI'}}));
});
