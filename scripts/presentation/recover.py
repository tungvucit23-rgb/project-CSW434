"""Recover one named presentation guest without resetting backend state or retrying business writes."""
import argparse,json,subprocess,sys,time
from pathlib import Path
from android import ADB,APP,OUTPUT,Device
from prepare import preparation_lock,apk_matches

LD=ADB.with_name('ldconsole.exe')
NAMES=['DiChung-01-Owner','DiChung-02-Member-A','DiChung-03-Member-B','DiChung-04-Member-C','DiChung-05-Member-D']
def call(*args,timeout=20):
 result=subprocess.run([str(a)for a in args],capture_output=True,timeout=timeout,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 if result.returncode:raise RuntimeError('Recovery command failed: '+str(args[0])+' '+str(args[1:4])+'; exit '+str(result.returncode)+'; '+(result.stdout+result.stderr).decode('utf8',errors='replace')[:600])
 return result.stdout.decode('utf8',errors='replace').strip()
def instance(index):
 return next((row.split(',')for row in call(LD,'list2').splitlines()if row.startswith(str(index)+',')),None)
def recover(index):
 with preparation_lock():
  row=instance(index)
  if not row or row[1]not in NAMES:raise RuntimeError('Refusing recovery of an unrelated LDPlayer instance')
  checkpoint=OUTPUT/'checkpoint.json'
  if checkpoint.exists()and json.loads(checkpoint.read_text(encoding='utf-8-sig')).get('status')in ['RUNNING','PREPARING']:raise RuntimeError('Stop automation before recovering a guest; dispatched writes may still commit')
  print('Recovering only '+row[1]+'; persisted business data retained',flush=True)
  try:
   serial=call(LD,'adb','--index',index,'--command','get-serialno',timeout=8)
   crash=call(ADB,'-s',serial,'logcat','-d','-b','crash',timeout=10)
   (OUTPUT/'diagnostics').mkdir(exist_ok=True)
   (OUTPUT/'diagnostics'/('recovery-'+str(index)+'-crash.txt')).write_text(crash,encoding='utf8')
  except Exception:pass
  call(LD,'quit','--index',index)
  until=time.monotonic()+40
  while instance(index)[5]!='-1':
   if time.monotonic()>until:raise RuntimeError('Guest did not stop; refusing live configuration change')
   time.sleep(1)
  config=ADB.parent/'vms/config'/('leidian'+str(index)+'.config')
  (OUTPUT/('before-recovery-config-'+str(index)+'.json')).write_bytes(config.read_bytes())
  call(LD,'modify','--index',index,'--cpu',2,'--memory',1024,'--resolution','480,854,160')
  call(LD,'launch','--index',index)
  print('Waiting for responsive PackageManager',flush=True)
  until=time.monotonic()+240;stable=0;serial=None
  while time.monotonic()<until:
   time.sleep(2)
   try:
    serial=call(LD,'adb','--index',index,'--command','get-serialno',timeout=6)
    if not serial.startswith(('emulator-','127.0.0.1:')):continue
    responsive='package:android'in call(ADB,'-s',serial,'shell','pm','list','packages','android',timeout=8)
    stable=stable+1 if responsive else 0
    if stable>=2:break
   except (RuntimeError,subprocess.TimeoutExpired):stable=0
  else:raise RuntimeError('Recovered guest PackageManager did not become responsive')
  apk=OUTPUT/'DiChung-Presentation.apk';helper=OUTPUT/'helper/DiChung-Unicode-Helper.apk'
  for file in [apk,helper]:
   package=APP if file==apk else 'vn.dichung.presentation.helper'
   if apk_matches(serial,package,file):continue
   print('Installing '+file.name,flush=True)
   output=call(ADB,'-s',serial,'install','--no-streaming','-r',file,timeout=180)
   if 'Success'not in output:raise RuntimeError('Android did not confirm APK installation')
  for port in [4020,19420]:call(ADB,'-s',serial,'reverse','tcp:'+str(port),'tcp:'+str(port))
  call(ADB,'-s',serial,'shell','am','start','-W','-n',APP+'/.MainActivity',timeout=40)
  result={'status':'GUEST_RECOVERED','index':index,'name':row[1],'serial':serial,'businessWritesRetried':False,'rehearsal':'NOT_RUN'}
  (OUTPUT/('recovery-'+str(index)+'.json')).write_text(json.dumps(result,indent=2),encoding='utf8')
  print(json.dumps(result),flush=True)
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--index',type=int,required=True);args=parser.parse_args()
 try:recover(args.index)
 except Exception as error:print('RECOVERY_FAILED: '+str(error),flush=True);sys.exit(1)
