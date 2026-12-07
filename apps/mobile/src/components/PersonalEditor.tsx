import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Input, Notice, Row, Txt } from '../ui';
import { request } from '../api';
import type { City } from '../types';
import TravelMap from '../map/TravelMap';
import { useCatalog } from '../map/useCatalog';

type Stop = { placeId:string; durationMin:number; earliestMinute?:number };
type Draft = { name:string; cityId:string; tripDate:string; startMinute:number; budgetVnd:number; items:Stop[] };
type Saved = Draft & { id:string; revision:number; totalMinutes:number; totalTravelMin:number; knownCostVnd:number; unknownCosts:number; overBudget:boolean; engine:string; ai?:{provider:string;model:string|null;executionMs:number}|null;
  timeline:{placeId:string; name:string; startMinute:number; endMinute:number; outsideHours:boolean; weatherNote:string}[] };
const blank = (): Draft => ({ name:'Lịch của tôi', cityId:'dalat', tripDate:new Date(Date.now()+86400000).toISOString().slice(0,10), startMinute:480, budgetVnd:500000, items:[] });
const time = (minutes:number) => [Math.floor(minutes/60), minutes%60].map(v => String(v).padStart(2,'0')).join(':');
const path = '/personal-itineraries';

export function PersonalEditor({token,cities,run,busy,notify,openPlace}: {token:string|null; cities:City[]; run:(key:string,fn:()=>Promise<void>)=>void; busy:boolean; notify:(s:string)=>void; openPlace:(id:string)=>void}) {
  const [list,setList] = useState<Saved[]>([]);
  const [saved,setSaved] = useState<Saved|null>(null);
  const [draft,setDraft] = useState<Draft>(blank);
  const [clock,setClock] = useState('08:00');
  const [search,setSearch] = useState('');
  const [error,setError] = useState('');
  const [confirm,setConfirm] = useState(false);
  const catalog = useCatalog(draft.cityId,token);
  useEffect(() => {
    const controller = new AbortController();
    request<Saved[]>(path,token,'GET',undefined,45000,controller.signal).then(setList).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  },[token]);
  function open(value:Saved|null) {
    const next = value || blank();
    setSaved(value); setDraft(next); setClock(time(next.startMinute)); setConfirm(false); setError('');
  }
  function change(patch:Partial<Draft>) { setDraft({...draft,...patch}); }
  function move(index:number, offset:number) {
    const next = [...draft.items]; [next[index],next[index+offset]] = [next[index+offset],next[index]];
    change({items:next.map(({placeId,durationMin}) => ({placeId,durationMin}))});
  }
  function save(generate:boolean) {
    run('personal-save',async () => {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) throw Error('Nhập giờ theo HH:MM.');
      const [h,m] = clock.split(':').map(Number);
      const value = await request<Saved>(saved ? path+'/'+saved.id : path+(generate?'/generate':''),token,saved?'PUT':'POST',
        {...draft,startMinute:h*60+m,expectedRevision:saved?.revision},90000);
      open(value); setList(current => [value,...current.filter(p => p.id!==value.id)]); notify('Đã lưu lịch cá nhân.');
    });
  }
  const city = cities.find(c => c.id===draft.cityId);
  const mapped = draft.items.flatMap(i => catalog.places.filter(p => p.id===i.placeId && p.geographyVerified));
  return <View style={{gap:14}}>
    {error && <Notice warning>{error}</Notice>}
    <Card><Txt bold>Lịch đã lưu</Txt>
      {list.map(p => <Button key={p.id} variant="ghost" label={p.name+' · '+p.tripDate} onPress={() => run('personal-open',async()=>open(await request<Saved>(path+'/'+p.id,token)))} />)}
      <Button label="Tạo lịch mới" variant="secondary" onPress={() => open(null)} /></Card>
    <Input label="Tên lịch" value={draft.name} onChange={name=>change({name})} />
    <Row>{cities.map(c => <Button key={c.id} variant={c.id===draft.cityId?'primary':'secondary'} label={c.name} onPress={()=>{if(c.id!==draft.cityId)change({cityId:c.id,items:[]});}} />)}</Row>
    <Input label="Ngày (YYYY-MM-DD)" value={draft.tripDate} onChange={tripDate=>change({tripDate})} />
    <Input label="Giờ bắt đầu (HH:MM)" value={clock} onChange={setClock} />
    <Input label="Ngân sách (VND)" numeric value={String(draft.budgetVnd)} onChange={v=>change({budgetVnd:Number(v)})} />
    {draft.items.map((item,i)=><Card key={item.placeId}><Txt bold>{i+1}. {catalog.places.find(p=>p.id===item.placeId)?.name || item.placeId}</Txt>
      <Input label="Thời lượng (phút)" numeric value={String(item.durationMin)} onChange={v=>change({items:draft.items.map((s,j)=>j===i?{...s,durationMin:Number(v)}:s)})} />
      <Row><Button label="Lên" variant="ghost" disabled={i===0} onPress={()=>move(i,-1)} /><Button label="Xuống" variant="ghost" disabled={i===draft.items.length-1} onPress={()=>move(i,1)} />
      <Button label="Bỏ điểm" variant="ghost" onPress={()=>change({items:draft.items.filter((_,j)=>j!==i)})}/></Row></Card>)}
    <Input label="Tìm điểm để thêm" value={search} onChange={setSearch}/>
    {catalog.error && <Notice warning>{catalog.error}</Notice>}
    {catalog.places.filter(p=>!draft.items.some(i=>i.placeId===p.id)&&p.name.toLocaleLowerCase().includes(search.toLocaleLowerCase())).slice(0,8).map(p=><Button key={p.id} label={'+ '+p.name} variant="ghost" onPress={()=>change({items:[...draft.items,{placeId:p.id,durationMin:p.durationMin || 60}]})}/>)}
    {city && mapped.length>0 && <View style={{height:290}}><TravelMap city={city} places={mapped} markerLabels={Object.fromEntries(draft.items.map((s,i)=>[s.placeId,i+1]))} routeSegments={[mapped]} onSelect={openPlace}/></View>}
    <Button label="Lưu lịch cá nhân" onPress={()=>save(false)} disabled={busy}/>
    {!saved && <Button label="Tạo lịch bằng AI" variant="secondary" onPress={()=>save(true)} disabled={busy}/>}
    {saved && <Card><Txt bold>Lịch trình đã lưu · phiên bản {saved.revision}</Txt>
      <Txt>{saved.engine==='LLM'?(saved.ai?.provider||'LLM'):saved.engine==='RULE_BASED'?'Bộ quy tắc':'Thủ công'} · {saved.totalMinutes} phút, gồm {saved.totalTravelMin} phút di chuyển</Txt>
      <Txt>Chi phí có dữ liệu {saved.knownCostVnd.toLocaleString()} VND · {saved.unknownCosts} điểm chưa rõ giá</Txt>
      {saved.overBudget && <Notice warning>Chi phí đã biết vượt ngân sách.</Notice>}
      {saved.timeline.map(s=><View key={s.placeId}><Txt>{time(s.startMinute)}–{time(s.endMinute)} · {s.name}</Txt><Txt>{s.weatherNote}</Txt>{s.outsideHours && <Notice warning>Ngoài khung giờ tham quan đã ghi nhận.</Notice>}</View>)}
      <Button variant="danger" disabled={busy} label={confirm?'Xác nhận xóa lịch':'Xóa lịch'} onPress={()=>{if(!confirm){setConfirm(true);return;} run('personal-delete',async()=>{
        await request(path+'/'+saved.id,token,'DELETE',{expectedRevision:saved.revision});
        setList(current=>current.filter(p=>p.id!==saved.id)); open(null); notify('Đã xóa lịch.');
      });}}/>{confirm && <Button label="Hủy xóa" variant="ghost" onPress={()=>setConfirm(false)}/>}</Card>}
  </View>;
}
