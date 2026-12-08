"""Re-read actual native-run audit evidence under the user's two-feature acceptance criterion."""
import json,os,sys,shutil
from pathlib import Path
os.environ['DEMO_DATASET']='DEMO_RICH'
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT/'scripts/presentation'))
from engine import Engine
from android import OUTPUT
from rich_scenes import verify_ai_features
e=Engine();assert e.state['status']=='COMPLETE'
before=OUTPUT/'acceptance-policy-before.json'
if not before.exists():shutil.copy2(OUTPUT/'rehearsal-latest.json',before)
e.state['nativeWallSeconds']=json.loads(before.read_text(encoding='utf8'))['wallSeconds']
verify_ai_features(e)
assert e.state['context']['officialPlanId']==e.state['context']['aiFeatureVerification']['selectedPlanId']
e.state['scenes']['05']['status']='FALLBACK'if e.state['context']['aiAlternativesStatus']=='MIXED_SOURCES'else'PASS'
e.state['scenes']['05']['realAiStatus']=e.state['context']['realAiStatus'];e.save();e.report()
print(json.dumps(e.state['context']['aiFeatureVerification']),flush=True)
