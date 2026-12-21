// mobile/src/components/PresentationAI.tsx
import React, { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { get } from '../api/client';
import { Text, useTheme } from '../theme/Theme';

type Props = {
  kind: 'question' | 'meal';
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
};

export function PresentationAI({ kind, value, onChange, disabled }: Props) {
  const { t } = useTranslation();
  const { palette } = useTheme();
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (process.env.EXPO_PUBLIC_PRESENTATION !== 'true') return;
    let active = true;
    get<{ presentation_ai?: boolean }>('/health')
      .then((data) => { if (active) setAvailable(data.presentation_ai === true); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  if (!available) return null;
  const label = t(kind === 'meal' ? 'demoAI.meal' : 'demoAI.question');
  const notice = t(kind === 'meal' ? 'demoAI.notice' : 'demoAI.chatNotice');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '600' }}>{label}</Text>
        <Text style={{ color: palette.textMuted, fontSize: 13, lineHeight: 18 }}>
          {notice}
        </Text>
      </View>
      <Switch accessibilityLabel={label} accessibilityHint={notice} disabled={disabled}
        value={value} onValueChange={onChange} trackColor={{ true: palette.primary }} />
    </View>
  );
}
