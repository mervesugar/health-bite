// mobile/src/utils/announcementSource.ts — FR-4.10.6
import { useRef, useState } from 'react';
import { Alert, Linking } from 'react-native';
import { useTranslation } from 'react-i18next';

// Older servers still return /TaklitTagsis, which displays the ministry error page.
export const ministryUrl = 'https://guvenilirgida.tarimorman.gov.tr/GuvenilirGida/gkd/taklitVeyaTagsis?siteYayinDurumu=True';

export function useMinistryLink() {
  const { t } = useTranslation();
  const active = useRef(false);
  const [checking, setChecking] = useState(false);
  const openMinistry = async () => {
    if (active.current) return;
    active.current = true;
    setChecking(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(ministryUrl, { signal: controller.signal, credentials: 'omit' });
      const html = await response.text();
      if (!response.ok || /request rejected|requested url was rejected|support id|access denied/i.test(html)
          || !/taklit.{0,40}ta[gğ][şs]i[şs]/i.test(html)) {
        throw new Error();
      }
      await Linking.openURL(ministryUrl);
    } catch {
      Alert.alert(t('announcements.unavailable'), ministryUrl);
    } finally {
      clearTimeout(timer);
      active.current = false;
      setChecking(false);
    }
  };
  return { openMinistry, checking };
}
