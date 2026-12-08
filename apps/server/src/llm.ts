import { config } from './config.js';
import { providerWithFallback, responseEvidence, safeAiError, type JsonRequest, type AiEvidence } from './ai-provider.js';
export { responseEvidence, safeAiError, type AiEvidence };
export function providerConfig() {
  const provider=config.aiProvider;
  return {provider,key:provider==='GEMINI'?config.geminiKey:config.openaiKey,model:provider==='GEMINI'?config.geminiModel:config.openaiModel,
    baseUrl:provider==='GEMINI'?'https://generativelanguage.googleapis.com/v1beta':config.openaiBaseUrl,timeoutMs:config.aiTimeoutMs};
}
export const aiConfigured=()=>{const c=providerConfig();return c.provider!=='RULE_BASED'&&!!c.key;};
export function aiEvidence(started:number,output:unknown,valid:boolean,status:string):AiEvidence {
  const c=providerConfig(),r=responseEvidence(output);
  return {provider:valid?c.provider:'RULE_BASED',model:valid?(r?.model||c.model):null,executionMs:Date.now()-started,validation:valid?'VALID':'FALLBACK',providerStatus:status,...(r?{transport:r}:{})};
}
let active=0;
export async function responsesJson(args:JsonRequest) {
  if(!aiConfigured())throw Error('LLM_NOT_CONFIGURED');
  if(active>=config.aiMaxConcurrency)throw Error('LLM_BUSY');
  active++;
  try{return await providerWithFallback(providerConfig(),args,config.geminiFallbackModel);}finally{active--;}
}
