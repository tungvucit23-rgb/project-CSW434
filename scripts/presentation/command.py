import argparse,json,sys,urllib.request
from prepare import start_controller,browser,control,ready
from android import OUTPUT,Device
parser=argparse.ArgumentParser();parser.add_argument('action',choices=['start','stop','check','reset','dashboard']);args=parser.parse_args()
try:
 if args.action=='dashboard':start_controller();browser()
 elif args.action=='check':
  result=json.loads((OUTPUT/'PREPARE_RESULT.json').read_text(encoding='utf-8-sig'))
  with urllib.request.urlopen('http://127.0.0.1:4030/api/state',timeout=4)as r:state=json.load(r)
  with urllib.request.urlopen('http://127.0.0.1:4020/api/health',timeout=4)as r:health=json.load(r)
  devices=state.get('devices',[])
  adb=[{'serial':d['serial'],'uid':d.get('uid'),'responsive':Device(d).health()}for d in devices]
  healthy=len(adb)==3 and all(d['responsive']for d in adb)and health.get('firestore',{}).get('ready')and ready('http://127.0.0.1:19420/emulator/v1/projects/demo-di-chung-ldplayer/config',2)
  print(json.dumps({'healthy':bool(healthy),'adb':adb,'firebase':health.get('firestore'),'controllerStatus':state['status'],'acceptance':'Read DEMO_REHEARSAL_REPORT.md; health alone is not rehearsal'}))
  if not healthy or result['status']!='ENVIRONMENT_READY':sys.exit(1)
 elif args.action=='reset':
  if input('Reset only this local presentation run? Type RESET: ').strip()=='RESET':control('reset',confirmation='RESET');print('Reset requested; watch Dashboard for completion')
  else:print('Reset cancelled')
 elif args.action=='start':
  if not ready('http://127.0.0.1:4030/api/state',2):raise RuntimeError('Run PREPARE_PRESENTATION first')
  control('start');browser();print('Scene execution requested; Dashboard reports actual results')
 else:control('stop');print('Automation stop requested. Backend, emulators and data retained; an in-flight write may still complete.')
except Exception as error:print('BLOCKED: '+str(error));sys.exit(1)
