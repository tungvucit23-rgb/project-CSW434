"""Capture actual LDPlayer views after native acceptance; no UI image construction or retouching."""
import hashlib,json,os,shutil,sys
from pathlib import Path
os.environ['DEMO_DATASET']='DEMO_RICH'
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT/'scripts/presentation'))
from engine import Engine
from android import OUTPUT
e=Engine();c=e.state['context'];assert e.state['status']=='COMPLETE'
R=ROOT/'docs/report';backup=ROOT/'artifacts/demo-rich/backup-f2f3a3c/report'
if not backup.exists():shutil.copytree(R,backup,ignore=shutil.ignore_patterns('output','__pycache__'))
manifest=json.loads((R/'capture_manifest.json').read_text(encoding='utf8'));records=[]
m=json.loads((ROOT/'artifacts/demo-rich/manifest.json').read_text(encoding='utf8'))
gid=c['groupId'];pid=c['officialPlanId']
def capture(file,route,actor=0,group=gid,id=None,label=None):
 d=e.devices[actor];d.navigate(route,group=group,id=id)
 path=d.screenshot('report-'+Path(file).stem)
 shutil.copy2(path,R/'assets/screenshots'/file)
 item={'file':file,'route':route,'label':label or route,'device':'LDPlayer 9 / '+d.serial,'apk':'1.0.0 (1)','apkSha256':c['apkSha256'],'method':'ADB screencap; native UI navigation','status':'Captured from native APK; visual review pending','review':'PENDING','sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'phase':'DEMO_RICH','runId':c['runId'],'source':str(path.relative_to(ROOT))}
 records.append(item);return d
capture('11_home.png','home',label='Home overview')
capture('39_placeDetail.png','placeDetail',group=m['communityGroupId'],id='dalat-01',label='Destination details and provenance')
d=e.devices[0];d.tap('Đánh giá & bình luận',scrolls=30)
path=d.screenshot('report-41_reviews');shutil.copy2(path,R/'assets/screenshots/41_reviews.png')
records.append({**records[-1],'file':'41_reviews.png','label':'Private DEMO community ratings and reviews','sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'source':str(path.relative_to(ROOT))})
capture('01_dashboard.png','dashboard',label='Group dashboard')
capture('05_wishlist.png','wishlist',label='Fourteen-destination collaborative wishlist')
d=capture('42_discussion.png','placeDetail',actor=1,id=m['liveAdditions'][1]['placeId'],label='Group discussion with DEMO and live contributions')
d.tap('Trò chuyện tại địa điểm',scrolls=35);path=d.screenshot('report-42_discussion')
shutil.copy2(path,R/'assets/screenshots/42_discussion.png');records[-1].update(sha256=hashlib.sha256(path.read_bytes()).hexdigest(),source=str(path.relative_to(ROOT)))
path=next((OUTPUT/'captures').glob(c['runId']+'-05-discovery-*Owner.png'))
shutil.copy2(path,R/'assets/screenshots/23_recommendationsResult.png')
records.append({**records[0],'file':'23_recommendationsResult.png','route':'recommendations','label':'Validated Gemini Discovery result','sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'source':str(path.relative_to(ROOT)),'method':'Unmodified ADB native rehearsal checkpoint'})
capture('08_aiSetup.png','aiSetup',label='Planner setup with rich group wishlist')
capture('30_itineraryMap.png','itineraryMap',id=pid,label='Approved Gemini itinerary map')
capture('10_proposal.png','proposal',id=pid,label='Approved itinerary proposal')
d=capture('29_history.png','history',label='Three proposals and pairwise comparison')
for version in [1,2]:d.tap('So sánh #'+str(version),scrolls=30)
d.tap('Phương án #1',scrolls=30);path=d.screenshot('report-29_comparison');shutil.copy2(path,R/'assets/screenshots/29_history.png');records[-1].update(sha256=hashlib.sha256(path.read_bytes()).hexdigest(),source=str(path.relative_to(ROOT)))
capture('40_vote.png','vote',actor=2,id=pid,label='Backend majority approval, two YES and one NO')
capture('09_timeline.png','timeline',id=pid,label='Official itinerary timeline')
capture('31_weather.png','weather',label='Labelled DEMO weather')
capture('33_alerts.png','alerts',label='Weather alert and pending adaptation')
capture('19_personal.png','personal',actor=1,label='Sample and saved personal itineraries')
doc=e.api('/personal-itineraries/'+c['personalId'],1)
d=e.devices[1];d.tap(doc['name']+' · '+doc['tripDate'],scrolls=35);d.tap('Lịch trình đã lưu · phiên bản '+str(doc['revision']),scrolls=45)
path=d.screenshot('report-37_personalEditor');shutil.copy2(path,R/'assets/screenshots/37_personalEditor.png')
records.append({**records[-1],'file':'37_personalEditor.png','label':'Reopened personal itinerary revision two','sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'source':str(path.relative_to(ROOT))})
capture('18_notifications.png','notifications',actor=2,label='Persisted rich-group notifications')
for item in records:
 old=next((x for x in manifest if x['file']==item['file']),None)
 if old:old.update(item)
 else:manifest.append(item)
(R/'capture_manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf8')
(ROOT/'artifacts/demo-rich/report-captures.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf8')
# Retain the requested final showcase, without repeating business writes.
for i,route in enumerate(['dashboard','itineraryMap','vote']):e.devices[i].navigate(route,group=gid,id=pid if i else None)
print('Captured '+str(len(records))+' real native report views; visual review required')
