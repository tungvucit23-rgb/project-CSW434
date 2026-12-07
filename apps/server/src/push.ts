import { createHash } from 'node:crypto';
import { getMessaging } from 'firebase-admin/messaging';
import { Router } from 'express';
import { z } from 'zod';
import { firebaseApp, firestore } from './firebase/admin.js';
import { usesFirestoreCore } from './repositories/index.js';
import { assert, route } from './utils.js';

const devices=()=>firestore().collection('pushDevices');
const tokenInput=z.object({token:z.string().min(20).max(4096)});
const deviceKey=(token:string)=>createHash('sha256').update(token).digest('hex');
export const pushRoutes=Router();
pushRoutes.put('/devices/push',route(async(req,res)=>{
  assert(usesFirestoreCore(),503,'Thông báo Android cần Firebase.');
  const {token}=tokenInput.parse(req.body);
  await devices().doc(deviceKey(token)).set({userId:req.userId,token,updatedAt:new Date()});
  res.sendStatus(204);
}));
pushRoutes.delete('/devices/push',route(async(req,res)=>{
  assert(usesFirestoreCore(),503,'Thông báo Android cần Firebase.');
  const {token}=tokenInput.parse(req.body);
  const ref=devices().doc(deviceKey(token));
  await firestore().runTransaction(async tx=>{
    const stored=await tx.get(ref);
    if(stored.exists && stored.get('userId')===req.userId) tx.delete(ref);
  });
  res.sendStatus(204);
}));
export async function deliverPush(uid:string, notificationId:string) {
  if(process.env.NODE_ENV!=='production' || process.env.FIRESTORE_EMULATOR_HOST) return;
  const targets=await devices().where('userId','==',uid).get();
  for(const device of targets.docs) {
    try {
      await getMessaging(firebaseApp()).send({token:device.get('token'),notification:{title:'Đi Chung',body:'Bạn có cập nhật mới. Mở ứng dụng để xem.'},
        android:{notification:{channelId:'updates',tag:notificationId}}});
    } catch(error) {
      const code=(error as {code?:string}).code;
      if(code!=='messaging/registration-token-not-registered' && code!=='messaging/invalid-registration-token') throw error;
      await device.ref.delete({lastUpdateTime:device.updateTime});
    }
  }
}
