"""Local presentation state machine. UI writes, independent API/Firestore assertions, durable checkpoints."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime,timedelta,timezone
from pathlib import Path
import json,os,subprocess,threading,time,urllib.request,urllib.error
from android import Device,ROOT,OUTPUT

class Stopped(Exception):pass
class Engine:
 def __init__(self):
  OUTPUT.mkdir(parents=True,exist_ok=True)
  self.lock=threading.RLock();self.worker=None;self.stopped=False;self.paused=False;self.started=None;self.deadline=None
  self.tokens={};self.api_latencies=[];self.run_number=0
  self.scenarios=json.loads((ROOT/'scripts/presentation/scenarios.json').read_text(encoding='utf8'))
  if os.environ.get('DEMO_DATASET')=='DEMO_RICH':
   self.scenarios[2].update(title='Prepared Three-Member Group Workspace',devices='Three members inspect their prepared group and saved preferences',sequential=['Inspect prepared group membership','Verify each member preference set'],parallel=[],expectedUI='Same prepared group on three handsets; no claim of live group creation')
   self.scenarios[4]['title']='AI Discovery & Three Proposals'
  path=OUTPUT/'checkpoint.json'
  self.state=json.loads(path.read_text(encoding='utf-8-sig')) if path.exists() else {'mode':'PRESENTER','status':'IDLE','current':0,'scenes':{},'context':{},'events':[],'devices':[],'targetSeconds':420}
  if self.state['status'] in ['RUNNING','PREPARING']:self.state['status']='PAUSED';self.paused=True
  self.devices=[];self.refresh_devices()
 def refresh_devices(self):
  path=OUTPUT/'devices.json'
  if not path.exists():return
  infos=json.loads(path.read_text(encoding='utf-8-sig'));accounts_path=OUTPUT/'accounts.json'
  if isinstance(infos,dict):infos=[infos] # Read partial one-device checkpoints from Windows PowerShell too.
  self.accounts=json.loads(accounts_path.read_text(encoding='utf-8-sig')) if accounts_path.exists() else []
  old={x['name']:x for x in self.state.get('devices',[])}
  for i,info in enumerate(infos):
   info.update({k:v for k,v in old.get(info['name'],{}).items() if k not in ['serial','index','name','cpu','memoryMB','resolution','fps','android']})
   if i<len(self.accounts):info.update(account=self.accounts[i]['email'],uid=self.accounts[i]['uid'])
  self.devices=[Device(info,self) for info in infos];self.state['devices']=infos
 def save(self):
  with self.lock:
   temp=OUTPUT/'checkpoint.tmp';temp.write_text(json.dumps(self.state,ensure_ascii=False,indent=2),encoding='utf8');os.replace(temp,OUTPUT/'checkpoint.json')
 def flags(self):
  path=OUTPUT/'automation-control.json';temporary=OUTPUT/'automation-control.tmp'
  temporary.write_text(json.dumps({'paused':self.paused,'stopped':self.stopped}),encoding='utf8');os.replace(temporary,path)
 def event(self,device,message,level='INFO'):
  with self.lock:
   event={'at':datetime.now(timezone.utc).isoformat(),'device':device,'message':message,'level':level}
   self.state['events']=(self.state.get('events',[])+[event])[-400:]
   with (OUTPUT/'execution.jsonl').open('a',encoding='utf8')as f:f.write(json.dumps(event,ensure_ascii=False)+'\n')
   self.save()
 def gate(self):
  start=time.monotonic()
  while self.paused and not self.stopped:time.sleep(.15)
  paused=time.monotonic()-start
  if self.deadline:self.deadline+=paused
  if self.stopped:raise Stopped('Automation stopped; backend and in-flight business results retained')
  if self.deadline and time.monotonic()>self.deadline:raise TimeoutError('Scene time budget exceeded; reconcile writes before retry')
  return paused
 def wait(self,predicate,timeout=40,label='business state'):
  until=time.monotonic()+timeout
  while time.monotonic()<until:
   until+=self.gate();value=predicate()
   if value:return value
   time.sleep(.4)
  raise TimeoutError('Timeout: '+label)
 def parallel(self,fn,devices=None):
  chosen=devices if devices is not None else self.devices
  with ThreadPoolExecutor(max_workers=len(chosen) or 1)as pool:
   futures=[pool.submit(fn,i,d)for i,d in enumerate(chosen)]
   # Every result is consumed; one device failure blocks all dependent scenes.
   results=[];failures=[]
   for future in futures:
    try:results.append(future.result())
    except Exception as error:failures.append(error)
   if failures:raise failures[0]
   return results
 def api(self,path,actor=0,method='GET',body=None):
  self.gate();started=time.monotonic()
  headers={'Content-Type':'application/json'}
  if actor is not None:headers['Authorization']='Bearer '+self.token(actor)
  req=urllib.request.Request('http://127.0.0.1:4020/api'+path,headers=headers,method=method,data=None if body is None else json.dumps(body).encode())
  try:
   with urllib.request.urlopen(req,timeout=80)as response:return json.load(response) if response.status!=204 else None
  except urllib.error.HTTPError as error:
   try:code=json.load(error).get('code','API_ERROR')
   except Exception:code='API_ERROR'
   raise RuntimeError('Backend '+str(error.code)+' '+code+' '+method+' '+path)from None
  finally:self.api_latencies.append(round((time.monotonic()-started)*1000))
 def token(self,index):
  if index not in self.tokens:
   account=self.accounts[index]
   body=json.dumps({'email':account['email'],'password':account['password'],'returnSecureToken':True}).encode()
   url='http://127.0.0.1:19420/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator'
   with urllib.request.urlopen(urllib.request.Request(url,data=body,headers={'Content-Type':'application/json'}),timeout=15)as r:session=json.load(r)
   if session['localId']!=account['uid']:raise RuntimeError('Independent identity assertion failed')
   self.tokens[index]=session['idToken']
  return self.tokens[index]
 def data(self,command,id=None):
  self.gate()
  answer=subprocess.check_output(['node','--import','tsx','scripts/presentation/data.mts',command,*([id]if id else [])],cwd=ROOT,stderr=subprocess.PIPE,timeout=130,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
  return json.loads(answer.decode('utf8').strip().splitlines()[-1])
 def capture(self,scene):
  self.parallel(lambda i,d:d.screenshot(scene))
  for d in self.devices:d.info['status']='PASS'
 def detail(self):return self.api('/groups/'+self.state['context']['groupId'])
 def verify_group(self,count=None):
  detail=self.detail();db=self.data('group',detail['group']['id'])
  active=[m for m in db['members']if m.get('status','ACTIVE')=='ACTIVE']
  expected=count if count is not None else len(self.devices)
  assert len(detail['members'])==len(active)==expected,'API/Firestore member count mismatch'
  assert {m['id']for m in detail['members']}=={a['uid']for a in self.accounts[:expected]},'Membership identities differ'
  return detail,db
 def write(self,key,device,label,postcondition,scrolls=20):
  # A retry first reconciles authoritative state. Unknown outcomes never blindly re-dispatch.
  writes=self.state['context'].setdefault('writes',{})
  if postcondition():
   writes[key]='CONFIRMED';self.save();return
  if writes.get(key)=='DISPATCHED':raise RuntimeError('Uncertain UI write '+key+'; inspect authoritative state before explicit recovery')
  self.gate();writes[key]='DISPATCHED';self.save()
  try:device.tap(label,scrolls=scrolls,write=True)
  except Exception:
   # Preserve uncertain outcomes if ADB may already have delivered the tap.
   if not getattr(device,'last_write_dispatched',False):writes.pop(key,None)
   self.save();raise
  self.wait(postcondition,90,'committed '+key);writes[key]='CONFIRMED'
  dispatched=getattr(device,'last_write_at',None)
  if isinstance(dispatched,(int,float)):self.state['context'].setdefault('writeTimings',{})[key]=dispatched
  self.save()
 def prepare(self,kind='CLEAN'):
  self.state['preflightPassed']=False
  self.refresh_devices()
  assert len(self.devices)==3,'Exactly three independent devices are required'
  self.state['status']='PREPARING';self.event('Controller','Preflight '+kind)
  self.state['mode']='PRESENTER'
  health=self.api('/health',None)
  assert health.get('firestore',{}).get('ready'),'Firestore not ready'
  assert all(d.health()for d in self.devices),'ADB device unavailable'
  assert len({a['uid']for a in self.accounts[:len(self.devices)]})==len(self.devices)
  self.state['health']=health
  self.state['context'].setdefault('runId',datetime.now().strftime('%Y%m%d-%H%M%S'))
  self.state['context']['dataMode']=kind
  if kind=='QUICK' and not self.state['context'].get('groupId'):self.seed_quick()
  self.parallel(lambda i,d:d.initial_screen())
  self.state['status']='READY';self.state['preflightPassed']=True;self.state['deviceCountMode']='THREE_DEVICE'
  self.save();self.event('Controller','READY TO PRESENT; Presenter Mode default')
 def seed_quick(self):
  c=self.state['context'];c['seeded']=True
  group=self.api('/groups',0,'POST',{'name':'[SEED] Di Chung '+c['runId'],'cityId':'dalat','tripDate':self.trip_date(),'startHour':8,'endHour':20,'budgetPerPersonVnd':500000,'mode':'DEMO'})
  c['groupId']=group['id']
  for i in range(1,len(self.devices)):self.api('/groups/join',i,'POST',{'code':group['inviteCode']})
  for pid in ['dalat-01','dalat-03','dalat-04','dalat-06']:self.api('/groups/'+group['id']+'/wishlist',0,'POST',{'placeId':pid})
  places=self.api('/places?cityId=dalat');c['places']={p['id']:{'id':p['id'],'name':p['name'],'environment':p['environment']}for p in places};c['wishlistIds']=['dalat-01','dalat-03','dalat-04','dalat-06']
  official=self.api('/groups/'+group['id']+'/plans/generate',0,'POST',{'mode':'demo','placeIds':['dalat-01','dalat-03']})
  for i in range(len(self.devices)//2+1):self.api('/plans/'+official['id']+'/votes',i,'POST',{'choice':'YES'})
  pending=self.api('/groups/'+group['id']+'/plans/generate',0,'POST',{'mode':'demo','placeIds':['dalat-01','dalat-03']})
  c.update(officialPlanId=official['id'],votingPlanId=pending['id'],planIds=[official['id'],pending['id']])
  self.save();self.event('Controller','QUICK: seeded group/wishlist, not live scene evidence')
 def trip_date(self):return (datetime.now(timezone(timedelta(hours=7)))+timedelta(days=1)).date().isoformat()
 def run(self,start=None):
  from scenes import HANDLERS
  if os.environ.get('DEMO_DATASET')=='DEMO_RICH':
   from rich_scenes import HANDLERS
  self.stopped=False;self.started=time.monotonic();self.state['workerStartedAt']=datetime.now(timezone.utc).isoformat()
  if not self.state.get('rehearsalStartedAt'):
   self.state.pop('completedAt',None);self.state.pop('nativeWallSeconds',None)
   self.api_latencies.clear()
   for device in self.devices:device.calls.clear()
   self.state['rehearsalStartedAt']=datetime.now(timezone.utc).isoformat()
   info=OUTPUT/'build-info.json'
   self.state['context']['apkSha256']=json.loads(info.read_text(encoding='utf-8-sig')).get('sha256')if info.exists()else None
  if start is not None:self.state['current']=start
  self.state['status']='RUNNING';self.save()
  try:
   while self.state['current']<len(self.scenarios):
    self.gate();index=self.state['current'];spec=self.scenarios[index];sid=spec['id']
    self.deadline=time.monotonic()+spec['timeoutSeconds'];began=time.monotonic()
    previous=self.state['scenes'].get(sid,{})
    self.state['scenes'][sid]={'status':'RUNNING','title':spec['title'],'attempts':previous.get('attempts',0)+1,'startedAt':datetime.now(timezone.utc).isoformat()}
    self.event('Controller','Scene '+sid+': '+spec['title'])
    HANDLERS[index](self)
    self.capture(sid)
    seeded=self.state['context'].get('seeded')and index in [2,3]
    entry=self.state['scenes'][sid];entry.update(status='SKIPPED'if seeded else'FALLBACK'if index==4 and(self.state['context'].get('realAiStatus')!='REAL_AI_VERIFIED'or self.state['context'].get('aiAlternativesStatus')=='MIXED_SOURCES')else'PASS',elapsedSeconds=round(time.monotonic()-began,2),completedAt=datetime.now(timezone.utc).isoformat())
    if index==4:entry['realAiStatus']=self.state['context'].get('realAiStatus','REAL_AI_BLOCKED')
    if seeded:entry['reason']='Quick seed verified; live creation/contribution not executed'
    self.state['current']=index+1;self.save();self.event('Controller',entry['status']+' '+sid)
    self.deadline=None
    if self.state['mode']=='PRESENTER':break
    remaining=(self.state.get('targetSeconds',420)-self.state.get('executionSeconds',0)-(time.monotonic()-self.started))/max(1,10-self.state['current'])
    scene_slack=max(0,spec.get('expectedSeconds',0)-entry['elapsedSeconds'])
    hold=min(5,spec.get('holdSeconds',5),scene_slack,max(0,remaining))if self.state['current']<10 else 0
    end=time.monotonic()+hold
    while time.monotonic()<end:self.gate();time.sleep(.15)
   self.state['status']='COMPLETE'if self.state['current']==10 else 'READY'
   if self.state['status']=='COMPLETE':self.state['completedAt']=datetime.now(timezone.utc).isoformat()
  except Stopped:
   self.state['status']='STOPPED';self.event('Controller','Automation stopped; no backend or emulator shutdown','WARN')
  except Exception as error:
   message=str(error)or type(error).__name__
   self.state['runtimeErrorCount']=self.state.get('runtimeErrorCount',0)+1
   self.state['status']='FAIL';spec=self.scenarios[self.state['current']]
   self.state['scenes'][spec['id']].update(status='FAIL',error=message,elapsedSeconds=round(time.monotonic()-began,2))
   self.event('Controller',message,'ERROR')
   for d in self.devices:d.diagnostics(spec['id']+'-failure')
  finally:
   self.deadline=None;self.state['lastRunSeconds']=round(time.monotonic()-self.started,2)
   self.state['executionSeconds']=round(self.state.get('executionSeconds',0)+self.state['lastRunSeconds'],2)
   self.save();self.report()
 def report(self):
  statuses=[self.state['scenes'].get(s['id'],{}).get('status','NOT_RUN')for s in self.scenarios]
  operational=len(self.devices)==3 and all(s in ['PASS','FALLBACK']for s in statuses)
  real_ai=self.state['context'].get('realAiStatus','REAL_AI_BLOCKED')
  accepted=operational and real_ai=='REAL_AI_VERIFIED'
  report={'at':datetime.now(timezone.utc).isoformat(),'conclusion':str(len(self.devices))+'-DEVICE DEMO READY'if accepted else'NOT READY','mode':self.state['mode'],'deviceCount':len(self.devices),'scenes':self.state['scenes'],'durationSeconds':self.state.get('lastRunSeconds'),'deviceResponseMs':{d.info['name']:{'count':len(d.calls),'mean':round(sum(d.calls)/len(d.calls))if d.calls else None,'max':max(d.calls)if d.calls else None}for d in self.devices},'backendLatencyMs':{'count':len(self.api_latencies),'mean':round(sum(self.api_latencies)/len(self.api_latencies))if self.api_latencies else None},'context':self.state['context']}
  report['durationSeconds']=self.state.get('executionSeconds')
  report['workflowComplete']=operational
  report['realAiStatus']=real_ai
  report['firebasePerformanceMonitoring']='UNVERIFIED; controller timings are separate measurements'
  report['lastWorkerSeconds']=self.state.get('lastRunSeconds')
  completed=self.state.get('completedAt')if self.state['status']=='COMPLETE'else None
  end=datetime.fromisoformat(completed)if completed else datetime.now(timezone.utc)
  report['wallSeconds']=self.state.get('nativeWallSeconds')if self.state['status']=='COMPLETE'and self.state.get('nativeWallSeconds')is not None else(round((end-datetime.fromisoformat(self.state['rehearsalStartedAt'])).total_seconds(),2)if self.state.get('rehearsalStartedAt')else None)
  report['acceptanceScope']='THREE_DEVICE'if len(self.devices)==3 else'FIVE_DEVICE'
  report['threeDeviceConclusion']='3-DEVICE DEMO READY'if len(self.devices)==3 and accepted else'NOT READY'
  report['fiveDeviceConclusion']=report['conclusion']if len(self.devices)==5 else'OUT_OF_SCOPE'
  report['retryCount']=sum(max(0,s.get('attempts',1)-1)for s in self.state['scenes'].values())
  report['runtimeErrorCount']=self.state.get('runtimeErrorCount',0)
  report['sceneSuccessRate']=statuses.count('PASS')/len(statuses)
  try:
   samples=json.loads((OUTPUT/'metrics.json').read_text(encoding='utf8'))
   since=datetime.fromisoformat(self.state['rehearsalStartedAt']).timestamp()
   samples=[s for s in samples if s['at']>=since]
   report['resources']={'sampleCount':len(samples),'peakCpuPct':max((s['cpuPct']for s in samples if s.get('cpuPct')is not None),default=None),'peakRamUsedMB':max((s['ramUsedMB']for s in samples),default=None)}
  except (OSError,ValueError,KeyError):report['resources']={'sampleCount':0}
  (OUTPUT/'rehearsal-latest.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
  (OUTPUT/('rehearsal-'+self.state['context']['runId']+'.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
  from report import render
  render()
 def control(self,action,payload):
  with self.lock:
   running=self.worker is not None and self.worker.is_alive()
   if action=='pause':
    if self.paused:return
    self.before_pause=self.state['status'];self.paused=True;self.state['status']='PAUSED';self.flags();self.save();return
   if action=='resume':
    if not self.paused:return
    self.paused=False;self.state['status']=getattr(self,'before_pause','READY');self.flags();self.save();return
   if action=='stop':
    self.stopped=True;self.paused=False
    if not running:self.state['status']='STOPPED'
    self.flags();self.event('Controller','Emergency stop requested; a dispatched write may still commit','WARN');return
   if action in ['layout','focus','unpin']:
    count=len(self.devices)or 3
    args=['powershell.exe','-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/presentation/hardware.ps1',{'focus':'Focus','layout':'Layout','unpin':'Unpin'}[action],'-Count',str(count)]
    if action=='focus':args+=['-FocusIndex',str(int(payload.get('index',0)))]
    def arrange():
     try:subprocess.run(args,cwd=ROOT,check=True,timeout=20,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
     except Exception:self.event('Controller','Window arrangement failed; business state retained','WARN')
    threading.Thread(target=arrange,daemon=True).start();return
   if running:raise RuntimeError('Controller is busy; pause or stop first')
   self.stopped=False;self.flags()
   if action=='prepare':
    def fn():
     if not payload.get('environmentPrepared'):
      count=int(payload.get('count',len(self.devices)or 3))
      subprocess.run(['python','scripts/presentation/prepare.py','--count',str(count),'--environment-only'],cwd=ROOT,check=True,timeout=1200,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
     self.refresh_devices();self.prepare(payload.get('dataMode','CLEAN'))
   elif action in ['start','next','retry']:
    if not self.state.get('preflightPassed'):raise RuntimeError('Prepare must pass health, identity setup and device preflight before scene execution')
    if not self.devices or self.state['status'] not in ['READY','FAIL','STOPPED']:raise RuntimeError('Run Prepare and pass preflight first')
    if self.state['current']>=10:raise RuntimeError('Run is complete; reset or select a scene explicitly')
    if action=='retry':self.state['scenes'].get(self.scenarios[min(self.state['current'],9)]['id'],{})['retryRequested']=True
    self.state['mode']=payload.get('mode',self.state['mode']);self.state['targetSeconds']=max(60,min(3600,int(payload.get('targetSeconds',self.state.get('targetSeconds',420)))))
    fn=self.run
   elif action=='select':
    n=int(payload['index']);assert 0<=n<10
    if n>0 and not self.state['context'].get('groupId')and n>2:raise RuntimeError('Selected scene requires a live group or an explicitly seeded Quick checkpoint')
    self.state['current']=n;self.save();return
   elif action=='skip':
    i=self.state['current'];self.state['scenes'][self.scenarios[i]['id']]={'status':'SKIPPED','reason':payload.get('reason','Presenter override')};self.state['current']=min(10,i+1);self.save();return
   elif action=='reset':
    if payload.get('confirmation')!='RESET':raise RuntimeError('Explicit RESET confirmation required')
    fn=self.reset
   else:raise RuntimeError('Unknown control')
   def guarded():
    try:fn()
    except Exception as error:self.state['status']='STOPPED'if self.stopped else'FAIL';self.event('Controller',str(error),'ERROR')
   self.worker=threading.Thread(target=guarded,daemon=True);self.worker.start()
 def reset(self):
  # Save the complete checkpoint BEFORE any UI or state changes. Never dissolve groups.
  self.archive()
  snapshot=self.data('snapshot')
  self.state['status']='RESETTING';self.save()
  self.tokens={};c=self.state['context']
  preview=c.get('previewGroupId')
  context={'runId':datetime.now().strftime('%Y%m%d-%H%M%S-%f'),'dataMode':'CLEAN','resetSnapshot':snapshot}
  if preview:context['previewGroupId']=preview
  self.state.update(current=0,scenes={},context=context,status='RESETTING',mode='PRESENTER',targetSeconds=420,executionSeconds=0,runtimeErrorCount=0)
  self.state.pop('rehearsalStartedAt',None)
  self.state.pop('completedAt',None);self.state.pop('nativeWallSeconds',None)
  def initial_screen(i,d):
   tree=d.initial_screen()
   if d.find('screen-login',tree)is not None:d.info['screen']='login'
   else:d.navigate('home')
  self.parallel(initial_screen);self.state['status']='READY';self.save();self.event('Controller','New clean run; archived checkpoint and database snapshot; ALL groups and plans retained')
 def archive(self):
  import shutil
  folder=OUTPUT/'runs'/self.state['context'].get('runId','before-reset');folder.mkdir(parents=True,exist_ok=True)
  (folder/'checkpoint-before-reset.json').write_text(json.dumps(self.state,ensure_ascii=False,indent=2),encoding='utf8')
  for name in ['rehearsal-latest.json','execution.jsonl','metrics.json','build-info.json']:
   if(OUTPUT/name).exists():shutil.copy2(OUTPUT/name,folder/name)
  report=OUTPUT/'rehearsal-latest.json'
  if report.exists():
   value=json.loads(report.read_text(encoding='utf8'))
   if value.get('context',{}).get('runId')==self.state['context'].get('runId'):shutil.copy2(report,OUTPUT/('rehearsal-'+self.state['context']['runId']+'.json'))
