// mobile/src/components/ServerReady.tsx — FR-4.13.5, SI-3.3.2, CI-3.4.12
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { API_BASE_URL, TIMEOUT_CONNECT_MS } from '../api/config';
import { Text, useTheme } from '../theme/Theme';
import { Mark } from './Mark';
import { Dugme } from './Dugme';

const endpoint = API_BASE_URL + '/health';

// Only retry the public health check. Never replay a login, registration or upload.
export function ServerReady({ children }: React.PropsWithChildren) {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<'checking' | 'waiting' | 'ready' | 'failed'>('checking');

  useEffect(() => {
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let request: AbortController | undefined;
    const started = Date.now();
    const slow = setTimeout(() => setState('waiting'), 3000);
    async function probe() {
      const controller = new AbortController();
      request = controller;
      const timer = setTimeout(() => controller.abort(), TIMEOUT_CONNECT_MS);
      try {
        const response = await fetch(endpoint, {
          headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
          signal: controller.signal,
        });
        if (response.ok && (await response.json()).status === 'ok') {
          clearTimeout(slow);
          if (active) setState('ready');
          return;
        }
      } catch {
        // A sleeping service can time out or briefly return a loading page.
      } finally {
        clearTimeout(timer);
      }
      if (!active) return;
      if (Date.now() - started >= 80000) {
        clearTimeout(slow);
        setState('failed');
      } else {
        retry = setTimeout(probe, 3000);
      }
    }
    void probe();
    return () => {
      active = false;
      clearTimeout(slow);
      clearTimeout(retry);
      request?.abort();
    };
  }, [attempt]);

  if (state === 'ready') return <>{children}</>;
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 28, gap: 16 }}>
      <View style={{ alignItems: 'center' }}><Mark size={72} /></View>
      <Text style={{ fontSize: 23, fontWeight: '700', textAlign: 'center' }}>
        {t('common.appName')}
      </Text>
      {state !== 'failed' && <ActivityIndicator color={palette.action} />}
      <Text accessibilityLiveRegion="polite" style={{ textAlign: 'center', color: palette.textMuted, lineHeight: 22 }}>
        {t(`connection.${state}`)}
      </Text>
      {state === 'failed' && (
        <Dugme label={t('common.retry')} onPress={() => {
          setState('checking');
          setAttempt(previous => previous + 1);
        }} />
      )}
      {state !== 'checking' && (
        <Dugme variant="link" label={t('connection.checkBrowser')}
          onPress={() => { void Linking.openURL(endpoint).catch(() => {}); }} />
      )}
    </View>
  );
}
