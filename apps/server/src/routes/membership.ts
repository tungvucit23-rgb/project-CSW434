import { Router } from 'express';
import { z } from 'zod';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { db, one } from '../db.js';
import { firestore } from '../firebase/admin.js';
import { groups, usesFirestoreCore } from '../repositories/index.js';
import { activeMember } from '../repositories/groups/firestore.js';
import { uniqueKeyId } from '../repositories/firestore/common.js';
import { emitGroup, emitUser, evictMember } from '../events.js';
import { assert, route } from '../utils.js';

const actionInput = z.discriminatedUnion('action',[
  z.object({action:z.literal('invite'),email:z.email().max(200).transform(s=>s.toLowerCase())}),
  z.object({action:z.enum(['revoke','remove','transfer']),userId:z.string().min(1).max(128).regex(/^[^/]+$/)}),
  z.object({action:z.enum(['accept','decline','leave','dissolve'])})
]);
type Command = z.infer<typeof actionInput>;
const userAction = (action:string) => action==='accept' || action==='decline';
const notMember = 'Không tìm thấy nhóm hoặc thành viên.';
const needsTransfer = 'Hãy chuyển quyền trưởng nhóm hoặc giải tán nhóm.';
export const membershipRoutes = Router();

async function sqlCommand(gid:string, uid:string, cmd:Command) {
  return db.transaction(async tx => {
    const group = await one('SELECT id FROM groups WHERE id=$1 FOR UPDATE',[gid],tx);
    assert(group,404,notMember);
    const members = (await tx.query("SELECT user_id,role FROM group_members WHERE group_id=$1 AND status='ACTIVE'",[gid])).rows;
    const self = members.find(m=>m.user_id===uid);
    let target = 'userId' in cmd ? cmd.userId : uid;
    if (!userAction(cmd.action)) {
      assert(self,404,notMember);
      assert(cmd.action==='leave' || self.role==='LEADER',403,'Chỉ trưởng nhóm được thực hiện.');
    }
    if (cmd.action==='invite') {
      const profile = await one('SELECT id FROM users WHERE email=$1',[cmd.email],tx);
      assert(profile,404,'Không tìm thấy người nhận.');
      target=profile.id;
      assert(!members.some(m=>m.user_id===target),409,'Đã là thành viên.');
      await tx.query('INSERT INTO group_invitations(group_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[gid,target]);
    } else if (userAction(cmd.action) || cmd.action==='revoke') {
      const invite=await one('DELETE FROM group_invitations WHERE group_id=$1 AND user_id=$2 RETURNING user_id',[gid,target],tx);
      assert(invite,404,'Lời mời không còn hiệu lực.');
      if(cmd.action==='accept') await tx.query("INSERT INTO group_members(group_id,user_id,role) VALUES($1,$2,'MEMBER') ON CONFLICT(group_id,user_id) DO UPDATE SET status='ACTIVE',role='MEMBER',joined_at=now() WHERE group_members.status='LEFT'",[gid,uid]);
    } else if(cmd.action==='dissolve') {
      await tx.query("UPDATE groups SET dissolved_at=now(),invite_expires_at=now() WHERE id=$1",[gid]);
      await tx.query("UPDATE group_members SET status='LEFT' WHERE group_id=$1",[gid]);
      await tx.query("DELETE FROM group_invitations WHERE group_id=$1",[gid]);
      await tx.query("UPDATE plans SET status='STALE' WHERE group_id=$1 AND status='VOTING'",[gid]);
      return {removed:members.map(m=>String(m.user_id)), target};
    } else {
      const member=members.find(m=>m.user_id===target);
      assert(member,404,notMember);
      assert(member.role!=='LEADER',409,needsTransfer);
      if(cmd.action==='transfer') {
        await tx.query("UPDATE group_members SET role='MEMBER' WHERE group_id=$1 AND user_id=$2",[gid,uid]);
        await tx.query("UPDATE group_members SET role='LEADER' WHERE group_id=$1 AND user_id=$2",[gid,target]);
      } else {
        await tx.query("UPDATE group_members SET status='LEFT' WHERE group_id=$1 AND user_id=$2",[gid,target]);
        return {removed:[target],target};
      }
    }
    return {removed:[] as string[],target};
  });
}

async function fsCommand(gid:string,uid:string,cmd:Command) {
  const store=firestore(), group=store.collection('groups').doc(gid);
  return store.runTransaction(async tx=>{
    let target='userId' in cmd?cmd.userId:uid;
    if (!userAction(cmd.action)) await activeMember(tx,gid,uid,cmd.action!=='leave');
    const doc=await tx.get(group);
    assert(doc.exists && !doc.get('dissolvedAt'),404,notMember);
    if(cmd.action==='invite') {
      const profiles=await tx.get(store.collection('users').where('email','==',cmd.email).limit(1));
      assert(!profiles.empty,404,'Không tìm thấy người nhận.');
      target=profiles.docs[0].id;
    }
    const member=group.collection('members').doc(target);
    const invite=group.collection('invitations').doc(target);
    const info=await tx.get(member), now=Timestamp.now();
    const active=info.exists && info.get('status')==='ACTIVE';
    const updateGroup={membershipRevision:FieldValue.increment(1),updatedAt:now};
    if(cmd.action==='invite') {
      assert(!active,409,'Đã là thành viên.');
      tx.set(invite,{userId:target,groupId:gid,groupName:doc.get('name')});
    } else if(userAction(cmd.action) || cmd.action==='revoke') {
      assert((await tx.get(invite)).exists,404,'Lời mời không còn hiệu lực.');
      if(cmd.action==='accept' && !active) {
        tx.set(member,{groupId:gid,userId:uid,status:'ACTIVE',role:'MEMBER',joinedAt:now,updatedAt:now,schemaVersion:1});
        tx.update(group,{...updateGroup,memberCount:FieldValue.increment(1)});
      }
      tx.delete(invite);
    } else if(cmd.action==='dissolve') {
      const [members,invites,voting]=await Promise.all([tx.get(group.collection('members').where('status','==','ACTIVE')),tx.get(group.collection('invitations')),tx.get(store.collection('plans').where('groupId','==',gid).where('status','==','VOTING'))]);
      for(const m of members.docs)tx.update(m.ref,{status:'LEFT',updatedAt:now});
      for(const i of invites.docs)tx.delete(i.ref);
      for(const p of voting.docs)tx.update(p.ref,{status:'STALE',updatedAt:now});
      tx.delete(store.collection('uniqueKeys').doc(uniqueKeyId('INVITE',doc.get('inviteCode'))));
      tx.update(group,{...updateGroup,dissolvedAt:now,memberCount:0,leaderId:null,inviteExpiresAt:now});
      return {removed:members.docs.map(m=>m.id),target};
    } else {
      assert(active,404,notMember); assert(info.get('role')!=='LEADER',409,needsTransfer);
      if(cmd.action==='transfer') {
        tx.update(group.collection('members').doc(uid),{role:'MEMBER',updatedAt:now});
        tx.update(member,{role:'LEADER',updatedAt:now});
        tx.update(group,{...updateGroup,leaderId:target});
      } else {
        tx.update(member,{status:'LEFT',updatedAt:now});
        tx.update(group,{...updateGroup,memberCount:FieldValue.increment(-1)});
        return {removed:[target],target};
      }
    }
    return {removed:[] as string[],target};
  });
}

membershipRoutes.get('/invitations',route(async(req,res)=>{
  if (!usesFirestoreCore()) return res.json((await db.query('SELECT i.group_id AS "groupId",g.name AS "groupName" FROM group_invitations i JOIN groups g ON g.id=i.group_id WHERE i.user_id=$1',[req.userId])).rows);
  const docs=(await firestore().collectionGroup('invitations').where('userId','==',req.userId).get()).docs;
  res.json(docs.map(d=>({groupId:d.get('groupId'),groupName:d.get('groupName')})));
}));
membershipRoutes.get('/groups/:id/invitations',route(async(req,res)=>{
  const gid=z.string().regex(/^[^/]+$/).parse(req.params.id);
  await groups().getForMember(gid,req.userId,true);
  if(!usesFirestoreCore()) return res.json((await db.query('SELECT i.user_id AS "userId",u.email FROM group_invitations i JOIN users u ON u.id=i.user_id WHERE i.group_id=$1',[gid])).rows);
  const invitations=(await firestore().collection('groups').doc(gid).collection('invitations').get()).docs;
  res.json(await Promise.all(invitations.map(async i=>({userId:i.id,email:(await firestore().collection('users').doc(i.id).get()).get('email')}))));
}));
membershipRoutes.post('/groups/:id/membership',route(async(req,res)=>{
  const gid=z.string().regex(/^[^/]+$/).parse(req.params.id);
  const cmd=actionInput.parse(req.body);
  const result=await (usesFirestoreCore()?fsCommand:sqlCommand)(gid,req.userId,cmd);
  for(const uid of result.removed) evictMember(gid,uid);
  emitGroup(gid,'group:updated',{});
  if(cmd.action==='invite' || cmd.action==='revoke') emitUser(result.target,'invitation:changed',{});
  res.json({ok:true});
}));
