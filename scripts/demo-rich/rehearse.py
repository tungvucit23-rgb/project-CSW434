"""Run the same ten native scenes against opt-in rich fixtures, preserving baseline checkpoints."""
import json,os,sys
from datetime import datetime
from pathlib import Path
os.environ['DEMO_DATASET']='DEMO_RICH'
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts/presentation'))
from engine import Engine
from android import OUTPUT

if __name__=='__main__':
 e=Engine()
 if e.state.get('scenes'):raise RuntimeError('Existing rich rehearsal checkpoint retained; reconcile before a new run')
 e.state['context']={'runId':'rich-'+datetime.now().strftime('%Y%m%d-%H%M%S'),'dataset':'DEMO_RICH'}
 e.prepare('CLEAN');e.state['mode']='AUTO';e.state['targetSeconds']=450;e.save();e.run()
 print(json.dumps({'status':e.state['status'],'scenes':e.state['scenes'],'context':e.state['context']},ensure_ascii=True),flush=True)
 sys.exit(0 if e.state['status']=='COMPLETE'else 1)
