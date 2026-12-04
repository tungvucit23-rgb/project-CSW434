import React, { useMemo, useRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import type { PlaceComment } from '../types';
import { Avatar, Button, C, date, hour, Row, Txt } from '../ui';
import { conversationOrder } from './chatModel';

export default function PlaceChat({ comments, userId, busy, hasOlder, onOlder, onEdit, onDelete }: {
  comments: PlaceComment[]; userId?: string; busy: string; hasOlder: boolean;
  onOlder: () => void; onEdit: (comment: PlaceComment) => void; onDelete: (comment: PlaceComment) => void;
}) {
  const scroll = useRef<ScrollView>(null);
  const follow = useRef(true);
  const ordered = useMemo(() => conversationOrder(comments), [comments]);
  return <View style={{ gap: 8 }}>
    <Row style={{ justifyContent: 'space-between' }}><Txt bold>Trò chuyện tại địa điểm</Txt><Txt size={11} color={C.muted}>Riêng trong nhóm</Txt></Row>
    <ScrollView ref={scroll} nestedScrollEnabled keyboardShouldPersistTaps="handled" accessibilityLabel="Hội thoại về địa điểm" style={{ height: 290, backgroundColor: '#EDF3EE', borderRadius: 18 }} contentContainerStyle={{ padding: 12, gap: 12, flexGrow: 1 }} scrollEventThrottle={100}
      onScroll={event => { const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent; follow.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 70; }}
      onContentSizeChange={() => { if (follow.current) scroll.current?.scrollToEnd({ animated: false }); }}>
      {hasOlder && <Button label="Tin nhắn cũ hơn" variant="ghost" disabled={!!busy} loading={busy === 'more'} onPress={() => { follow.current = false; onOlder(); }} />}
      {!ordered.length && <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 }}><Txt color={C.muted} size={13}>Chưa có tin nhắn. Bắt đầu trò chuyện cùng nhóm nhé.</Txt></View>}
      {ordered.map(comment => {
        const mine = comment.userId === userId;
        return <View key={comment.id} testID={mine ? 'chat-message-own' : 'chat-message-other'} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '90%', gap: 4 }}>
          <Row style={{ alignItems: 'flex-end', gap: 6 }}>
            {!mine && <Avatar name={comment.userName} color={comment.avatarColor} size={27} />}
            <View style={{ flexShrink: 1, gap: 4, borderRadius: 16, borderBottomRightRadius: mine ? 4 : 16, borderBottomLeftRadius: mine ? 16 : 4, padding: 12, backgroundColor: mine ? C.green : C.white }}>
              <Txt bold size={11} color={mine ? '#DAEEE1' : C.green}>{mine ? 'Bạn' : comment.userName}</Txt>
              <Txt size={13} color={mine ? C.white : C.text}>{comment.content}</Txt>
              <Txt size={9} color={mine ? '#DAEEE1' : C.muted}>{date(comment.createdAt)} · {hour(comment.createdAt)}{comment.editedAt ? ' · đã sửa' : ''}</Txt>
            </View>
          </Row>
          {mine && <Row style={{ justifyContent: 'flex-end', gap: 4 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Sửa bình luận địa điểm" disabled={!!busy} onPress={() => onEdit(comment)} style={{ minHeight: 44, padding: 8 }}><Txt size={10} color={C.green}>Sửa</Txt></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Xóa bình luận địa điểm" disabled={!!busy} onPress={() => onDelete(comment)} style={{ minHeight: 44, padding: 8 }}><Txt size={10} color={C.red}>Xóa</Txt></Pressable>
          </Row>}
        </View>;
      })}
    </ScrollView>
  </View>;
}
