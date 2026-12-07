"""Exercise real controller commands. Stops on first failure; never retries/overrides business results."""
import argparse,json,sys,time,urllib.request
from prepare import control

def state():
 with urllib.request.urlopen('http://127.0.0.1:4030/api/state',timeout=5)as r:return json.load(r)
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--mode',choices=['PRESENTER','AUTO'],default='PRESENTER');parser.add_argument('--timeout',type=int,default=2400);args=parser.parse_args()
 until=time.monotonic()+args.timeout;seen=None;dispatched=None
 while time.monotonic()<until:
  s=state();checkpoint=(s['status'],s['current'])
  if checkpoint!=seen:print(json.dumps({'status':s['status'],'nextScene':s['current']+1,'sceneResults':{k:v['status']for k,v in s['scenes'].items()}},ensure_ascii=True),flush=True);seen=checkpoint
  if s['status']=='COMPLETE':
   verified=s.get('context',{}).get('realAiStatus')=='REAL_AI_VERIFIED'
   print('REAL_AI_VERIFIED'if verified else'REAL_AI_BLOCKED: workflow finished using fallback; no full rubric acceptance',flush=True)
   sys.exit(0 if verified else 2)
  if s['status']in ['FAIL','STOPPED','PAUSED']:print('REHEARSAL_BLOCKED: inspect runtime evidence; no automatic retry',flush=True);sys.exit(1)
  if s['status']=='READY'and not s.get('workerBusy')and s['current']<10 and dispatched!=s['current']:
   time.sleep(3) # Presenter checkpoint remains visible before explicit Next command.
   control('start'if s['current']==0 else'next',mode=args.mode);dispatched=s['current']
  time.sleep(1)
 print('REHEARSAL_TIMEOUT; existing runtime state retained',flush=True);sys.exit(1)
