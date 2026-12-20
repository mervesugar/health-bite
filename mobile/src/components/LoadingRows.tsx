// mobile/src/components/LoadingRows.tsx — UI-3.1.15
import React from 'react';
import { View } from 'react-native';
import { useTheme } from '../theme/Theme';
export function LoadingRows({ label }: { label: string }) {
  const { palette: p } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={{ backgroundColor: p.surface, padding: 16, gap: 16, borderRadius: 18 }}
    >
      {[0, 1].map((i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: p.iconTile }} />
          <View style={{ flex: 1, gap: 9 }}>
            <View
              style={{ height: 13, width: i ? '56%' : '72%', backgroundColor: p.border, borderRadius: 7 }}
            />
            <View style={{ height: 10, width: '40%', backgroundColor: p.iconTile, borderRadius: 6 }} />
          </View>
        </View>
      ))}
    </View>
  );
}
