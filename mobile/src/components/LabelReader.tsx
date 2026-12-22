// mobile/src/components/LabelReader.tsx
import React, { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { productsApi } from '../api/endpoints';
import { Text, useTheme } from '../theme/Theme';
import { Dugme } from './Dugme';

// FR-4.4.6, LOC-6.3.7 — photograph to draft only.
export function LabelReader({ disabled, onUse }: { disabled: boolean; onUse: (text: string) => void }) {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const [issue, setIssue] = useState('');
  async function read(camera: boolean) {
    if (busy || disabled) return;
    setBusy(true);
    setIssue('');
    try {
      const picker = require('expo-image-picker') as typeof import('expo-image-picker');
      const { prepareImage, imageForm, discardTemp } = require('../utils/image') as typeof import('../utils/image');
      if (camera && !(await picker.requestCameraPermissionsAsync()).granted) {
        setIssue(t('product.permission'));
        return;
      }
      const result = camera ? await picker.launchCameraAsync({ mediaTypes: ['images'] })
        : await picker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      if (result.canceled) return;
      const { uri, width, height } = result.assets[0];
      let jpg: string | undefined;
      try {
        jpg = await prepareImage(uri, width, height);
        const data = await productsApi.readLabel(await imageForm(jpg));
        setDraft(data.text);
      } finally {
        if (jpg) await discardTemp(jpg);
        await discardTemp(uri);
      }
    } catch {
      setIssue(t('product.readFail'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: 8 }}>
      {draft ? <>
        <Text style={{ color: palette.warning }}>{t('product.confirmText')}</Text>
        <Text selectable>{draft}</Text>
        <Dugme disabled={disabled} label={t('product.useDraft')} onPress={() => { onUse(draft); setDraft(''); }} />
        <Dugme variant="link" label={t('product.cancelDraft')} onPress={() => setDraft('')} />
      </> : <View style={{ flexDirection: 'row', gap: 8 }}>
        <Dugme style={{ flex: 1 }} variant="secondary" disabled={disabled || busy} loading={busy}
          label={t('product.readCamera')} onPress={() => read(true)} />
        <Dugme style={{ flex: 1 }} variant="secondary" disabled={disabled || busy}
          label={t('product.readGallery')} onPress={() => read(false)} />
      </View>}
      {!!issue && <Text accessibilityRole="alert" style={{ color: palette.danger }}>{issue}</Text>}
    </View>
  );
}
