"""Actual native UI journeys. API/Admin reads verify effects; writes here are UI taps only."""
import time

def dismiss(device):
 tree=device.tree()
 if device.find('Đóng thông báo',tree) is not None:device.tap('Đóng thông báo',scrolls=0)

def login(e,i,d):
 d.initial_screen()
 if d.find('screen-login',d.tree())is not None:
  d.input('Email',e.accounts[i]['email']);d.input('Mật khẩu',e.accounts[i]['password'])
  d.tap('Đăng nhập',write=True);d.wait_text('screen-home',70,False)
 d.navigate('profile');d.wait_text(e.accounts[i]['email'],35,False)
 assert e.api('/auth/me',i)['id']==e.accounts[i]['uid']
 d.info['identityVerified']=True;d.navigate('home')

def scene01(e):
 e.parallel(lambda i,d:login(e,i,d))
 assert len({d.info['uid']for d in e.devices})==len(e.devices)
 e.state['context']['independentSessionsVerified']=True

def scene02(e):
 places=e.api('/places?cityId=dalat');assert len(places)==80,'Catalogue count changed; update notes after review'
 db=e.data('catalogue');assert db['count']==80 and {p['id']for p in places}==set(db['ids']),'Visible Firestore catalogue differs from REST listing'
 e.state['context']['places']={p['id']:{'id':p['id'],'name':p['name'],'environment':p['environment']}for p in places}
 def explore(i,d):
  if i==0:d.navigate('map',id='city:dalat');d.wait_text('80 / 80',60)
  elif i in [1,2,3]:
   d.navigate('discover');d.input('Tìm nơi bạn muốn đến',['','Hồ','cafe','Bảo tàng'][i]);d.wait_text('điểm đến',35)
  else:d.navigate('weather',group=e.state['context']['previewGroupId']);d.wait_text('DEMO',50)
 e.parallel(explore)

def scene03(e):
 c=e.state['context'];owner=e.devices[0];name='[LIVE] Đi Chung '+c['runId']
 group=next((g for g in e.api('/groups')if g['name']==name),None)
 if c.get('seeded'):group=next(g for g in e.api('/groups')if g['id']==c['groupId'])
 if not group:
  owner.navigate('createGroup');owner.input('Tên chuyến đi',name);owner.input('Ngày đi (YYYY-MM-DD)',e.trip_date())
  def created():
   matches=[g for g in e.api('/groups')if g['name']==name]
   if len(matches)>1:raise RuntimeError('Duplicate live groups; stop for reconciliation')
   if matches:c['groupId']=matches[0]['id'];return True
   return False
  e.write('create-group',owner,'Tạo chuyến đi',created)
  group=next(g for g in e.api('/groups')if g['id']==c['groupId'])
 c['groupId']=group['id'];gid=group['id'];e.save()
 owner.navigate('members',group=gid)
 for i in range(1,len(e.devices)):
  members=e.api('/groups/'+gid)['members']
  if any(m['id']==e.accounts[i]['uid']for m in members):continue
  invited=lambda i=i:any(x['groupId']==gid for x in e.api('/invitations',i))
  if not invited():
   owner.input('Email người nhận lời mời',e.accounts[i]['email'])
   e.write('invite-'+str(i),owner,'Gửi lời mời',invited)
 def accept(i,d):
  if i==0:return
  def member():return any(g['id']==gid for g in e.api('/groups',i))
  if not member():
   d.navigate('groups');d.wait_text('Lời mời',40)
   e.write('accept-'+str(i),d,'Chấp nhận',member)
  d.navigate('dashboard',group=gid);d.wait_text(group['name'],50)
 e.parallel(accept)
 def preferences(i,d):
  d.navigate('groupPreferences',group=gid)
  choice=['Thiên nhiên','Văn hóa','Cafe & thư giãn','Tham quan','Thiên nhiên'][i]
  expected=['Thiên nhiên','Văn hóa','Cafe & thư giãn','Tham quan','Thiên nhiên'][i]
  def stored():return expected in e.api('/groups/'+gid+'/preferences',i).get('categories',[])
  if not stored():
   d.tap(choice);e.write('preferences-'+str(i),d,'Lưu sở thích của tôi',stored)
  d.navigate('dashboard',group=gid);d.wait_text(group['name'],50)
 e.parallel(preferences);e.verify_group()

def scene04(e):
 c=e.state['context'];gid=c['groupId'];owner=e.devices[0]
 wishes=['dalat-01','dalat-03','dalat-04','dalat-06'][:len(e.devices)-1]
 c.setdefault('wishlistRealtimeBaseline',[p['id']for p in e.detail()['wishlist']]);e.save()
 c['wishlistIds']=wishes;owner.navigate('wishlist',group=gid)
 def add(i,d):
  if i==0:return
  pid=wishes[i-1];place=c['places'][pid]
  def exists():return any(p['id']==pid for p in e.api('/groups/'+gid,i)['wishlist'])
  if not exists():
   d.navigate('discover',group=gid);d.input('Tìm nơi bạn muốn đến',place['name'])
   d.wait_text(place['name'],35)
   e.write('wishlist-'+pid,d,'Thêm vào muốn đi',exists)
  if i==1:
   text='Mình mong được đi cùng cả nhóm! '+c['runId'];c['commentText']=text
   def commented():return any(x['content']==text and x['userId']==e.accounts[i]['uid']for x in e.api('/groups/'+gid+'/comments?placeId='+pid,i))
   if not commented():
    d.navigate('placeDetail',group=gid,id=pid);d.input('Bình luận về địa điểm',text,scrolls=24)
    e.write('comment-'+pid,d,'Gửi bình luận địa điểm',commented)
  d.navigate('wishlist',group=gid)
 e.parallel(add)
 # Owner remains on the original wishlist view: this is the native realtime assertion.
 owner.wait_text(str(len(wishes))+' địa điểm',60)
 detail,db=e.verify_group();ids=[p['id']for p in detail['wishlist']]
 assert set(ids)==set(wishes)and len(ids)==len(set(ids))==len(db['wishlist'])
 if len(c['wishlistRealtimeBaseline'])<len(wishes):c['nativeRealtimeVerified']=True
 assert c.get('nativeRealtimeVerified'),'A fresh live contribution is required to verify native realtime; existing wishlist alone is insufficient'

def scene05(e):
 c=e.state['context'];gid=c['groupId'];d=e.devices[0]
 if not c.get('discoveryEvidence'):
  d.navigate('recommendations',group=gid,id='city:dalat');d.tap('Tìm gợi ý phù hợp',scrolls=30,write=True)
  d.wait(lambda t:any(x in ' '.join(n.get('text','')for n in t.iter('node'))for x in ['GEMINI · kết quả','OPENAI · kết quả','RULE_BASED · theo quy tắc']),90,'Discovery provider result')
  text=d.texts();c['discoveryEvidence']={'source':'GEMINI'if'GEMINI · kết quả'in text else'OPENAI'if'OPENAI · kết quả'in text else'RULE_BASED','uiVerified':True}
  d.screenshot('05-discovery');e.save()
 existing=e.detail()['plans'];recorded=c.setdefault('planIds',[])
 # On scene retry adopt committed proposals created by this run, never blindly generate again.
 for p in sorted(existing,key=lambda p:p['version']):
  if p['kind']=='INITIAL'and p['id']not in recorded:recorded.append(p['id'])
 for attempt in range(len(recorded),2):
  picks=['dalat-01','dalat-03']if attempt==0 else(['dalat-04']if'dalat-04'in c['wishlistIds']else['dalat-03'])
  before={p['id']for p in e.detail()['plans']}
  d.navigate('aiSetup',group=gid,id=','.join(picks))
  def generated():
   plans=e.detail()['plans'];new=[p for p in plans if p['id']not in before and p['kind']=='INITIAL']
   if new:
    for p in new:
     if p['id']not in recorded:recorded.append(p['id'])
    return True
   return False
  e.write('proposal-'+str(attempt),d,'Tạo phương án để nhóm biểu quyết',generated,scrolls=35)
  d.wait_text('screen-itineraryMap',100,False);d.screenshot('05-proposal-'+str(attempt))
 candidates=[e.api('/plans/'+pid)for pid in recorded]
 assert len(candidates)>=2 and all(p['items']for p in candidates),'Two feasible alternatives required'
 selected=next((p for p in reversed(candidates)if p['status']=='VOTING'and any(c['places'][x['placeId']]['environment']=='OUTDOOR'for x in p['items'])),None)
 # A valid model may omit outdoor candidates. Request one distinct, explicit outdoor
 # alternative for the labelled rain scene, at most once; never edit the model output.
 if not selected and len(recorded)==2:
  outdoors=[pid for pid in c['wishlistIds']if c['places'][pid]['environment']=='OUTDOOR']
  assert outdoors,'Rain presentation needs a real outdoor wishlist destination'
  before={p['id']for p in e.detail()['plans']}
  d.navigate('aiSetup',group=gid,id=','.join(outdoors))
  def outdoor_generated():
   new=[p for p in e.detail()['plans']if p['id']not in before and p['kind']=='INITIAL']
   for p in new:
    if p['id']not in recorded:recorded.append(p['id'])
   return bool(new)
  e.event('Controller','Request one explicit outdoor alternative for the DEMO rain checkpoint')
  e.write('proposal-outdoor',d,'Tạo phương án để nhóm biểu quyết',outdoor_generated,scrolls=35)
  d.wait_text('screen-itineraryMap',100,False);d.screenshot('05-outdoor-alternative')
  candidates=[e.api('/plans/'+pid)for pid in recorded]
  selected=next((p for p in reversed(candidates)if p['status']=='VOTING'and any(c['places'][x['placeId']]['environment']=='OUTDOOR'for x in p['items'])),None)
 assert selected,'No proposal with outdoor stop; cannot demonstrate weather alert honestly'
 c['votingPlanId']=selected['id'];c['providers']=[{'planId':p['id'],'engine':p['engine'],'ai':p.get('ai')}for p in candidates]
 db=e.data('plan',selected['id']);assert db['exists']
 e.parallel(lambda i,device:device.navigate('history',group=gid));e.save()

def scene06(e):
 c=e.state['context'];pid=c['votingPlanId'];gid=c['groupId'];n=len(e.devices);required=n//2+1
 e.parallel(lambda i,d:d.navigate('vote',group=gid,id=pid))
 for i in range(1,n):
  choice='NO'if i<=n-required else'YES';label='Từ chối'if choice=='NO'else'Đồng ý'
  before=e.api('/plans/'+pid);already=e.api('/plans/'+pid,i).get('myVote')==choice
  def recorded(i=i,choice=choice):return e.api('/plans/'+pid,i).get('myVote')==choice
  e.write('vote-'+str(i),e.devices[i],label,recorded)
  # Pace actual committed votes, allowing visible realtime count changes, rather than assumed fixed delays.
  expected_yes=before['yesVotes']+(1 if choice=='YES'and not already else 0);e.devices[0].wait_text('vote-yes-'+str(expected_yes),40,False)
  plan=e.api('/plans/'+pid);assert plan['yesVotes']==expected_yes and plan['status']=='VOTING'
  dismiss(e.devices[i])
 db=e.data('plan',pid)
 assert len(db['votes'])==n and len({v['id']for v in db['votes']})==n,'Frozen ballot eligibility mismatch'
 assert len([v for v in db['votes']if v.get('choice')in ['YES','NO']])==n-1,'Cast vote count mismatch'

def scene07(e):
 c=e.state['context'];pid=c['votingPlanId'];gid=c['groupId'];owner=e.devices[0]
 owner.navigate('vote',group=gid,id=pid)
 e.write('owner-majority-vote',owner,'Đồng ý',lambda:e.api('/plans/'+pid).get('myVote')=='YES')
 e.wait(lambda:e.detail()['group']['currentPlanId']==pid,45,'official plan approval')
 plan=e.api('/plans/'+pid);assert plan['status']=='APPROVED'and plan['yesVotes']==len(e.devices)//2+1
 c['officialPlanId']=pid
 db=e.data('plan',pid);assert len(db['votes'])==len(e.devices)and db['plan']['status']=='APPROVED'
 views=['timeline','itineraryMap','notifications']if len(e.devices)==3 else['timeline','itineraryMap','vote','notifications','dashboard']
 def show(i,d):
  route=views[i];d.navigate(route,group=gid,id=pid if route in ['itineraryMap','vote']else None)
  if route=='notifications':d.wait_text('lịch',40)
 e.parallel(show)
 notifications=[e.api('/notifications',i)for i in range(1,len(e.devices))]
 assert all(any(x.get('entityId')in[pid,gid]or pid in str(x)for x in items)for items in notifications),'Missing plan notifications'

def scene08(e):
 c=e.state['context'];gid=c['groupId'];owner=e.devices[0];official=c['officialPlanId']
 def proposal():
  items=[p for p in e.detail()['plans']if p['kind']=='RAIN_CHANGE']
  if items:c['rainPlanId']=items[0]['id'];return True
  return False
 if not proposal():
  owner.navigate('dashboard',group=gid);e.write('weather-rain',owner,'Giả lập mưa',proposal,scrolls=30)
 assert e.detail()['group']['currentPlanId']==official,'Weather must never bypass voting'
 rain=e.api('/plans/'+c['rainPlanId']);assert rain['status']=='VOTING'and rain['demo']
 assert e.api('/groups/'+gid+'/alerts'),'Expected simulated weather alert'
 e.data('plan',c['rainPlanId'])
 e.parallel(lambda i,d:d.navigate('proposal'if i==0 else'weather',group=gid,id=c['rainPlanId']if i==0 else None))
 owner.wait_text('DEMO',40);c['weatherSimulationVerified']=True

def scene09(e):
 c=e.state['context'];d=e.devices[1];name='[LIVE] Lịch cá nhân '+c['runId'];owner=1
 def saved():
  matches=[x for x in e.api('/personal-itineraries',owner)if x['name']==name]
  if len(matches)>1:raise RuntimeError('Duplicate personal documents')
  if matches:c['personalId']=matches[0]['id'];return matches[0]
  return None
 doc=saved();d.navigate('personal',group=c['groupId'])
 if not doc:
  d.tap('Tạo lịch mới');d.input('Tên lịch',name)
  for pid in ['dalat-01','dalat-03']:
   d.input('Tìm điểm để thêm',c['places'][pid]['name']);d.tap('+ '+c['places'][pid]['name'],scrolls=30)
  e.write('personal-create',d,'Lưu lịch cá nhân',saved,scrolls=35)
 doc=saved()
 if doc['revision']<2:
  d.navigate('personal',group=c['groupId']);d.tap(name+' · '+doc['tripDate'],scrolls=20)
  extra='dalat-04';d.input('Tìm điểm để thêm',c['places'][extra]['name']);d.tap('+ '+c['places'][extra]['name'],scrolls=30)
  # The first downward move swaps two actual destination rows before the revision-checked save.
  d.command('shell','input','keyevent','KEYCODE_PAGE_UP')
  for _ in range(5):d.swipe('up')
  d.tap('Xuống',scrolls=15)
  e.write('personal-edit',d,'Lưu lịch cá nhân',lambda:(saved()or{}).get('revision',0)>=2,scrolls=35)
 before=saved();assert len(before['items'])==3 and before['items'][0]['placeId']=='dalat-03'
 d.stop_app();d.launch();d.wait_text('screen-home',60,False);d.navigate('personal',group=c['groupId']);d.tap(name+' · '+before['tripDate'],scrolls=25)
 d.tap('Lịch trình đã lưu · phiên bản '+str(before['revision']),scrolls=35);after=saved();assert before['id']==after['id']and before['items']==after['items']
 db=e.data('personal',e.accounts[owner]['uid']+'/'+after['id']);assert db['exists']and db['document']['revision']==after['revision']
 assert e.detail()['group']['currentPlanId']==c['officialPlanId']
 c['personalPersistenceVerified']=True

def scene10(e):
 c=e.state['context'];gid=c['groupId'];pid=c['officialPlanId'];detail,db=e.verify_group()
 assert detail['group']['currentPlanId']==pid
 assert c.get('nativeRealtimeVerified')and c.get('personalPersistenceVerified')and c.get('weatherSimulationVerified')
 routes=['dashboard','itineraryMap','vote','notifications','weather']
 e.parallel(lambda i,d:d.navigate(routes[i],group=gid,id=pid if routes[i]in['itineraryMap','vote']else None))
 e.data('snapshot');e.event('Controller','Final showcase retained; no emulator is closed')

HANDLERS=[scene01,scene02,scene03,scene04,scene05,scene06,scene07,scene08,scene09,scene10]
