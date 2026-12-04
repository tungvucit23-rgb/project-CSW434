import { mappable, validRadar, type TravelMapProps } from './model';
import { activityMarker } from './placeActivity';

export function createMapPayload(props: TravelMapProps) {
  return {
    channel: 'di-chung-map',
    type: 'update',
    city: props.city,
    places: props.places.filter(mappable).map(({ id, name, category, latitude, longitude }) => {
      const activity = props.placeActivity?.[id];
      return { id, name, category, latitude, longitude, ...activityMarker(activity), ratingAverage: typeof activity?.ratingAverage === 'number' && Number.isFinite(activity.ratingAverage) ? Math.max(1, Math.min(5, activity.ratingAverage)) : null, commentCount: Number.isFinite(activity?.commentCount) ? Math.max(0, Math.floor(activity!.commentCount)) : 0 };
    }),
    selectedId: props.selectedId,
    fitKey: props.fitKey || 0,
    focusKey: props.focusKey || 0,
    initialZoom: props.initialZoom || 12,
    markerLabels: props.markerLabels || {},
    routeSegments: props.routeSegments || [],
    radarUrl: validRadar(props.radar, props.frameIndex)
      ? `${props.radar!.host}${props.radar!.frames[props.frameIndex || 0].path}/256/{z}/{x}/{y}/2/1_1.png`
      : '',
  };
}

// The payload stays data even when a destination name contains JavaScript/HTML.
export function mapUpdateScript(props: TravelMapProps) {
  const payload = JSON.stringify(createMapPayload(props)).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `window.dispatchEvent(new MessageEvent('message', {data:${payload}}));true;`;
}

export function mapMessage(raw: string): { type: 'ready' | 'tileloaded' | 'tilesloaded' | 'tileerror' | 'radarerror' | 'select'; id?: string } | null {
  try {
    const value = JSON.parse(raw);
    if (value?.channel !== 'di-chung-map' || !['ready', 'tileloaded', 'tilesloaded', 'tileerror', 'radarerror', 'select'].includes(value.type)) return null;
    if (value.type === 'select' && typeof value.id !== 'string') return null;
    return value;
  } catch {
    return null;
  }
}
