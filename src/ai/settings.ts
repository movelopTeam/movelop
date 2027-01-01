import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { RELAY_URL } from '../config';
import { read, write } from '../projects';
import { PROVIDERS, type ProviderId } from './providers';

export type Choice = 'free' | ProviderId;

const CHOICE = 'ai:choice';
const CONSENT = 'ai:consent:nvidia'; // 코드를 받는 회사가 바뀌면 이름도 바꿔서 다시 동의받는다
const SESSION = 'ai_session';
const keyName = (id: ProviderId) => `ai_key_${id}`;

export const hasFree = RELAY_URL !== '';

export const loadKey = (id: ProviderId) => SecureStore.getItemAsync(keyName(id)).catch(() => null);
export const saveKey = (id: ProviderId, key: string) => SecureStore.setItemAsync(keyName(id), key);
export const removeKey = (id: ProviderId) => SecureStore.deleteItemAsync(keyName(id));

export async function loadConnected() {
  const keys = await Promise.all(PROVIDERS.map(({ id }) => loadKey(id)));
  return PROVIDERS.filter((_, index) => keys[index]).map(({ id }) => id);
}

// 지금 쓸 수 있는 선택만 돌려준다. 쓸 게 없으면 null
export async function loadChoice(): Promise<Choice | null> {
  const fallback = hasFree ? 'free' : null;
  const saved = await read<Choice>(CHOICE);
  if (!saved || saved === 'free') return fallback;
  return (await loadKey(saved)) ? saved : fallback;
}
export const saveChoice = (choice: Choice) => write(CHOICE, choice);

export const loadConsent = async () => (await read<boolean>(CONSENT)) ?? false;
export const saveConsent = () => write(CONSENT, true);

export const loadSession = () => SecureStore.getItemAsync(SESSION).catch(() => null);
export const saveSession = (session: string) =>
  SecureStore.setItemAsync(SESSION, session).catch(() => {});

// GitHub 연결이 끊기면 다시 로그인할 때 새로 받는다
export const clearSession = () => SecureStore.deleteItemAsync(SESSION).catch(() => {});

// 로그아웃하면 다음 사람이 이어 쓰지 않게 모두 지운다
export async function clearAI() {
  await Promise.all([
    AsyncStorage.multiRemove([CHOICE, CONSENT]),
    clearSession(),
    ...PROVIDERS.map(({ id }) => removeKey(id)),
  ]).catch(() => {});
}
