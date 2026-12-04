import React, { useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Button, Notice, Txt } from '../ui';
import { documentHtml } from './leafletDocument';
import { mapMessage, mapUpdateScript } from './mapBridge';
import type { TravelMapProps } from './model';

const source = { html: documentHtml, baseUrl: 'about:blank' };

export default function TravelMap(props: TravelMapProps) {
  const ref = useRef<WebView>(null);
  const latest = useRef(props); latest.current = props;
  const [ready, setReady] = useState(false);
  const [tilesLoaded, setTilesLoaded] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (ready) ref.current?.injectJavaScript(mapUpdateScript(props));
  }, [ready, props.city, props.places, props.selectedId, props.fitKey, props.focusKey, props.markerLabels, props.routeSegments, props.radar, props.frameIndex, props.initialZoom, props.placeActivity]);
  useEffect(() => {
    if (ready && tilesLoaded) return;
    const timer = setTimeout(() => setError(ready
      ? 'Chưa tải được nền bản đồ. Kiểm tra mạng rồi thử lại; danh sách điểm đến vẫn hoạt động.'
      : 'Chưa mở được bản đồ. Hãy thử tải lại.'), 18000);
    return () => clearTimeout(timer);
  }, [ready, tilesLoaded, attempt]);

  return <View style={{ flex: 1 }}>
    <WebView
      key={attempt}
      ref={ref}
      source={source}
      style={{ flex: 1, backgroundColor: '#e8efe6' }}
      originWhitelist={['*']}
      applicationNameForUserAgent="DiChung/1.0 (vn.dichung.travel)"
      javaScriptEnabled
      cacheEnabled
      mixedContentMode="never"
      allowFileAccess={false}
      allowFileAccessFromFileURLs={false}
      allowUniversalAccessFromFileURLs={false}
      thirdPartyCookiesEnabled={false}
      javaScriptCanOpenWindowsAutomatically={false}
      setSupportMultipleWindows={false}
      scrollEnabled={false}
      overScrollMode="never"
      textZoom={100}
      onShouldStartLoadWithRequest={({ url }) => {
        if (url === 'about:blank') return true;
        if (url === 'https://www.openstreetmap.org/copyright' || url === 'https://carto.com/attributions') void Linking.openURL(url);
        return false;
      }}
      onError={() => setError('Không mở được bản đồ. Hãy thử tải lại.')}
      onRenderProcessGone={() => { setReady(false); setError('Bản đồ đã tạm dừng. Hãy tải lại để tiếp tục.'); }}
      onMessage={event => {
        const message = mapMessage(event.nativeEvent.data);
        if (!message) return;
        if (message.type === 'ready') { setReady(true); setError(''); }
        if (message.type === 'tileloaded') { setTilesLoaded(true); setError(current => current.includes('nền bản đồ') ? '' : current); }
        if (message.type === 'tileerror') setError('Không tải được nền bản đồ. Kiểm tra mạng rồi thử lại.');
        if (message.type === 'radarerror') setError('Chưa tải được ảnh radar. Không có ảnh không có nghĩa là không mưa.');
        if (message.type === 'select' && latest.current.places.some(place => place.id === message.id)) latest.current.onSelect(message.id!);
      }}
    />
    <View style={{ backgroundColor: '#fff', alignItems: 'center', paddingVertical: 3 }}>
      <Txt size={10}>© OpenStreetMap contributors</Txt>
    </View>
    {(!ready || error) && <View style={{ position: 'absolute', bottom: 34, left: 20, right: 20, maxWidth: 440, gap: 8 }}>
      <Notice warning={!!error}>{error || 'Đang tải bản đồ…'}</Notice>
      {!!error && <Button label="Thử lại bản đồ" onPress={() => { setReady(false); setTilesLoaded(false); setError(''); setAttempt(value => value + 1); }} />}
    </View>}
  </View>;
}
