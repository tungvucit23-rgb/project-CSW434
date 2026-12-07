"""Provision a shared local demonstration and discover every serial, with explicit resource gates."""
import argparse,ctypes,hashlib,json,os,shutil,subprocess,sys,time,urllib.request
from contextlib import contextmanager
from pathlib import Path
from android import ROOT,OUTPUT,ADB,APP
from controller import Metrics

@contextmanager
def preparation_lock():
 import msvcrt
 OUTPUT.mkdir(parents=True,exist_ok=True)
 with (OUTPUT/'prepare.lock').open('a+b')as handle:
  if handle.tell()==0:handle.write(b'0');handle.flush()
  handle.seek(0)
  try:msvcrt.locking(handle.fileno(),msvcrt.LK_NBLCK,1)
  except OSError:raise RuntimeError('Another Prepare is already running; use its Pause/Stop controls and wait for completion')from None
  try:yield
  finally:handle.seek(0);msvcrt.locking(handle.fileno(),msvcrt.LK_UNLCK,1)

def ready(url,timeout=20):
 until=time.monotonic()+timeout
 while time.monotonic()<until:
  try:
   with urllib.request.urlopen(url,timeout=2)as r:
    if r.status==200:return True
  except Exception:pass
  time.sleep(.4)
 return False
def control(action,**extra):
 meta=json.loads((OUTPUT/'controller.json').read_text(encoding='utf-8-sig'))
 data=json.dumps({'action':action,**extra}).encode()
 with urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:'+str(meta['port'])+'/api/control',data=data,headers={'Content-Type':'application/json','X-Presentation-Control':meta['key']}),timeout=15)as r:return json.load(r)
def start_controller():
 if not ready('http://127.0.0.1:4030/api/state',2):
  out=(OUTPUT/'controller.log').open('a',encoding='utf8')
  subprocess.Popen([sys.executable,str(ROOT/'scripts/presentation/controller.py')],cwd=ROOT,stdout=out,stderr=out,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)|getattr(subprocess,'CREATE_NEW_PROCESS_GROUP',0));out.close()
 if not ready('http://127.0.0.1:4030/api/state',15):raise RuntimeError('Controller failed; inspect controller.log')
def browser():
 candidates=[Path(os.environ.get('PROGRAMFILES(X86)','C:/Program Files (x86)'))/'Microsoft/Edge/Application/msedge.exe',Path(os.environ.get('PROGRAMFILES','C:/Program Files'))/'Microsoft/Edge/Application/msedge.exe']
 edge=next((p for p in candidates if p.exists()),None)
 if edge:
  hardware=json.loads((OUTPUT/'hardware.json').read_text(encoding='utf-8-sig'))if(OUTPUT/'hardware.json').exists()else{}
  displays=hardware.get('displays',[]);second=next((d for d in displays if not d['primary']),None)
  screen=second or next((d for d in displays if d['primary']),{'x':0,'y':0,'width':1920,'height':1040})
  compact=not bool(second);height=230 if compact else screen['height']
  ctypes.windll.user32.SetProcessDPIAware()
  scale=ctypes.windll.user32.GetDpiForSystem()/96
  # Edge command-line geometry uses device-independent pixels; hardware.json uses physical pixels.
  size=','.join(str(round(v/scale))for v in [screen['width'],height])
  position=','.join(str(round(v/scale))for v in [screen['x'],screen['y']])
  # Close only the local Demo Studio frame, then open its isolated browser profile.
  # Existing Edge app frames can retain an old URL, size and scroll position.
  subprocess.run(['powershell.exe','-NoProfile','-ExecutionPolicy','Bypass','-File',str(ROOT/'scripts/presentation/hardware.ps1'),'CloseDashboard'],cwd=ROOT,timeout=10,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
  subprocess.Popen([str(edge),'--user-data-dir='+str(OUTPUT/'studio-browser'),'--no-first-run','--no-default-browser-check','--app=http://127.0.0.1:4030'+('/?compact=1'if compact else''),'--window-size='+size,'--window-position='+position],stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)|getattr(subprocess,'CREATE_NEW_PROCESS_GROUP',0))
  # Edge may reuse an existing app window and ignore new command-line geometry.
  time.sleep(2)
  infos=json.loads((OUTPUT/'devices.json').read_text(encoding='utf-8-sig'))if(OUTPUT/'devices.json').exists()else[]
  if len(infos)in [3,5]:subprocess.run(['powershell.exe','-NoProfile','-ExecutionPolicy','Bypass','-File',str(ROOT/'scripts/presentation/hardware.ps1'),'Layout','-Count',str(len(infos))],cwd=ROOT,timeout=15,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
  subprocess.run(['powershell.exe','-NoProfile','-ExecutionPolicy','Bypass','-File',str(ROOT/'scripts/presentation/hardware.ps1'),'Dashboard'],cwd=ROOT,timeout=15,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 else:os.startfile('http://127.0.0.1:4030')
def environment(count):
 with preparation_lock():return _environment(count)

def apk_matches(serial,package,file):
 """Verify the installed APK itself, avoiding unnecessary reinstall/termination of logged-in clients."""
 def read(*args):return subprocess.check_output([str(ADB),'-s',serial,*args],stderr=subprocess.PIPE,timeout=12,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)).decode('utf8').strip()
 try:
  paths=read('shell','pm','path',package).splitlines()
  path=next((p[len('package:'):]for p in paths if p.startswith('package:')and p.endswith('/base.apk')),None)
  if not path:return False
  digest=read('shell','sha256sum',path).split()[0]
  return digest==hashlib.sha256(file.read_bytes()).hexdigest()
 except (subprocess.SubprocessError,IndexError):return False

def _environment(count):
 OUTPUT.mkdir(parents=True,exist_ok=True);started=time.monotonic()
 def run(*args,timeout=300,env=None):
  flag=OUTPUT/'automation-control.json'
  while flag.exists():
   control_state=json.loads(flag.read_text(encoding='utf-8-sig'))
   if control_state.get('stopped'):raise RuntimeError('Preparation stopped; already dispatched operations and local data retained')
   if not control_state.get('paused'):break
   time.sleep(.2)
  with (OUTPUT/'prepare.log').open('a',encoding='utf8')as log:
   result=subprocess.run([str(x)for x in args],cwd=ROOT,stdout=log,stderr=log,timeout=timeout,env=env,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
   if result.returncode:raise RuntimeError('Preparation step failed: '+Path(str(args[0])).name+'; inspect prepare.log')
 def hardware(action):run('powershell.exe','-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/presentation/hardware.ps1',action,'-Count',str(count),timeout=1000)
 hardware('Audit')
 memory=Metrics().read();listing=subprocess.check_output([str(ADB),'devices'],creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)).decode('utf8')
 config=OUTPUT/'devices.json';existing=json.loads(config.read_text(encoding='utf-8-sig'))if config.exists()else[]
 connected=sum(1 for d in existing[:count]if d['serial']+'\tdevice'in listing)
 # This gate measures additional launches, never shuts down unrelated applications to obtain RAM.
 # Three-device mode reduces pixels/FPS, while retaining at least 1 GB guest RAM.
 # The 768 MB experiment had unstable Android services and is not an accepted profile.
 per_guest=850
 service_reserve=500 if count==3 else 750
 minimum=max(700,(count-connected)*per_guest+(0 if ready('http://127.0.0.1:4020/api/health',1)else service_reserve))
 if count==5 and connected<count:minimum=max(minimum,(count-connected)*1100+750)
 memory_deadline=time.monotonic()+60
 while memory['ramAvailableMB']<minimum and time.monotonic()<memory_deadline:
  time.sleep(1);memory=Metrics().read()
 if memory['ramAvailableMB']<minimum:
  raise RuntimeError('NOT READY: '+str(memory['ramAvailableMB'])+' MB free; need about '+str(minimum)+' MB before '+str(count)+'-device preparation. Close unused IDE/Java tools, then retry. No instances or data were deleted.')
 source=ROOT/'apps/mobile/android/app/build/outputs/apk/release/app-release.apk'
 helper=OUTPUT/'helper/DiChung-Unicode-Helper.apk'
 if not source.exists():raise RuntimeError('Build the presentation release APK first')
 build=OUTPUT/'build-info.json'
 if not build.exists():raise RuntimeError('Run scripts/presentation/build-apk.ps1 to fingerprint a presentation-enabled APK')
 info=json.loads(build.read_text(encoding='utf-8-sig'))
 if info.get('fingerprintVersion')!=2:raise RuntimeError('Rebuild the presentation APK with build-apk.ps1 to fingerprint all mobile source files')
 if hashlib.sha256(source.read_bytes()).hexdigest()!=info['sha256']:raise RuntimeError('APK differs from presentation build fingerprint')
 for file,digest in info['sourceHashes'].items():
  if hashlib.sha256((ROOT/file).read_bytes()).hexdigest()!=digest:raise RuntimeError('Presentation source changed; rebuild APK before preparing devices')
 if not helper.exists():run(sys.executable,'scripts/presentation/build-helper.py')
 target=OUTPUT/'DiChung-Presentation.apk';shutil.copy2(source,target)
 sha=hashlib.sha256(target.read_bytes()).hexdigest()
 env={**os.environ,'JAVA_TOOL_OPTIONS':os.environ.get('DEMO_JAVA_OPTS','-Xms128m -Xmx512m')}
 run('node','scripts/demo/launch.mjs','services',env=env,timeout=400)
 run('node','--import','tsx','scripts/presentation/data.mts','seed')
 hardware('Provision');hardware('Launch');hardware('Layout')
 devices=json.loads((OUTPUT/'devices.json').read_text(encoding='utf-8-sig'))
 if len(devices)!=count or len({d['serial']for d in devices})!=count:raise RuntimeError('Exact device count/unique serials required')
 for d in devices:
  serial=d['serial'];marker=OUTPUT/('installed-'+str(d['index'])+'.json')
  installed=json.loads(marker.read_text())if marker.exists()else{}
  # A boot property or a registered Binder service does not prove PackageManager responds.
  # First boot may still be compiling system apps. Wait without repeatedly dispatching installs.
  responsive_until=time.monotonic()+120
  while True:
   try:
    packages=subprocess.check_output([str(ADB),'-s',serial,'shell','pm','list','packages',APP],stderr=subprocess.PIPE,timeout=10,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0));break
   except (subprocess.TimeoutExpired,subprocess.CalledProcessError):
    if time.monotonic()>responsive_until:raise RuntimeError(d['name']+' PackageManager unresponsive; recover only this instance before retrying Prepare')from None
    time.sleep(2)
  if not apk_matches(serial,APP,target):
   run(ADB,'-s',serial,'install','--no-streaming','-r',target,timeout=180)
  marker.write_text(json.dumps({'sha256':sha}),encoding='utf8')
  if not apk_matches(serial,'vn.dichung.presentation.helper',helper):run(ADB,'-s',serial,'install','--no-streaming','-r',helper,timeout=90)
  run(ADB,'-s',serial,'shell','am','start','-W','-n',APP+'/.MainActivity')
 hardware('Layout')
 result={'status':'ENVIRONMENT_READY','requestedDevices':count,'deviceMode':'FIVE_DEVICE'if count==5 else'THREE_DEVICE','startupSeconds':round(time.monotonic()-started,2),'apkSha256':sha,'apkBytes':target.stat().st_size,'services':'Shared local Express / Auth / Firestore','devices':devices,'rehearsal':'NOT_RUN'}
 (OUTPUT/'PREPARE_RESULT.json').write_text(json.dumps(result,indent=2),encoding='utf8');print(json.dumps(result),flush=True)
 return result
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--count',type=int,choices=[3,5],default=3);parser.add_argument('--environment-only',action='store_true');parser.add_argument('--data-mode',choices=['CLEAN','QUICK'],default='CLEAN');parser.add_argument('--no-browser',action='store_true');args=parser.parse_args()
 try:
  if not args.environment_only:(OUTPUT/'automation-control.json').write_text('{"paused":false,"stopped":false}',encoding='utf8')
  environment(args.count)
  if not args.environment_only:
   start_controller();control('prepare',environmentPrepared=True,dataMode=args.data_mode)
   if not args.no_browser:browser()
 except Exception as error:
  OUTPUT.mkdir(parents=True,exist_ok=True)
  failure={'status':'NOT_READY','requestedDevices':args.count,'reason':str(error),'rehearsal':'NOT_RUN'}
  (OUTPUT/'PREPARE_RESULT.json').write_text(json.dumps(failure,indent=2),encoding='utf8');print(json.dumps(failure),flush=True);sys.exit(1)
