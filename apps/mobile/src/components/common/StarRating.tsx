import React from 'react';
import { Pressable, View } from 'react-native';
import { C, Icon, Txt } from '../../ui';

export const ratingLabels = ['', 'Rất không hài lòng', 'Chưa hài lòng', 'Bình thường', 'Hài lòng', 'Rất hài lòng'];

export function StarRating({ value, onChange, disabled }: { value: number; onChange: (value: number) => void; disabled?: boolean }) {
  return <View style={{ gap: 6 }}>
    <View accessibilityRole="radiogroup" accessibilityLabel="Chọn đánh giá từ 1 đến 5 sao" style={{ flexDirection: 'row', gap: 4 }}>
      {[1, 2, 3, 4, 5].map(star => <Pressable key={star} accessibilityRole="radio" accessibilityLabel={`Đánh giá ${star} sao`} accessibilityState={{ checked: value === star, disabled }} disabled={disabled} onPress={() => onChange(star)} style={{ minWidth: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center', opacity: disabled ? .6 : 1 }}>
        <Icon name={star <= value ? 'star' : 'star-outline'} color={star <= value ? C.amber : C.muted} size={30} />
      </Pressable>)}
    </View>
    <Txt size={12} color={C.muted}>{value ? `${value}/5 · ${ratingLabels[value]}` : 'Chọn số sao để đánh giá địa điểm'}</Txt>
  </View>;
}
