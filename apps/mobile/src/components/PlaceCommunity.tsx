import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { cacheIdentity, dataSource, request } from '../api';
import type { Group, PlaceFeedback, User } from '../types';
import { Button, C, Card, Icon, Input, Notice, Row, Txt } from '../ui';
import { StarRating } from './common/StarRating';
import PlaceChat from './PlaceChat';

export default function PlaceCommunity(props: { placeId: string; group: Pick<Group, 'id' | 'name'> | null; token: string | null; user: User | null; revision: number }) {
  if (!props.group) return <Notice>Chọn hoặc tạo nhóm cùng thành phố để đánh giá và bình luận địa điểm. Nội dung chỉ hiển thị trong nhóm đó.</Notice>;
  // A different account/source/place gets its own draft and request lifecycle.
  return <CommunityForm key={`${cacheIdentity()}:${props.token}:${props.group.id}:${props.placeId}`} {...props} group={props.group} />;
}

function CommunityForm({ placeId, group, token, user, revision }: { placeId: string; group: Pick<Group, 'id' | 'name'>; token: string | null; user: User | null; revision: number }) {
  const [data, setData] = useState<PlaceFeedback | null>(null);
  const [rating, setRating] = useState(0);
  const [content, setContent] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const ratingDirty = useRef(false);
  const alive = useRef(true);
  const actionLock = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const base = `/groups/${encodeURIComponent(group.id)}/places/${encodeURIComponent(placeId)}`;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    request<PlaceFeedback>(`${base}/feedback`, token, 'GET', undefined, 45000, controller.signal)
      .then(value => { if (!controller.signal.aborted) { setData(value); setError(''); if (!ratingDirty.current) setRating(value.rating.mine || 0); } })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [base, token, revision, attempt]);

  const mutate = async (action: string, task: () => Promise<void>, refetch = true) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setBusy(action); setError(''); setMessage('');
    try { await task(); if (alive.current && refetch) setAttempt(n => n + 1); }
    catch (e) { if (alive.current) setError(e instanceof Error ? e.message : 'Chưa gửi được. Hãy thử lại.'); }
    finally { actionLock.current = false; if (alive.current) setBusy(''); }
  };

  return <View style={{ gap: 12 }}>
    <Txt bold size={19}>Đánh giá & bình luận</Txt>
    <Txt size={12} color={C.muted}>{dataSource === 'mock'
      ? 'DEMO · Chia sẻ giữa các tài khoản mẫu trong phiên này; chưa đồng bộ thiết bị khác.'
      : `Chỉ thành viên nhóm ${group.name} xem được đánh giá và bình luận tại địa điểm này.`}</Txt>
    <Txt bold size={12}>Nhóm: {group.name}</Txt>
    {error && <Notice warning>{error}</Notice>}
    {message && <Notice>{message}</Notice>}
    {loading && !data && <ActivityIndicator color={C.green} accessibilityLabel="Đang tải đánh giá địa điểm" />}
    {!data && !loading && <Button label="Tải lại đánh giá" variant="secondary" onPress={() => { setError(''); setAttempt(n => n + 1); }} />}
    {data && <>
      <Card style={{ gap: 10 }}>
        <Row><Icon name="star" color={C.amber} /><Txt bold size={21}>{data.rating.average === null ? 'Chưa có đánh giá' : `${data.rating.average.toLocaleString('vi-VN')}/5`}</Txt><Txt size={12} color={C.muted}>{data.rating.count} lượt đánh giá</Txt></Row>
        <Txt bold size={13}>Đánh giá của bạn</Txt>
        <StarRating value={rating} disabled={!!busy} onChange={value => { ratingDirty.current = true; setRating(value); setMessage(''); }} />
        <Button label={data.rating.mine ? 'Cập nhật đánh giá' : 'Gửi đánh giá'} icon="star-outline" disabled={!rating || !!busy || rating === data.rating.mine} loading={busy === 'rating'} onPress={() => void mutate('rating', async () => {
          await request(`${base}/rating`, token, 'PUT', { rating });
          if (alive.current) { ratingDirty.current = false; setMessage(`Đã lưu đánh giá ${rating} sao của bạn.`); }
        })} />
        <Txt size={11} color={C.muted}>Mỗi thành viên có một đánh giá cho địa điểm trong nhóm này và có thể thay đổi số sao.</Txt>
      </Card>
      <PlaceChat comments={data.comments} userId={user?.id} busy={busy} hasOlder={!!data.nextCursor}
        onEdit={comment => { setEditing(comment.id); setContent(comment.content); setMessage(''); }}
        onDelete={comment => void mutate(comment.id, async () => {
          await request(`/comments/${encodeURIComponent(comment.id)}`, token, 'DELETE');
          if (alive.current) { if (editing === comment.id) { setEditing(null); setContent(''); } }
        })}
        onOlder={() => void mutate('more', async () => {
          const next = await request<PlaceFeedback>(`${base}/feedback?cursor=${encodeURIComponent(data.nextCursor!)}`, token);
          if (alive.current) setData(current => current ? { ...next, comments: [...current.comments, ...next.comments.filter(c => !current.comments.some(old => old.id === c.id))] } : next);
        }, false)} />
      <Card style={{ gap: 10 }}>
        <Input label={editing ? 'Chỉnh sửa bình luận địa điểm' : 'Bình luận về địa điểm'} value={content} onChange={setContent} placeholder="Chia sẻ trải nghiệm hoặc góp ý của bạn…" multiline />
        <Txt size={11} color={content.trim().length > 2000 ? C.red : C.muted}>{content.trim().length}/2.000 ký tự</Txt>
        <Row><Button label={editing ? 'Lưu bình luận' : 'Gửi bình luận địa điểm'} icon="send-outline" disabled={!content.trim() || content.trim().length > 2000 || !!busy} loading={busy === 'comment'} onPress={() => void mutate('comment', async () => {
          const submitted = content.trim();
          await request(editing ? `/comments/${encodeURIComponent(editing)}` : `/groups/${encodeURIComponent(group.id)}/comments`, token, editing ? 'PATCH' : 'POST', editing ? { content: submitted } : { placeId, content: submitted });
          if (alive.current) { setContent(current => current.trim() === submitted ? '' : current); setEditing(null); setMessage(editing ? 'Đã cập nhật bình luận.' : 'Đã gửi bình luận cho nhóm.'); }
        })} />{editing && <Button label="Hủy sửa bình luận" variant="ghost" disabled={!!busy} onPress={() => { setEditing(null); setContent(''); }} />}</Row>
      </Card>
    </>}
  </View>;
}
