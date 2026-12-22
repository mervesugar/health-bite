// mobile/src/components/KiloGrafigi.tsx — FR-4.1.10, UI_SPEC E9 §4, D5
/** Kilo/VKİ geçmişi çizgi grafiği (bağımlılıksız; noktalar ve bağlantı çizgileri View ile). */
import { Text, themed } from '../theme/Theme';
import React, { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useTranslation } from 'react-i18next';

import { space } from '../theme/tokens';
import { formatDecimal, formatDate } from '../utils/format';

export interface Point {
  at: string;
  value: number;
}

const HEIGHT = 120;
const DOT = 10;

export function KiloGrafigi({ points, unit }: { points: Point[]; unit: string }): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent): void => setWidth(e.nativeEvent.layout.width);
  if (points.length === 0) {
    return <Text style={styles.empty}>{t('health.noWeightHistory')}</Text>;
  }
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = points.length > 1 ? (width - DOT) / (points.length - 1) : 0;
  const coords = points.map((p, i) => ({
    x: points.length > 1 ? i * step : (width - DOT) / 2,
    y: HEIGHT - DOT - ((p.value - min) / span) * (HEIGHT - DOT * 3),
  }));
  const last = points[points.length - 1];
  const ticks = Array.from(new Set([0, Math.floor(points.length / 2), points.length - 1]));
  return (
    <View
      accessible
      accessibilityLabel={t('health.chartA11y', { value: formatDecimal(last.value, 1), unit })}
    >
      <View style={styles.chart} onLayout={onLayout}>
        {width > 0
          ? coords.slice(1).map((c, i) => {
              const prev = coords[i];
              const dx = c.x - prev.x;
              const dy = c.y - prev.y;
              const length = Math.sqrt(dx * dx + dy * dy);
              const angle = Math.atan2(dy, dx);
              return (
                <View
                  key={`l${i}`}
                  style={[
                    styles.line,
                    {
                      width: length,
                      left: prev.x + DOT / 2 + dx / 2 - length / 2,
                      top: prev.y + DOT / 2 + dy / 2 - 1,
                      transform: [{ rotate: `${angle}rad` }],
                    },
                  ]}
                />
              );
            })
          : null}
        {width > 0
          ? coords.map((c, i) => (
              <View
                key={`d${i}`}
                style={[styles.dot, { left: c.x, top: c.y }, i === coords.length - 1 ? styles.lastDot : null]}
              />
            ))
          : null}
        {width > 0 ? (
          <Text
            style={[
              styles.lastLabel,
              { left: Math.max(0, width - 80), top: Math.max(0, coords[coords.length - 1].y - 22) },
            ]}
          >
            {`${formatDecimal(last.value, 1)} ${unit}`}
          </Text>
        ) : null}
      </View>
      <View style={styles.axis}>
        {ticks.map((i) => (
          <Text key={`m${i}`} style={styles.axisLabel}>
            {points[i].at ? formatDate(points[i].at) : t('health.currentWeight')}
          </Text>
        ))}
      </View>
    </View>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    chart: { height: HEIGHT, marginTop: space.md },
    line: { position: 'absolute', height: 2, backgroundColor: colors.primary },
    dot: {
      position: 'absolute',
      width: DOT,
      height: DOT,
      borderRadius: DOT / 2,
      borderWidth: 2,
      borderColor: colors.primary,
      backgroundColor: colors.surface,
    },
    lastDot: { backgroundColor: colors.primary },
    lastLabel: {
      position: 'absolute',
      fontSize: 13,
      fontWeight: '700',
      color: colors.primary,
      width: 80,
      textAlign: 'center',
    },
    axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xs },
    axisLabel: { fontSize: 12, color: colors.textMuted },
    empty: { fontSize: 13, color: colors.textMuted, paddingVertical: space.md },
  }),
);
