import { documentHtml } from "./leafletDocument";
import { createMapPayload } from "./mapBridge";
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Button, Notice } from '../ui';
import { TravelMapProps } from './model';

// The sandbox has no same-origin privileges. Messages are accepted only from this iframe.

export default function TravelMap(props: TravelMapProps) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [tilesLoaded, setTilesLoaded] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(props); latest.current = props;
  const payload = useMemo(() => createMapPayload(props), [props.city, props.places, props.selectedId, props.fitKey, props.focusKey, props.markerLabels, props.routeSegments, props.radar, props.frameIndex, props.initialZoom, props.placeActivity]);
  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || e.data?.channel !== 'di-chung-map') return;
      if (e.data.type === 'ready') { setReady(true); setError(''); }
      if (e.data.type === 'tileloaded') setTilesLoaded(true);
      if (e.data.type === 'select' && latest.current.places.some(p => p.id === e.data.id)) latest.current.onSelect(e.data.id);
      if (e.data.type === 'tileerror') setError('Không tải được nền bản đồ. Kiểm tra kết nối rồi thử lại.');
      if (e.data.type === 'radarerror') setError('Không tải được tile radar; không suy ra là trời không mưa.');
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);
  useEffect(() => { if (ready) ref.current?.contentWindow?.postMessage(payload, '*'); }, [ready, payload]);
  useEffect(() => { const t = setTimeout(() => { if (!ready) setError('Không tải được thư viện bản đồ. Thử tải lại; danh sách điểm đến vẫn hoạt động.'); }, 18000); return () => clearTimeout(t); }, [ready, attempt]);
  useEffect(() => { if (!ready || tilesLoaded) return; const t = setTimeout(() => setError('Chưa tải được nền bản đồ. Marker và danh sách vẫn hoạt động; kiểm tra kết nối rồi thử lại.'), 18000); return () => clearTimeout(t); }, [ready, tilesLoaded, attempt]);
  return <View style={{ flex: 1 }}>
    {React.createElement('iframe', { key: attempt, ref, title: 'Bản đồ du lịch tương tác', srcDoc: documentHtml, sandbox: 'allow-scripts allow-popups', style: { width: '100%', height: '100%', border: 0 } })}
    {(!ready || error) && <View style={{ position: 'absolute', bottom: 30, left: 20, right: 20, maxWidth: 440, gap: 8 }}><Notice warning={!!error}>{error || 'Đang tải bản đồ…'}</Notice>{!!error && <Button label="Thử lại bản đồ" onPress={() => { setReady(false); setTilesLoaded(false); setError(''); setAttempt(n => n + 1); }} />}</View>}
  </View>;
}


