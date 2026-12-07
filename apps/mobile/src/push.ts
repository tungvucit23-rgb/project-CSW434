import { apiUrl, request, storage } from './api';
const key='di-chung-push';
let active:string|null=null;
async function register(session:string,token:string) {
  if(active!==session) return;
  await request('/devices/push',session,'PUT',{token});
  if(active===session) await storage.set(key,JSON.stringify({origin:apiUrl,token,session}));
}
export async function enablePush(session:string) {
  const notifications=await import('expo-notifications');
  await notifications.setNotificationChannelAsync('updates',{name:'Cập nhật chuyến đi',importance:notifications.AndroidImportance.DEFAULT});
  const permission=await notifications.requestPermissionsAsync();
  if(!permission.granted) throw Error('Chưa được cấp quyền hiện thông báo.');
  await register(session,String((await notifications.getDevicePushTokenAsync()).data));
}
export async function resumePush(session:string,open:()=>void) {
  active=session;
  const notifications=await import('expo-notifications');
  if(active!==session) return ()=>{};
  const stored=await storage.get(key);
  if(stored && JSON.parse(stored).session===session)
    void notifications.getDevicePushTokenAsync().then(t=>register(session,String(t.data))).catch(()=>{});
  const tokens=notifications.addPushTokenListener(t=>{void storage.get(key).then(s=>{
    if(s && JSON.parse(s).session===session) return register(session,String(t.data));
  }).catch(()=>{});});
  const tapped=notifications.addNotificationResponseReceivedListener(()=>{open();void notifications.clearLastNotificationResponseAsync();});
  if(await notifications.getLastNotificationResponseAsync()) {open(); await notifications.clearLastNotificationResponseAsync();}
  return ()=>{tokens.remove();tapped.remove();};
}
export async function disablePush(session:string|null) {
  active=null;
  const raw=await storage.get(key);
  if(!raw) return;
  const saved=JSON.parse(raw);
  await storage.remove(key);
  if(session && saved.origin===apiUrl && saved.session===session)
    await request('/devices/push',session,'DELETE',{token:saved.token},3000).catch(()=>{});
}
