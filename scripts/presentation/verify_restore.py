"""Restore the dedicated local stack from its managed export, checking actual persisted records.
Requires an idle controller and an existing complete native run. Leaves Android apps open.
"""
import hashlib,json,os,subprocess,time,urllib.request
from engine import Engine
from android import OUTPUT,ROOT

def read(url,timeout=5):
 with urllib.request.urlopen(url,timeout=timeout)as r:return json.load(r)
def main():
 try:state=read('http://127.0.0.1:4030/api/state')
 except OSError:state=json.loads((OUTPUT/'checkpoint.json').read_text(encoding='utf-8-sig'))
 assert not state.get('workerBusy',False)and state['current']==10
 e=Engine();c=state['context'];e.accounts=e.accounts[:3]
 queries=[('group',c['groupId']),*[('plan',pid)for pid in set(c['planIds']+[c['rainPlanId']])],('personal',e.accounts[1]['uid']+'/'+c['personalId'])]
 if os.environ.get('DEMO_DATASET')=='DEMO_RICH':queries += [('visitor-info','dalat-20'),('visitor-info','dalat-03')]
 def hashes():
  return {kind+'/'+id:hashlib.sha256(json.dumps(e.data(kind,id),sort_keys=True).encode()).hexdigest()for kind,id in queries}
 before=hashes()
 runtime=ROOT/('artifacts/demo-rich/runtime'if os.environ.get('DEMO_DATASET')=='DEMO_RICH'else'artifacts/demo/runtime')
 meta=json.loads((runtime/'state.json').read_text(encoding='utf8'))
 request=urllib.request.Request('http://127.0.0.1:4021/stop',method='POST',headers={'x-demo-control':meta['key']})
 with urllib.request.urlopen(request,timeout=130)as r:assert r.status==200
 for _ in range(60):
  try:read('http://127.0.0.1:14420/emulators',1)
  except OSError:break
  time.sleep(1)
 else:raise RuntimeError('Firebase shutdown did not finish; snapshots retained')
 env={**os.environ,'JAVA_TOOL_OPTIONS':os.environ.get('DEMO_JAVA_OPTS','-Xms128m -Xmx512m')}
 subprocess.run(['node','scripts/demo/launch.mjs','services'],cwd=ROOT,env=env,check=True,timeout=400)
 after=hashes();assert before==after,'Persisted records differ after managed export/import'
 e.tokens={};uids=[e.api('/auth/me',i)['id']for i in range(3)]
 assert uids==[a['uid']for a in e.accounts]
 result={'status':'PASS','before':before,'after':after,'firebaseUids':uids,'snapshot':json.loads((runtime/'latest.json').read_text(encoding='utf8')),'androidAppsClosed':False}
 (OUTPUT/'data-restore-runtime.json').write_text(json.dumps(result,indent=2),encoding='utf8');print('AUTH/FIRESTORE EXPORT-IMPORT PASS; group, plans, votes and personal revision retained',flush=True)
if __name__=='__main__':main()
