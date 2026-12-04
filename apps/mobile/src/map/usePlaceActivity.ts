import { useEffect, useState } from 'react';
import { cacheIdentity, request } from '../api';
import type { GroupPlaceActivity, PlaceActivity } from '../types';

const empty: Record<string, PlaceActivity> = {};
export function usePlaceActivity(groupId: string | null, token: string | null, revision: number) {
  const key = `${cacheIdentity()}:${token}:${groupId}`;
  const [state, setState] = useState<{ key: string; byId: Record<string, PlaceActivity>; error: string }>({ key: '', byId: empty, error: '' });
  useEffect(() => {
    if (!groupId || !token) return;
    const controller = new AbortController();
    request<GroupPlaceActivity>(`/groups/${encodeURIComponent(groupId)}/place-activity`, token, 'GET', undefined, 15000, controller.signal)
      .then(data => {
        if (!controller.signal.aborted && data.groupId === groupId) setState({ key, byId: Object.fromEntries(data.places.map(item => [item.placeId, item])), error: '' });
      }).catch(reason => { if (!controller.signal.aborted) setState({ key, byId: empty, error: reason instanceof Error ? reason.message : 'Chưa tải được tương tác của nhóm.' }); });
    return () => controller.abort();
  }, [key, revision]);
  return state.key === key && groupId && token ? state : { byId: empty, error: '' };
}
