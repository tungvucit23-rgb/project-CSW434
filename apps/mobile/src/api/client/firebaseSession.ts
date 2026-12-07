import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, initializeAuth, inMemoryPersistence, signInWithEmailAndPassword, signOut, type Auth, type Persistence } from 'firebase/auth';
import * as authSdk from 'firebase/auth';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { DataError } from '../contracts/adapter';

const projectId = process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
const emulator = process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL;
export const firebaseConfigured = Boolean(projectId && apiKey);
const prefix = 'firebase-session:';
import { managedSession } from './sessionRequest';
export { managedSession };
let auth: Auth | undefined;
let currentHandle: string | null = null;
let version = 0;
let pending: { user: object; force: boolean; result: Promise<string> } | undefined;

function client() {
  if (auth) return auth;
  if (!firebaseConfigured) throw Error('Thiếu cấu hình Firebase trên ứng dụng.');
  let persistence: Persistence = Platform.OS === 'web' ? authSdk.indexedDBLocalPersistence : inMemoryPersistence;
  if (Platform.OS !== 'web') {
    // The React Native export is selected by Metro. SecureStore keys cannot include colons.
    const sdk = authSdk as typeof authSdk & { getReactNativePersistence(store: object): Persistence };
    const key = (s: string) => 'fb.' + Array.from(s, c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
    persistence = sdk.getReactNativePersistence({
      getItem: (k: string) => SecureStore.getItemAsync(key(k)),
      setItem: (k: string, value: string) => SecureStore.setItemAsync(key(k), value),
      removeItem: (k: string) => SecureStore.deleteItemAsync(key(k)),
    });
  }
  auth = initializeAuth(initializeApp({ projectId, apiKey }, 'di-chung-mobile'), { persistence });
  if (emulator && process.env.EXPO_PUBLIC_APP_ENV !== 'production') connectAuthEmulator(auth, emulator, { disableWarnings: true });
  return auth;
}
export async function signInManaged(email: string, password: string) {
  const result = await signInWithEmailAndPassword(client(), email, password);
  currentHandle = prefix + result.user.uid + ':' + Date.now() + ':' + ++version;
  return currentHandle;
}
export async function restoreManaged(handle: string) {
  const service = client();
  await service.authStateReady();
  if (!service.currentUser || !handle.startsWith(prefix + service.currentUser.uid + ':')) return false;
  currentHandle = handle;
  return true;
}
export async function closeManaged() {
  currentHandle = null;
  pending = undefined;
  if (auth) await signOut(auth);
}
export async function bearer(handle: string, force = false): Promise<string> {
  if (!managedSession(handle)) return handle;
  const user = auth?.currentUser;
  const invalid = () => new DataError('SESSION_EXPIRED', 'Phiên đã hết hạn. Vui lòng đăng nhập lại.', 401);
  if (!user || handle !== currentHandle) throw invalid();
  if (pending?.user === user && (!force || pending.force)) return pending.result;
  if (pending?.user === user) {
    await pending.result;
    return bearer(handle, force);
  }
  if (currentHandle !== handle || auth?.currentUser !== user) throw invalid();
  const result = user.getIdToken(force).then(value => {
    if (currentHandle !== handle || auth?.currentUser !== user) throw invalid();
    return value;
  }).catch(error => {
    if (error instanceof DataError || ['auth/user-disabled','auth/user-token-expired','auth/invalid-user-token','auth/user-not-found'].includes(error?.code)) throw invalid();
    throw new DataError('AUTH_UNAVAILABLE', 'Chưa kết nối được Firebase. Vui lòng thử lại.', 503);
  }).finally(() => { if (pending?.result === result) pending = undefined; });
  pending = { user, force, result };
  return result;
}
