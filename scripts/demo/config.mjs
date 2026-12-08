import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'dotenv';
export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const dataset=process.env.DEMO_DATASET || 'BASELINE';
if(!['BASELINE','DEMO_RICH'].includes(dataset))throw Error('Unknown demo dataset');
export const runtime = resolve(root, dataset==='DEMO_RICH'?'artifacts/demo-rich/runtime':'artifacts/demo/runtime');
export const output = resolve(root, 'artifacts/demo');
export const project = 'demo-di-chung-ldplayer';
const aiFile=resolve(root,'apps/server/.env.ai.local');
const localAi=existsSync(aiFile)?parse(readFileSync(aiFile)):{};
const aiKeys=['AI_PROVIDER','GEMINI_API_KEY','GEMINI_MODEL','GEMINI_FALLBACK_MODEL','OPENAI_API_KEY','OPENAI_MODEL','AI_TIMEOUT_MS','AI_MAX_CONCURRENCY'];
const aiEnv=Object.fromEntries(aiKeys.map(k=>[k,process.env[k]??localAi[k]]).filter(([,v])=>v!==undefined));
export const ports = { api:4020, control:4021, auth:19420, firestore:18420, hub:14420, logging:14421, websocket:19421, ui:14422, web:8086 };
export const api = 'http://127.0.0.1:'+ports.api;
export const firebaseConfig = {
  firestore:{ rules:resolve(root,'firestore.rules'), indexes:resolve(root,'firestore.indexes.json') },
  emulators:{ auth:{host:'127.0.0.1',port:ports.auth},firestore:{host:'127.0.0.1',port:ports.firestore,websocketPort:ports.websocket},
    hub:{host:'127.0.0.1',port:ports.hub},logging:{host:'127.0.0.1',port:ports.logging},ui:{enabled:true,host:'127.0.0.1',port:ports.ui},singleProjectMode:true }
};
export const demoEnv = {
  ...process.env, NODE_ENV:'development', GOOGLE_CLOUD_PROJECT:project, GCLOUD_PROJECT:project,
  METADATA_SERVER_DETECTION:'none',
  FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:'+ports.auth, FIRESTORE_EMULATOR_HOST:'127.0.0.1:'+ports.firestore,
  AUTH_PROVIDER:'firebase',FIRESTORE_DOMAINS:'catalogue,core', FIREBASE_WEB_API_KEY:'emulator',
  PGLITE_DATA_DIR:':memory:',DATABASE_URL:'',ALLOW_DEMO:'true',SEED_DEMO:'true',ENABLE_WORKER:'false',
  PORT:String(ports.api),HOST:'127.0.0.1',JWT_SECRET:'local-ldplayer-demo-only',
  ...aiEnv, WEATHERAPI_KEY:'',TOMORROW_API_KEY:'',
  CORS_ORIGINS:'http://127.0.0.1:'+ports.web+',http://localhost:'+ports.web
};
export async function ready(url, timeout=180000) {
  const start=Date.now();
  while(Date.now()-start<timeout) {
    try { const response=await fetch(url,{signal:AbortSignal.timeout(3000)}); if(response.ok) return response; } catch {}
    await new Promise(r=>setTimeout(r,1000));
  }
  throw Error('Service not ready '+url);
}
