import { api } from './config.mjs';
async function call(path, token, method='GET',body) {
  const response=await fetch(api+'/api'+path,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(120000)});
  if(!response.ok) throw Error(method+' '+path+' '+response.status);
  return response.status===204?null:response.json();
}
export async function populate() {
  const people=[];
  for(const persona of ['leader','member','third'])people.push(await call('/auth/demo',null,'POST',{persona}));
  const [owner,member,third]=people;
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(Date.now()+86400000));
  const groupList=await call('/groups',owner.token);
  for(const [name,cityId,fresh] of [['Demo Vũng Tàu','vungtau',false],['Demo Đà Lạt mới','dalat',true]]) {
    let group=groupList.find(g=>g.name===name);
    if(!group)group=await call('/groups',owner.token,'POST',{name,cityId,tripDate:date,startHour:8,endHour:20,budgetPerPersonVnd:600000,mode:'DEMO'});
    if(fresh)continue;
    for(const actor of [member,third])await call('/groups/join',actor.token,'POST',{code:group.inviteCode});
    const places=(await call('/places?cityId='+cityId,owner.token)).slice(0,4);
    for(const p of places)await call('/groups/'+group.id+'/wishlist',owner.token,'POST',{placeId:p.id});
  }
  const group=(await call('/groups',owner.token)).find(g=>g.id==='demo-group');
  const detail=await call('/groups/'+group.id,owner.token);
  if(!detail.plans.some(p=>p.status==='VOTING')) {
    for(let i=0;i<2;i++)await call('/groups/'+group.id+'/plans/generate',owner.token,'POST',{mode:'demo'});
  }
  const wish=(await call('/groups/'+group.id,owner.token)).wishlist;
  const comments=await call('/groups/'+group.id+'/comments?placeId='+wish[0].id,member.token);
  if(!comments.some(c=>c.content==='Hẹn cả nhóm tại điểm đầu tiên!'))await call('/groups/'+group.id+'/comments',member.token,'POST',{placeId:wish[0].id,content:'Hẹn cả nhóm tại điểm đầu tiên!'});
  const visible=(await call('/places?cityId=dalat',owner.token)).filter(p=>p.geographyVerified);
  if(!(await call('/personal-itineraries',owner.token)).some(p=>p.name==='Demo lịch cá nhân'))
    await call('/personal-itineraries',owner.token,'POST',{name:'Demo lịch cá nhân',cityId:'dalat',tripDate:date,startMinute:480,budgetVnd:400000,items:visible.slice(0,2).map(p=>({placeId:p.id,durationMin:60}))});
  console.log('PASS repeatable demo groups, wishlists, comments, proposals and personal itinerary');
}
