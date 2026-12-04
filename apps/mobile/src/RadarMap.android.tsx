import React from 'react';
import { View } from 'react-native';
import TravelMap from './map/TravelMap.android';
import { validRadar } from './map/model';
import type { RadarData } from './types';
import { Notice } from './ui';

export default function RadarMap({ radar, latitude, longitude, frameIndex }: { radar: RadarData; latitude: number; longitude: number; frameIndex: number }) {
  if (!validRadar(radar, frameIndex)) return <Notice warning>Chưa có khung radar hợp lệ. Không có dữ liệu không có nghĩa là không mưa.</Notice>;
  return <View style={{ height: 430, overflow: 'hidden', borderRadius: 16 }}>
    <TravelMap city={{ id: 'radar', name: 'Radar mưa', latitude, longitude, imageUrl: '' }} places={[]} onSelect={() => {}} radar={radar} frameIndex={frameIndex} initialZoom={7} />
  </View>;
}
