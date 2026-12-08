"""Per-device ADB/UI Automator driver. Selectors are inspected; coordinates come from current bounds."""
from pathlib import Path
import base64,hashlib,json,os,re,subprocess,time,urllib.parse,xml.etree.ElementTree as ET

ROOT=Path(__file__).resolve().parents[2]
OUTPUT=ROOT/('artifacts/demo-rich/presentation' if os.environ.get('DEMO_DATASET')=='DEMO_RICH' else 'artifacts/demo-presentation')
ADB=Path(os.environ.get('LDPLAYER_HOME','C:/LDPlayer/LDPlayer9'))/'adb.exe'
APP='vn.dichung.travel'
class Device:
 def __init__(self,info,owner=None):
  self.info=info;self.serial=info['serial'];self.owner=owner;self.last_tree=None;self.calls=[]
 def command(self,*args,timeout=25,read=False):
  if self.owner and not read:self.owner.gate()
  started=time.monotonic()
  try:
   return subprocess.check_output([str(ADB),'-s',self.serial,*map(str,args)],stderr=subprocess.STDOUT,timeout=timeout,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
  finally:self.calls.append(round((time.monotonic()-started)*1000))
 def note(self,action):
  self.info['action']=action;self.info['status']='RUNNING'
  if self.owner:self.owner.event(self.info['name'],action)
 def launch(self):
  self.note('Launch application');self.command('shell','am','start','-W','-n',APP+'/.MainActivity')
 def initial_screen(self,timeout=70):
  self.launch();tree=self.tree()
  text=' '.join(n.get('text','')for n in tree.iter('node'))
  if "System UI isn't responding"in text and self.find('Wait',tree)is not None:
   self.note('Android System UI dialog: choose Wait once; preserve application state')
   self.tap('Wait',scrolls=0)
  return self.wait(lambda t:any(n.get('resource-id','').startswith('screen-')for n in t.iter('node'))or self.find('Find My Perfect Trip',t)is not None,timeout,'native initial screen')
 def stop_app(self):self.command('shell','am','force-stop',APP)
 def health(self):
  if self.command('get-state',timeout=5,read=True).strip()!=b'device':return False
  return b'Service package: found'in self.command('shell','service','check','package',timeout=6,read=True)
 def tree(self):
  for attempt in range(3):
   try:
    dumped=self.command('shell','uiautomator','dump','--compressed','/sdcard/presentation.xml',timeout=18,read=True)
    if b'dumped to:'not in dumped:raise subprocess.SubprocessError('UI dump was not refreshed; refusing stale selector coordinates')
    raw=self.command('shell','cat','/sdcard/presentation.xml',read=True)
    tree=ET.fromstring(raw);self.last_tree=tree
    return tree
   except (ET.ParseError,subprocess.SubprocessError):
    if attempt==2:raise
    time.sleep(.35)
 def texts(self):
  return ' '.join((n.get('text','')+' '+n.get('content-desc','')) for n in self.tree().iter('node'))
 def bounds(self,node):return tuple(map(int,re.findall(r'-?\d+',node.get('bounds',''))))
 def size(self,tree=None):
  tree=tree if tree is not None else self.tree()
  bounds=[self.bounds(n) for n in tree.iter('node')]
  return max(b[2] for b in bounds if len(b)==4),max(b[3] for b in bounds if len(b)==4)
 def find(self,label,tree=None,contains=False):
  tree=tree if tree is not None else self.tree()
  for attribute in ['resource-id','content-desc','text']:
   for n in tree.iter('node'):
    value=n.get(attribute,'')
    if value==label or value.endswith(':id/'+label) or (contains and label in value):
     b=self.bounds(n)
     if len(b)==4 and b[2]>b[0] and b[3]>b[1]:return n
  return None
 def wait(self,predicate,timeout=40,label='UI state'):
  deadline=time.monotonic()+timeout
  while time.monotonic()<deadline:
   if self.owner:deadline+=self.owner.gate()
   tree=self.tree()
   if predicate(tree):return tree
   time.sleep(.3)
  raise RuntimeError(self.info['name']+': timeout waiting for '+label)
 def wait_text(self,label,timeout=40,contains=True):
  return self.wait(lambda tree:self.find(label,tree,contains) is not None,timeout,label)
 def swipe(self,direction='down'):
  w,h=self.size(self.last_tree)
  top=int(h*.28);bottom=int(h*.78)
  # Scroll the native margin, outside map WebViews that consume center-screen gestures.
  x=max(5,int(w*.02))
  scrolls=[self.bounds(n)for n in self.last_tree.iter('node')if n.get('scrollable')=='true'and n.get('class')=='android.widget.ScrollView']if self.last_tree is not None else[]
  if scrolls:
   left,y,right,yy=max(scrolls,key=lambda b:(b[2]-b[0])*(b[3]-b[1]))
   x=left+min(8,max(2,(right-left)//30));top=y+int((yy-y)*.2);bottom=y+int((yy-y)*.8)
  self.command('shell','input','swipe',x,bottom if direction=='down' else top,x,top if direction=='down' else bottom,280)
 def tap(self,label,scrolls=18,contains=False,write=False):
  self.last_write_dispatched=False
  self.note(('UI write: ' if write else 'Tap: ')+label)
  previous=None;unchanged=0;direction='down'
  for attempt in range(scrolls+1):
   tree=self.tree();node=self.find(label,tree,contains)
   if node is not None:
    x,y,xx,yy=self.bounds(node);w,h=self.size(tree)
    # A partly clipped button is scrolled into view, never tapped through the bottom navigation.
    has_nav=any(n.get('content-desc')=='Chuyến đi của tôi' for n in tree.iter('node'))
    bottom=h-int(h*.095) if has_nav and label not in ['Tổng quan','Chuyến đi của tôi','Khám phá địa điểm','Lịch trình chung','Thời tiết & radar'] else h-20
    if 24<y<yy<=bottom and node.get('enabled','true')=='true':
     self.last_write_dispatched=write
     if write:self.last_write_at=time.monotonic()
     self.command('shell','input','tap',(x+xx)//2,(y+yy)//2)
     return
    if yy>bottom:
     direction='down';unchanged=0;previous=None
    elif y<=24:
     direction='up';unchanged=0;previous=None
   signature=hashlib.sha256(ET.tostring(tree)).hexdigest()
   unchanged=unchanged+1 if signature==previous else 0;previous=signature
   if unchanged>=3:
    if direction=='up':break
    direction='up';unchanged=0;previous=None
   if attempt<scrolls:self.swipe(direction)
  raise RuntimeError(self.info['name']+': missing/enabled UI selector '+label)
 def input(self,label,value,scrolls=18):
  self.tap('input-'+label,scrolls=scrolls)
  self.note('Enter text: '+label) # Values, passwords and tokens never enter logs.
  encoded=base64.b64encode(value.encode('utf8')).decode('ascii')
  answer=self.command('shell','am','instrument','-w','-e','text64',encoded,'vn.dichung.presentation.helper/.UnicodeInput')
  if b'TEXT_SET' not in answer:raise RuntimeError('Unicode UI input failed for '+label)
  self.hide_keyboard()
  if label not in ['Mật khẩu','Mật khẩu hiện tại','Mật khẩu mới','Nhập lại mật khẩu mới']:
   self.wait(lambda tree:any(n.get('text')==value for n in tree.iter('node')),12,'entered '+label)
 def hide_keyboard(self):
  raw=self.command('shell','dumpsys','input_method',read=True)
  if b'mInputShown=true' in raw or b'mIsInputViewShown=true' in raw:self.command('shell','input','keyevent','4')
 def navigate(self,route,group=None,id=None):
  self.note('Navigate: '+route)
  query=urllib.parse.urlencode({k:v for k,v in {'group':group,'id':id,'nonce':str(time.time_ns())}.items() if v is not None})
  url='dichung-demo://screen/'+route+'?'+query
  # Quote for Android's remote shell; no user-provided shell fragments are interpolated.
  self.command('shell','am','start','-W','-a','android.intent.action.VIEW','-d',"'"+url+"'",'-p',APP)
  # RN Modal has a separate accessibility window: the underlying SafeArea testID is hidden.
  # The map also contains a "Find My Perfect Trip" button. Only this close control
  # proves the separate modal window is actually ready before scrolling it.
  landmark='Đóng gợi ý'if route=='recommendations'else'screen-'+route
  self.wait(lambda tree:self.find(landmark,tree) is not None,35,'screen '+route)
  self.info['screen']=route
 def screenshot(self,name):
  folder=OUTPUT/'captures';folder.mkdir(parents=True,exist_ok=True)
  safe=re.sub(r'[^A-Za-z0-9_-]','_',self.info['name'])
  run=self.owner.state.get('context',{}).get('runId')if self.owner else None
  prefix=re.sub(r'[^A-Za-z0-9_-]','_',run)+'-'if run else''
  path=folder/(prefix+name+'-'+safe+'.png')
  self.command('shell','screencap','-p','/sdcard/presentation.png',read=True)
  self.command('pull','/sdcard/presentation.png',path,read=True)
  self.info['screenshot']='captures/'+path.name
  return path
 def diagnostics(self,name):
  folder=OUTPUT/'diagnostics';folder.mkdir(parents=True,exist_ok=True)
  try:self.screenshot(name)
  except Exception:pass
  try:(folder/(name+'-'+self.serial.replace(':','_')+'.xml')).write_bytes(ET.tostring(self.tree()))
  except Exception:pass
  try:(folder/(name+'-'+self.serial.replace(':','_')+'-crash.txt')).write_bytes(self.command('logcat','-d','-b','crash',read=True))
  except Exception:pass
