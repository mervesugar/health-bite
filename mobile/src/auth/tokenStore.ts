// mobile/src/auth/tokenStore.ts — SI-3.3.7, CI-3.4.7
/**
 * SI-3.3.7: erişim ve yenileme jetonları işletim sisteminin güvenli deposunda
 * (iOS Keychain / Android Keystore, expo-secure-store) tutulur; AsyncStorage kullanılmaz.
 * Bellekteki kopya her istekte depodan okumayı önler.
 *
 * Web (yalnızca sunum/demo için `expo start --web`): tarayıcıda Keychain/Keystore yoktur ve
 * expo-secure-store web'de çalışmaz. Jetonlar sekme kapanınca silinen sessionStorage'da tutulur;
 * kalıcı localStorage kullanılmaz.
 */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const ACCESS_KEY = 'hb.access_token';
const REFRESH_KEY = 'hb.refresh_token';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

let cache: TokenPair | null = null;

const isWeb = Platform.OS === 'web';

function webStorage(): Storage | null {
  return typeof globalThis.sessionStorage === 'undefined' ? null : globalThis.sessionStorage;
}

async function getItem(key: string): Promise<string | null> {
  if (isWeb) {
    return webStorage()?.getItem(key) ?? null;
  }
  return SecureStore.getItemAsync(key);
}

async function setItem(key: string, value: string): Promise<void> {
  if (isWeb) {
    webStorage()?.setItem(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

async function deleteItem(key: string): Promise<void> {
  if (isWeb) {
    webStorage()?.removeItem(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function loadTokens(): Promise<TokenPair | null> {
  if (cache) {
    return cache;
  }
  const [accessToken, refreshToken] = await Promise.all([
    getItem(ACCESS_KEY),
    getItem(REFRESH_KEY),
  ]);
  cache = accessToken && refreshToken ? { accessToken, refreshToken } : null;
  return cache;
}

export async function saveTokens(tokens: TokenPair): Promise<void> {
  cache = tokens;
  await Promise.all([
    setItem(ACCESS_KEY, tokens.accessToken),
    setItem(REFRESH_KEY, tokens.refreshToken),
  ]);
}

export async function clearTokens(): Promise<void> {
  cache = null;
  await Promise.all([
    deleteItem(ACCESS_KEY),
    deleteItem(REFRESH_KEY),
  ]);
}
