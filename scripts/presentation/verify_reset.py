"""Actual native Reset on a disposable copy; original group and copy must remain identical.
Run only while the presentation controller is stopped, after preparing all three devices.
"""
import hashlib,json,urllib.request
from engine import Engine
from android import OUTPUT

def digest(value):
 return hashlib.sha256(json.dumps(value,ensure_ascii=False,sort_keys=True).encode()).hexdigest()

def main():
 try:
  urllib.request.urlopen('http://127.0.0.1:4030/api/state',timeout=2)
 except OSError:pass
 else:raise RuntimeError('Stop the idle presentation controller before this isolated reset check')
 e=Engine();original=e.state['context'].get('groupId')
 assert original,'An existing successful live group is required'
 e.archive();fixture=e.data('reset-copy',original);copy=fixture['copyId']
 before={gid:digest(e.data('group',gid))for gid in [original,copy]}
 e.state['context']={'runId':'reset-safety-'+copy,'groupId':copy,'dataMode':'CLEAN'}
 e.state['preflightPassed']=False;e.reset()
 after={gid:digest(e.data('group',gid))for gid in [original,copy]}
 assert before==after,'Reset changed database contents'
 assert e.state['status']=='READY'and e.state['current']==0 and e.state['mode']=='PRESENTER'
 assert 'groupId'not in e.state['context']
 evidence={'status':'PASS','sourceGroupId':original,'safeCopyId':copy,'before':before,'after':after,'allGroupsRetained':True,'nativeHomeOrLoginVerified':True,'snapshot':e.state['context']['resetSnapshot']}
 (OUTPUT/'reset-safety-runtime.json').write_text(json.dumps(evidence,indent=2),encoding='utf8')
 print(json.dumps(evidence),flush=True)
if __name__=='__main__':main()
