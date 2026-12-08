"""Exercise the actual nested native comment list's older-page control after rehearsal."""
import json,os,sys,time
from pathlib import Path
os.environ['DEMO_DATASET']='DEMO_RICH'
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT/'scripts/presentation'))
from engine import Engine
from android import OUTPUT
e=Engine();assert e.state['status']=='COMPLETE';m=json.loads((ROOT/'artifacts/demo-rich/manifest.json').read_text(encoding='utf8'))
d=e.devices[0];start=time.monotonic();d.navigate('placeDetail',group=m['communityGroupId'],id='dalat-01')
d.tap('Hội thoại về địa điểm',scrolls=40)
clicked=False
for attempt in range(35):
 tree=d.tree();panel=d.find('Hội thoại về địa điểm',tree);assert panel is not None
 left,top,right,bottom=d.bounds(panel);older=d.find('Tin nhắn cũ hơn',tree)
 if older is not None:
  x,y,xx,yy=d.bounds(older)
  if top<=y<yy<=bottom:
   d.command('shell','input','tap',(x+xx)//2,(y+yy)//2);clicked=True;break
 d.command('shell','input','swipe',(left+right)//2,top+25,(left+right)//2,bottom-25,250)
assert clicked,'Older-page button was not exposed in the nested list'
d.wait_text('[DEMO · nhận xét tổng hợp 1]',40)
shot=d.screenshot('ui-review-pagination-second-page')
result={'status':'PASS','nativeOlderControlPressed':True,'oldestFixtureCommentVisible':True,'elapsedSecondsIncludingNativeInspection':round(time.monotonic()-start,2),'screenshot':str(shot.relative_to(ROOT)),'scope':'Native lazy loading; API verification separately proved 20+10 unique comments'}
(ROOT/'artifacts/demo-rich/ui-pagination.json').write_text(json.dumps(result,indent=2),encoding='utf8')
d.navigate('dashboard',group=e.state['context']['groupId']);print(json.dumps(result),flush=True)
