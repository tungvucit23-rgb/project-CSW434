export type Provider = 'OPENAI' | 'GEMINI' | 'RULE_BASED';
export type AiEvidence = { provider: Provider; model: string | null; executionMs: number; validation: 'VALID' | 'FALLBACK'; providerStatus: string };
export type ProviderConfig = { provider: Provider; key?: string; model: string; baseUrl: string; timeoutMs: number };
export type JsonRequest = { name: string; schema: unknown; instructions: string; context: unknown; previousValidationError?: string; maxTokens?: number };
const evidence = new WeakMap<object, { model: string; executionMs: number }>();
export const responseEvidence = (value: unknown) => value && typeof value === 'object' ? evidence.get(value) : undefined;
export function safeAiError(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  return /^LLM_[A-Z_0-9]+$/.test(message) ? message : 'LLM_INVALID_OR_UNAVAILABLE';
}
export async function providerJson(c: ProviderConfig, args: JsonRequest, transport: typeof fetch = fetch) {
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
    if(!response.ok)throw Error(`LLM_HTTP_${response.status}`);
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
    evidence.set(output,{model:gemini?(body.modelVersion||c.model):(body.model||c.model),executionMs:Date.now()-started});
    return output;
  }catch(error){
    if(error instanceof Error && ['TimeoutError','AbortError'].includes(error.name))throw Error('LLM_TIMEOUT');
    throw Error(safeAiError(error));
  }
}
