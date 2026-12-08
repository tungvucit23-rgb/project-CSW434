"""Opt-in rich rehearsal. Prepared fixtures and native live writes are recorded separately."""
import json,time
from concurrent.futures import ThreadPoolExecutor
from android import ROOT
from scenes import HANDLERS as BASE,scene05

def manifest():return json.loads((ROOT/'artifacts/demo-rich/manifest.json').read_text(encoding='utf8'))

def discovery(e):
 BASE[1](e)
 m=manifest();owner=e.devices[0]
 owner.navigate('placeDetail',group=m['communityGroupId'],id='dalat-01')
 owner.tap('Đánh giá & bình luận',scrolls=30)
 owner.wait_text('27 lượt đánh giá',40)
 owner.screenshot('02-community-reviews-DEMO')
 # Ratings are group-scoped; this is a separately labelled community fixture group.
 e.state['context']['reviewScope']='Separate DEMO community group; main group remains three members'
 owner.navigate('dashboard',group=m['mainGroupId'])

def group(e):
 m=manifest();c=e.state['context'];c['groupId']=m['mainGroupId'];c['dataMode']='DEMO_RICH'
 c['preparedData']={'groupId':m['mainGroupId'],'wishlist':m['preparedWishlist'],'comments':m['groupComments'],'members':3}
 detail,db=e.verify_group()
 assert len(detail['members'])==3 and detail['group']['currentPlanId']is None
 for i,d in enumerate(e.devices):
  d.navigate('members',group=c['groupId']);d.wait_text('Minh Anh',40)
  prefs=e.api('/groups/'+c['groupId']+'/preferences',i)
  assert prefs['categories'] and prefs['travelStyles']
  d.navigate('dashboard',group=c['groupId'])
 e.event('Controller','DEMO_RICH: group/membership/preferences prepared before rehearsal; inspected through UI, not claimed as live creation')

def wishlist(e):
 m=manifest();c=e.state['context'];gid=c['groupId'];owner=e.devices[0]
 baseline=[p['id']for p in e.detail()['wishlist']]
 assert set(baseline)==set(m['preparedWishlist']),'Use a fresh rich fixture; live contributions already present'
 c['wishlistRealtimeBaseline']=baseline;c['wishlistIds']=m['wishlistIds'];e.save()
 owner.navigate('wishlist',group=gid)
 live=m['liveAdditions']
 # Observe member additions while owner stays on the wishlist; owner adds last.
 def member_add(i,d):
  item=next(x for x in live if x['actor']==i);pid=item['placeId'];name=c['places'][pid]['name']
  d.navigate('discover',group=gid);d.input('Tìm nơi bạn muốn đến',name);d.wait_text(name,40)
  e.write('rich-wishlist-'+pid,d,'Thêm vào muốn đi',lambda:any(p['id']==pid for p in e.api('/groups/'+gid,i)['wishlist']))
 with ThreadPoolExecutor(max_workers=2)as pool:
  futures=[pool.submit(member_add,i,e.devices[i])for i in [1,2]]
  owner.wait_text('13 địa điểm',90)
  for f in futures:f.result()
 member_add(0,owner)
 owner.navigate('wishlist',group=gid);owner.wait_text('14 địa điểm',40)
 pid=live[1]['placeId'];d=e.devices[1];text='[LIVE] Mình muốn cân bằng cafe và tham quan. '+c['runId']
 d.navigate('placeDetail',group=gid,id=pid);d.input('Bình luận về địa điểm',text,scrolls=24)
 e.write('rich-live-comment',d,'Gửi bình luận địa điểm',lambda:any(x['content']==text for x in e.api('/groups/'+gid+'/comments?placeId='+pid,1)),scrolls=30)
 detail,db=e.verify_group();assert {p['id']for p in detail['wishlist']}==set(m['wishlistIds'])
 for item in live:assert next(x for x in db['wishlist']if x['id']==item['placeId'])['addedBy']==e.accounts[item['actor']]['uid']
 c['nativeRealtimeVerified']=True;c['liveData']={'wishlistAdditions':live,'comment':text,'ownerObservedCountWithoutRefresh':13}
 e.parallel(lambda i,d:d.navigate('wishlist',group=gid))

def ai(e):
 c=e.state['context'];ids=c['wishlistIds']
 c['richAlternatives']=[
  {'label':'Option A — Nature and Sightseeing','placeIds':ids[:4]+[ids[4],ids[10]]},
  {'label':'Option B — Food and Cultural Experience','placeIds':ids[5:9]+ids[9:11]},
  {'label':'Option C — Balanced Group Itinerary','placeIds':ids}]
 scene05(e)
 verify_ai_features(e)

def verify_ai_features(e):
 """User acceptance is both features used in the app; every alternative retains its true source."""
 c=e.state['context'];discovery=c.get('discoveryEvidence',{});audit=discovery.get('audit',{})
 stored=next((a for a in e.data('ai',c['groupId'])if a['id']==audit.get('id')),None)
 discovery_ok=bool(discovery.get('uiVerified')and discovery.get('visibleModelDestinationIds')and stored and stored['status']=='VALID'and stored.get('ai',{}).get('validation')=='VALID'and stored.get('ai',{}).get('provider')in['GEMINI','OPENAI'])
 selected=e.api('/plans/'+c['votingPlanId']);meta=selected.get('ai')or{}
 planner_ok=selected['engine']=='LLM'and meta.get('validation')=='VALID'and meta.get('provider')in['GEMINI','OPENAI']
 sources=[{'planId':p['planId'],'source':(p.get('ai')or{}).get('provider','RULE_BASED'),'validation':(p.get('ai')or{}).get('validation','FALLBACK')}for p in c['providers']]
 all_real=all(p['source']in['GEMINI','OPENAI']and p['validation']=='VALID'for p in sources)
 c['aiFeatureVerification']={'criterion':'Valid real-model Discovery and selected Planner result used in native app; each other alternative retains its actual source','discoveryValidAndVisible':discovery_ok,'selectedPlannerValidAndVisible':planner_ok,'selectedPlanId':selected['id'],'allAlternativesReal':all_real,'alternativeSources':sources}
 c['realAiStatus']='REAL_AI_VERIFIED'if discovery_ok and planner_ok else'REAL_AI_BLOCKED'
 c['aiAlternativesStatus']='ALL_REAL'if all_real else'MIXED_SOURCES'
 e.save()

HANDLERS=[BASE[0],discovery,group,wishlist,ai,*BASE[5:]]
