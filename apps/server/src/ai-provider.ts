export type Provider = 'OPENAI' | 'GEMINI' | 'RULE_BASED';
export type AiEvidence = { provider: Provider; model: string | null; executionMs: number; validation: 'VALID' | 'FALLBACK'; providerStatus: string; transport?: TransportEvidence };
export type ProviderConfig = { provider: Provider; key?: string; model: string; baseUrl: string; timeoutMs: number };
export type JsonRequest = { name: string; schema: unknown; instructions: string; context: unknown; previousValidationError?: string; maxTokens?: number };
export type TransportEvidence = { model: string; executionMs: number; requestId: string | null; status: number; payloadBytes: number; usage: unknown; attempts: {status: number; executionMs: number}[]; fallbackFrom?:string };
const evidence = new WeakMap<object, TransportEvidence>();
const failedAttempts=new WeakMap<object,TransportEvidence['attempts']>();
export const responseEvidence = (value: unknown) => value && typeof value === 'object' ? evidence.get(value) : undefined;
/** Metadata health only: availability in this response does not prove inference health. */
export async function providerHealth(c: ProviderConfig, transport: typeof fetch = fetch) {
  if(c.provider!=='GEMINI'||!c.key)throw Error('LLM_NOT_CONFIGURED');
  if(!/^[a-zA-Z0-9_.-]+$/.test(c.model))throw Error('LLM_INVALID_MODEL');
  const start=Date.now();
  const response=await transport(`${c.baseUrl}/models/${c.model}`,{headers:{'x-goog-api-key':c.key},signal:AbortSignal.timeout(Math.min(c.timeoutMs,5000))});
  if(!response.ok)throw Error(`LLM_HTTP_${response.status}`);
  const body=await response.json();
  return {model:body.name,generateContent:body.supportedGenerationMethods?.includes('generateContent')===true,inputTokenLimit:body.inputTokenLimit??null,outputTokenLimit:body.outputTokenLimit??null,status:response.status,executionMs:Date.now()-start};
}
export function safeAiError(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  return /^LLM_[A-Z_0-9]+$/.test(message) ? message : 'LLM_INVALID_OR_UNAVAILABLE';
}
export async function providerWithFallback(c: ProviderConfig,args: JsonRequest,fallbackModel?:string,transport:typeof fetch=fetch){
  const started=Date.now(),deadline=started+c.timeoutMs;
  try{return await providerJson(c,args,transport);}catch(error){
    if(c.provider!=='GEMINI'||!fallbackModel||fallbackModel===c.model||!/^LLM_HTTP_(408|429|500|502|503|504)$/.test(safeAiError(error)))throw error;
    let remaining=deadline-Date.now();if(remaining<=0)throw error;
    const fallback={...c,model:fallbackModel,timeoutMs:remaining};
    let health;
    try{health=await providerHealth(fallback,transport);}catch{throw error;}
    if(!health.generateContent)throw error;
    remaining=deadline-Date.now();if(remaining<=0)throw error;
    const output=await providerJson({...fallback,timeoutMs:remaining},args,transport);
    const meta=evidence.get(output)!;
    evidence.set(output,{...meta,fallbackFrom:c.model,executionMs:Date.now()-started,attempts:[...(error&&typeof error==='object'?failedAttempts.get(error)||[]:[]),...meta.attempts]});
    return output;
  }
}
export async function providerJson(c: ProviderConfig, args: JsonRequest, transport: typeof fetch = fetch) {
  const started=Date.now(),deadline=started+c.timeoutMs;
  const attempts: TransportEvidence['attempts']=[];
  for(let attempt=0;attempt<3;attempt++){
    const remaining=deadline-Date.now();
    if(remaining<=0)throw Error('LLM_TIMEOUT');
    const at=Date.now();
    try{
      const output=await providerAttempt({...c,timeoutMs:remaining},args,transport);
      const meta=evidence.get(output)!;
      attempts.push({status:meta.status,executionMs:Date.now()-at});
      evidence.set(output,{...meta,executionMs:Date.now()-started,attempts});
      return output;
    }catch(error){
      const code=safeAiError(error),status=Number(/^LLM_HTTP_(\d+)$/.exec(code)?.[1]||0);
      attempts.push({status,executionMs:Date.now()-at});
      if(error&&typeof error==='object')failedAttempts.set(error,attempts.slice());
      if(attempt===2||![408,429,500,502,503,504].includes(status))throw error;
      const delay=Math.floor(250*2**attempt+Math.random()*250);
      if(Date.now()+delay>=deadline)throw error;
      await new Promise(resolve=>setTimeout(resolve,delay));
    }
  }
  throw Error('LLM_INVALID_OR_UNAVAILABLE');
}
async function providerAttempt(c: ProviderConfig, args: JsonRequest, transport: typeof fetch) {
  if(c.provider==='RULE_BASED' || !c.key)throw Error('LLM_NOT_CONFIGURED');
  if(!/^[a-zA-Z0-9_.-]+$/.test(c.model))throw Error('LLM_INVALID_MODEL');
  const started=Date.now(),user=JSON.stringify({context:args.context,previousValidationError:args.previousValidationError||null});
  if(user.length>800000)throw Error('LLM_INPUT_TOO_LARGE');
  const gemini=c.provider==='GEMINI';
  try {
    const response=await transport(gemini?`${c.baseUrl}/models/${c.model}:generateContent`:`${c.baseUrl}/responses`,{
      method:'POST',signal:AbortSignal.timeout(c.timeoutMs),
      headers:gemini?{'x-goog-api-key':c.key,'Content-Type':'application/json'}:{Authorization:`Bearer ${c.key}`,'Content-Type':'application/json'},
      body:JSON.stringify(gemini?{systemInstruction:{parts:[{text:args.instructions}]},contents:[{role:'user',parts:[{text:user}]}],generationConfig:{responseMimeType:'application/json',responseJsonSchema:args.schema,maxOutputTokens:args.maxTokens||4500}}:{model:c.model,instructions:args.instructions,input:[{role:'user',content:user}],text:{format:{type:'json_schema',name:args.name,strict:true,schema:args.schema}},max_output_tokens:args.maxTokens||4500,store:false})
    });
    if(!response.ok){await response.body?.cancel();throw Error(`LLM_HTTP_${response.status}`);}
    const reader=response.body?.getReader();let bytes=0;const chunks:Uint8Array[]=[];
    if(!reader)throw Error('LLM_NO_OUTPUT');
    for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>500000){await reader.cancel();throw Error('LLM_OUTPUT_TOO_LARGE');}chunks.push(value);}
    const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));let text:string;
    if(gemini){
      const candidate=body.candidates?.[0];
      if(body.promptFeedback?.blockReason)throw Error('LLM_REFUSAL');
      if(candidate?.finishReason!=='STOP')throw Error('LLM_INCOMPLETE');
      text=(candidate.content?.parts||[]).filter((p:any)=>!p.thought&&typeof p.text==='string').map((p:any)=>p.text).join('');
    }else{
      const content=(body.output||[]).flatMap((o:any)=>o.content||[]);
      if(content.some((p:any)=>p.type==='refusal'))throw Error('LLM_REFUSAL');
      if(body.status&&body.status!=='completed')throw Error('LLM_INCOMPLETE');
      text=body.output_text||content.filter((p:any)=>p.type==='output_text').map((p:any)=>p.text).join('');
    }
    if(!text||text.length>100000)throw Error('LLM_NO_OUTPUT');
    let output:unknown;try{output=JSON.parse(text);}catch{throw Error('LLM_INVALID_JSON');}
    if(!output||typeof output!=='object'||Array.isArray(output))throw Error('LLM_INVALID_JSON');
    evidence.set(output,{model:gemini?(body.modelVersion||c.model):(body.model||c.model),executionMs:Date.now()-started,requestId:response.headers.get('x-request-id')||body.responseId||null,status:response.status,payloadBytes:Buffer.byteLength(user),usage:body.usageMetadata||body.usage||null,attempts:[]});
    return output;
  }catch(error){
    if(error instanceof Error && ['TimeoutError','AbortError'].includes(error.name))throw Error('LLM_TIMEOUT');
    throw Error(safeAiError(error));
  }
}
