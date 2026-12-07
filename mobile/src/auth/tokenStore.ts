// mobile/src/auth/tokenStore.ts — SI-3.3.7, CI-3.4.7
/**
 * SI-3.3.7: erişim ve yenileme jetonları işletim sisteminin güvenli deposunda
 * (iOS Keychain / Android Keystore, expo-secure-store) tutulur; AsyncStorage kullanılmaz.
 * Bellekteki kopya her istekte depodan okumayı önler.
 */
import * as SecureStore from 'expo-secure-store';

const ACCESS_KEY = 'hb.access_token';
const REFRESH_KEY = 'hb.refresh_token';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

let cache: TokenPair | null = null;

export async function loadTokens(): Promise<TokenPair | null> {
  if (cache) {
    return cache;
  }
  const [accessToken, refreshToken] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_KEY),
    SecureStore.getItemAsync(REFRESH_KEY),
  ]);
  cache = accessToken && refreshToken ? { accessToken, refreshToken } : null;
  return cache;
}

export async function saveTokens(tokens: TokenPair): Promise<void> {
  cache = tokens;
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_KEY, tokens.accessToken, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    }),
    SecureStore.setItemAsync(REFRESH_KEY, tokens.refreshToken, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    }),
  ]);
}

export async function clearTokens(): Promise<void> {
  cache = null;
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_KEY),
    SecureStore.deleteItemAsync(REFRESH_KEY),
  ]);
}
