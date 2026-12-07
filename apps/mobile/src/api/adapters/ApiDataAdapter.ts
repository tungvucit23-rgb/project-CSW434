import { io } from 'socket.io-client';
import { httpRequest } from '../client/http';
import { managedSession } from '../client/sessionRequest';
import { sessionRequest } from '../client/sessionRequest';
import { DataError } from '../contracts/adapter';
import type { DataAdapter, DataSubscription, SubscriptionOptions } from '../contracts/adapter';
export class ApiDataAdapter implements DataAdapter {
  readonly source = 'api' as const;
  constructor(private readonly getUrl: () => string, private readonly bearer = async (token: string, _force = false) => token) {}
  request<T>(path: string, token: string | null, method = 'GET', body?: unknown, timeoutMs = 45000, signal?: AbortSignal) {
    const origin = this.getUrl();
    const send = (idToken: string | null) => httpRequest<T>(origin, path, idToken, method, body, timeoutMs, signal);
    if (!token || !managedSession(token)) return send(token);
    return sessionRequest(force => this.bearer(token, force), send, error => error instanceof DataError && error.status === 401 && error.code !== 'INVALID_CREDENTIALS');
  }
  subscribe({ token, groupId, onEvent, onStatus }: SubscriptionOptions): DataSubscription {
    onStatus('connecting');
    const client = io(this.getUrl(), { auth: callback => {
      void this.bearer(token).then(value => callback({ token: value }), () => callback({}));
    }, transports: ['websocket', 'polling'], reconnectionDelayMax: 10000 });
    client.on('disconnect', reason => { if (reason === 'io server disconnect' && managedSession(token)) client.connect(); });
    client.on('connect', () => {
      const ready = () => { onStatus('connected'); onEvent({ name: 'resync', groupId: groupId || undefined }); };
      if (!groupId) ready();
      else client.emit('group:join', { groupId }, (ack: { ok: boolean }) => ack?.ok ? ready() : onStatus('disconnected'));
    });
    client.on('disconnect', () => onStatus('reconnecting'));
    client.on('connect_error', () => onStatus('reconnecting'));
    for (const name of ['membership:changed','invitation:changed']) client.on(name, payload => onEvent({name, groupId:payload?.groupId}));
    ['place:feedback', 'group:updated', 'wishlist:updated', 'comment:created', 'comment:updated', 'comment:deleted', 'comment:typing', 'plan:created', 'plan:updated', 'plan:applied', 'weather:updated', 'alert:created', 'notification:created', 'activity:created'].forEach(name => client.on(name, payload => onEvent({ name, groupId: payload?.groupId, payload })));
    return {
      typing: target => { if (groupId && client.connected) client.emit('comment:typing', { ...target, groupId }); },
      close: () => { if (groupId && client.connected) client.emit('group:leave', { groupId }); client.removeAllListeners(); client.disconnect(); },
    };
  }
}
