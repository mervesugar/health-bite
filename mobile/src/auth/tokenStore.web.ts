// mobile/src/auth/tokenStore.web.ts — SI-3.3.7, CI-3.4.7
/**
 * Browser preview adapter: the browser has no iOS Keychain/Android Keystore,
 * so tokens live only in memory and are cleared on reload. Native builds use
 * tokenStore.ts and OS secure storage as required by SI-3.3.7.
 */
import type { TokenPair } from './tokenStore';

let cache: TokenPair | null = null;

export async function loadTokens(): Promise<TokenPair | null> {
  return cache;
}

export async function saveTokens(tokens: TokenPair): Promise<void> {
  cache = tokens;
}

export async function clearTokens(): Promise<void> {
  cache = null;
}
