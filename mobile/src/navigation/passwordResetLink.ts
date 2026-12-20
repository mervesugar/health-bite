// mobile/src/navigation/passwordResetLink.ts — FR-4.1.6, CI-3.4.13
import { useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';

const RESET_PATH = '/parola-sifirla';

export interface PasswordResetLink {
  token: string | null;
}

/** One server-issued opaque token; duplicates and malformed URLs never reach the API. */
export function readPasswordResetToken(path: string, search: string): PasswordResetLink | null {
  if (path !== RESET_PATH && path !== RESET_PATH + '/') {
    return null;
  }
  try {
    const [token, ...duplicates] = new URLSearchParams(search).getAll('token');
    return { token: token && duplicates.length === 0 && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null };
  } catch {
    // React Native may reject malformed percent-encoding instead of replacing it.
    return { token: null };
  }
}

export function readNativePasswordResetLink(url: string): PasswordResetLink | null {
  const match = /^healthbite:\/\/(?:\/)?(parola-sifirla\/?)(\?[^#]*)?(?:#.*)?$/i.exec(url);
  return match ? readPasswordResetToken('/' + match[1]!.toLowerCase(), match[2] ?? '') : null;
}

const initialWebLink = (): PasswordResetLink | null =>
  Platform.OS === 'web' && typeof window !== 'undefined'
    ? readPasswordResetToken(window.location.pathname, window.location.search)
    : null;

/** Holds the token only in memory, outside navigation state and secure storage. */
export function usePasswordResetLink(): [PasswordResetLink | null, () => void] {
  const [link, setLink] = useState(initialWebLink);

  useEffect(() => {
    if (Platform.OS === 'web') {
      // Keep the token out of browser history/referrers while the form is open.
      if (typeof window !== 'undefined' && initialWebLink() && window.location.search) {
        window.history.replaceState(window.history.state, '', window.location.pathname);
      }
      return;
    }
    let active = true;
    let receivedEvent = false;
    const onUrl = (url: string): boolean => {
      const next = readNativePasswordResetLink(url);
      if (!next) {
        return false;
      }
      setLink(next);
      return true;
    };
    const subscription = Linking.addEventListener('url', ({ url }) => {
      receivedEvent = onUrl(url) || receivedEvent;
    });
    void Linking.getInitialURL().then((url) => {
      if (active && !receivedEvent && url) {
        onUrl(url);
      }
    }).catch(() => {});
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const dismiss = (): void => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' &&
        (window.location.pathname === RESET_PATH || window.location.pathname === RESET_PATH + '/')) {
      window.history.replaceState(window.history.state, '', '/');
    }
    setLink(null);
  };
  return [link, dismiss];
}
