"""Explicit safe next-run preparation: export/archive, new fixtures, no copied ballots or plans."""
import argparse,json,os,subprocess,sys,time
from pathlib import Path
os.environ['DEMO_DATASET']='DEMO_RICH'
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT/'scripts/presentation'))
from engine import Engine
from prepare import preparation_lock
parser=argparse.ArgumentParser();parser.add_argument('--dry-run',action='store_true');args=parser.parse_args()
with preparation_lock():
 e=Engine();assert e.state['status']=='COMPLETE','Retain and reconcile an unfinished checkpoint first'
 detail,db=e.verify_group();assert len(detail['members'])==3
 if args.dry_run:
  print(json.dumps({'status':'PASS','dryRun':True,'sourceGroupId':detail['group']['id'],'members':3,'actions':['export rich Auth/Firestore','archive completed checkpoint','prepare fresh three-member group with eleven wishlist entries','retain all prior groups and all votes','do not copy plans or ballots']}));sys.exit(0)
 e.data('snapshot');e.archive()
 subprocess.run(['node','--import','tsx','scripts/demo-rich/new-scenario.mts','--run-key=presenter-'+str(time.time_ns())],cwd=ROOT,check=True,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 e.state={'mode':'PRESENTER','status':'IDLE','current':0,'scenes':{},'context':{},'events':[],'devices':e.state['devices'],'targetSeconds':450}
 e.save();print('Fresh DEMO_RICH fixture prepared; previous data and checkpoint retained. Run scripts/demo-rich/rehearse.py or the rich controller.')
