import argparse,json,sys
from prepare import start_controller,browser,control,ready
from android import OUTPUT
parser=argparse.ArgumentParser();parser.add_argument('action',choices=['start','stop','check','reset','dashboard']);args=parser.parse_args()
try:
 if args.action=='dashboard':start_controller();browser()
 elif args.action=='check':
  result=json.loads((OUTPUT/'PREPARE_RESULT.json').read_text(encoding='utf-8-sig'))
  healthy=ready('http://127.0.0.1:4030/api/state',2)and ready('http://127.0.0.1:4020/api/health',2)
  print(json.dumps({'preparation':result,'controllerAndBackendResponding':healthy,'acceptance':'Read rehearsal-latest.json; preparation alone is not rehearsal'}))
  if not healthy or result['status']!='ENVIRONMENT_READY':sys.exit(1)
 elif args.action=='reset':
  if input('Reset only this local presentation run? Type RESET: ').strip()=='RESET':control('reset',confirmation='RESET');print('Reset requested; watch Dashboard for completion')
  else:print('Reset cancelled')
 elif args.action=='start':
  if not ready('http://127.0.0.1:4030/api/state',2):raise RuntimeError('Run PREPARE_PRESENTATION first')
  control('start');browser();print('Scene execution requested; Dashboard reports actual results')
 else:control('stop');print('Automation stop requested. Backend, emulators and data retained; an in-flight write may still complete.')
except Exception as error:print('BLOCKED: '+str(error));sys.exit(1)
