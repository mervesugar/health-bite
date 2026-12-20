// mobile/src/components/UyumRozeti.tsx — UI-3.1.5, UI-3.1.16, FR-4.5.6
/** Sonuç rozeti: ikon + renk + metin her zaman birlikte (renk tek başına anlam taşımaz). */
import { Text, themed, useTheme } from '../theme/Theme';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { resultStyle, type ResultLevel } from '../theme/tokens';

interface Props {
  result: ResultLevel;
  size?: 'sm' | 'md';
}

export function UyumRozeti({ result, size = 'md' }: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: colors } = useTheme();
  const { t } = useTranslation();
  const style = {...resultStyle[result], color: result==='UYGUN'?colors.success:result==='DIKKAT'?colors.warning:colors.danger};
  const label = t(style.labelKey);
  const fontSize = size === 'sm' ? 13 : 15;
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={t('a11y.result', { result: label })}
      style={[styles.row,{backgroundColor:style.color+'12',padding:5,borderRadius:12}]}
      testID={`rozet-${result}`}
    >
      <View style={[styles.icon, { borderColor: style.color, width: fontSize + 6, height: fontSize + 6 }]}>
        <Text style={[styles.iconText, { color: style.color, fontSize: fontSize - 2 }]}>{style.icon}</Text>
      </View>
      <Text style={[styles.label, { color: style.color, fontSize }]}>{label}</Text>
    </View>
  );
}

const useStyles = themed(colors => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  icon: { borderWidth: 1.5, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontWeight: '700' },
  label: { fontWeight: '600' },
}));
