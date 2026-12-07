"""Loopback-only Demo Studio. No global hotkeys; no provider keys in the dashboard."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
import argparse,copy,ctypes,json,mimetypes,os,secrets,subprocess,threading,time,urllib.parse,urllib.request
from engine import Engine
from android import ROOT,OUTPUT,ADB

class Metrics:
 def __init__(self):self.previous=None
 def read(self):
  class Memory(ctypes.Structure):
   _fields_=[('length',ctypes.c_ulong),('load',ctypes.c_ulong),('total',ctypes.c_ulonglong),('available',ctypes.c_ulonglong),('pageTotal',ctypes.c_ulonglong),('pageAvailable',ctypes.c_ulonglong),('virtualTotal',ctypes.c_ulonglong),('virtualAvailable',ctypes.c_ulonglong),('extended',ctypes.c_ulonglong)]
  value=Memory();value.length=ctypes.sizeof(value);ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(value))
  idle=ctypes.c_ulonglong();kernel=ctypes.c_ulonglong();user=ctypes.c_ulonglong()
  ctypes.windll.kernel32.GetSystemTimes(ctypes.byref(idle),ctypes.byref(kernel),ctypes.byref(user))
  total=kernel.value+user.value;busy=total-idle.value;cpu=None
  if self.previous and total>self.previous[0]:cpu=round(100*(busy-self.previous[1])/(total-self.previous[0]),1)
  self.previous=(total,busy)
  return {'cpuPct':cpu,'ramUsedMB':round((value.total-value.available)/1048576),'ramTotalMB':round(value.total/1048576),'ramAvailableMB':round(value.available/1048576)}

def serve(port=4030):
 engine=Engine();key=secrets.token_hex(24);metrics=Metrics()
 try:history=json.loads((OUTPUT/'metrics.json').read_text(encoding='utf8'))[-3600:]
 except (OSError,ValueError):history=[]
 allowed={'127.0.0.1:'+str(port),'localhost:'+str(port)}
 (OUTPUT/'controller.json').write_text(json.dumps({'port':port,'key':key,'pid':os.getpid()}),encoding='utf8')
 def monitor():
  tick=0
  while True:
   try:
    sample=metrics.read();sample['at']=time.time();engine.state['metrics']=sample
    history.append(sample)
    if len(history)>3600:history.pop(0)
    tick+=1
    if tick%3==1:
     try:
      listing=subprocess.check_output([str(ADB),'devices'],timeout=4,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)).decode('utf8')
      connected={line.split()[0]for line in listing.splitlines()if len(line.split())==2 and line.split()[1]=='device'}
      with engine.lock:
       for device in engine.state.get('devices',[]):device['connection']='ADB_CONNECTED'if device['serial']in connected else'ADB_DISCONNECTED'
     except Exception:
      with engine.lock:
       for device in engine.state.get('devices',[]):device['connection']='UNKNOWN'
    for name,url in [('backend','http://127.0.0.1:4020/api/health'),('auth','http://127.0.0.1:19420/emulator/v1/projects/demo-di-chung-ldplayer/config'),('firestore','http://127.0.0.1:18420/v1/projects/demo-di-chung-ldplayer/databases/(default)/documents/cities?pageSize=1')]:
     try:
      with urllib.request.urlopen(url,timeout=2)as response:engine.state.setdefault('services',{})[name]='PASS'if response.status<400 else'FAIL'
     except Exception:engine.state.setdefault('services',{})[name]='UNAVAILABLE'
    (OUTPUT/'metrics.json').write_text(json.dumps(history),encoding='utf8')
   except Exception:pass
   time.sleep(5)
 threading.Thread(target=monitor,daemon=True).start()
 class Handler(BaseHTTPRequestHandler):
  def log_message(self,*args):pass
  def valid_host(self):return self.headers.get('Host')in allowed
  def send(self,status,content,mime='application/json'):
   body=content if isinstance(content,bytes)else json.dumps(content,ensure_ascii=False).encode('utf8')
   self.send_response(status);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(body)));self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.end_headers();self.wfile.write(body)
  def do_GET(self):
   if not self.valid_host():return self.send(403,{'error':'Loopback host required'})
   path=urllib.parse.urlparse(self.path).path
   if path=='/api/state':
    with engine.lock:state=copy.deepcopy(engine.state)
    state['workerBusy']=engine.worker is not None and engine.worker.is_alive()
    state['scenarioDefinitions']=engine.scenarios;return self.send(200,state)
   if path=='/':
    html=(ROOT/'scripts/presentation/studio/index.html').read_text(encoding='utf8').replace('__CONTROL_KEY__',key)
    return self.send(200,html.encode(),'text/html; charset=utf-8')
   files={'/studio.js':ROOT/'scripts/presentation/studio/studio.js','/studio.css':ROOT/'scripts/presentation/studio/studio.css'}
   if path in files:
    f=files[path];return self.send(200,f.read_bytes(),mimetypes.guess_type(f.name)[0]or'application/octet-stream')
   if path.startswith('/captures/'):
    f=(OUTPUT/path.lstrip('/')).resolve();base=(OUTPUT/'captures').resolve()
    if f.parent==base and f.suffix=='.png'and f.exists():return self.send(200,f.read_bytes(),'image/png')
   return self.send(404,{'error':'Not found'})
  def do_POST(self):
   if not self.valid_host()or self.headers.get('X-Presentation-Control')!=key:return self.send(403,{'error':'Local dashboard control token required'})
   origin=self.headers.get('Origin')
   if origin and origin not in {'http://'+h for h in allowed}:return self.send(403,{'error':'Foreign origin rejected'})
   if self.path!='/api/control':return self.send(404,{'error':'Not found'})
   try:
    length=int(self.headers.get('Content-Length','0'))
    if not 0<length<8192:return self.send(400,{'error':'Invalid body size'})
    data=json.loads(self.rfile.read(length));engine.control(data['action'],data)
    self.send(202,{'accepted':True})
   except Exception as error:self.send(409,{'error':str(error)})
 print('Demo Studio http://127.0.0.1:'+str(port),flush=True)
 ThreadingHTTPServer(('127.0.0.1',port),Handler).serve_forever()

if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--port',type=int,default=4030);args=parser.parse_args();serve(args.port)
