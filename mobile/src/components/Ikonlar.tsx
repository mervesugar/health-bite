// mobile/src/components/Ikonlar.tsx — UI-3.1.1, UI_SPEC §2
/**
 * Ek paket gerektirmeyen, View ile çizilmiş sade ikonlar (emoji kullanılmaz; her cihazda aynı
 * görünür). Renk ve boyut dışarıdan verilir; ikonlar ekran okuyucudan gizlidir, etiket
 * çevreleyen düğmededir.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';

interface IconProps {
  color: string;
  size?: number;
}

/** Ev: çatı (döndürülmüş kare) + gövde. */
export function EvIkonu({ color, size = 22 }: IconProps): React.JSX.Element {
  const roof = size * 0.62;
  return (
    <View style={[styles.box, { width: size, height: size }]} importantForAccessibility="no-hide-descendants">
      <View
        style={{
          position: 'absolute',
          top: size * 0.08,
          width: roof,
          height: roof,
          borderLeftWidth: 2,
          borderTopWidth: 2,
          borderColor: color,
          transform: [{ rotate: '45deg' }],
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: 1,
          width: size * 0.62,
          height: size * 0.5,
          borderWidth: 2,
          borderTopWidth: 0,
          borderColor: color,
        }}
      />
    </View>
  );
}

/** Barkod: farklı kalınlıkta dikey çizgiler. */
export function BarkodIkonu({ color, size = 22 }: IconProps): React.JSX.Element {
  const widths = [2, 1, 3, 1, 2, 1, 3, 2];
  return (
    <View
      style={[styles.row, { width: size, height: size * 0.8, gap: size * 0.05 }]}
      importantForAccessibility="no-hide-descendants"
    >
      {widths.map((w, i) => (
        <View key={i} style={{ width: w * (size / 22), height: '100%', backgroundColor: color }} />
      ))}
    </View>
  );
}

/** Plan: üç yatay çizgi ve madde noktaları. */
export function PlanIkonu({ color, size = 22 }: IconProps): React.JSX.Element {
  return (
    <View style={{ width: size, height: size, justifyContent: 'space-evenly' }} importantForAccessibility="no-hide-descendants">
      {[0, 1, 2].map((i) => (
        <View key={i} style={styles.row}>
          <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: color, marginRight: 3 }} />
          <View style={{ flex: 1, height: 2, borderRadius: 1, backgroundColor: color }} />
        </View>
      ))}
    </View>
  );
}

/** Duyuru: zil gövdesi + tokmak. */
export function DuyuruIkonu({ color, size = 22 }: IconProps): React.JSX.Element {
  return (
    <View style={[styles.box, { width: size, height: size }]} importantForAccessibility="no-hide-descendants">
      <View
        style={{
          width: size * 0.62,
          height: size * 0.62,
          marginTop: size * 0.06,
          borderWidth: 2,
          borderBottomWidth: 0,
          borderColor: color,
          borderTopLeftRadius: size * 0.31,
          borderTopRightRadius: size * 0.31,
        }}
      />
      <View style={{ width: size * 0.86, height: 2, borderRadius: 1, backgroundColor: color }} />
      <View style={{ width: size * 0.2, height: size * 0.1, marginTop: 1, borderBottomLeftRadius: size * 0.1, borderBottomRightRadius: size * 0.1, backgroundColor: color }} />
    </View>
  );
}

/** Profil: baş (daire) + omuzlar (yarım daire). */
export function ProfilIkonu({ color, size = 22 }: IconProps): React.JSX.Element {
  return (
    <View style={[styles.box, { width: size, height: size }]} importantForAccessibility="no-hide-descendants">
      <View style={{ width: size * 0.4, height: size * 0.4, borderRadius: size * 0.2, borderWidth: 2, borderColor: color }} />
      <View
        style={{
          width: size * 0.78,
          height: size * 0.38,
          marginTop: size * 0.06,
          borderWidth: 2,
          borderBottomWidth: 0,
          borderColor: color,
          borderTopLeftRadius: size * 0.39,
          borderTopRightRadius: size * 0.39,
        }}
      />
    </View>
  );
}

/** Sohbet balonu: yuvarlatılmış kutu, üç nokta ve kuyruk. */
export function SohbetIkonu({ color, size = 26 }: IconProps): React.JSX.Element {
  const dot = Math.max(3, Math.round(size * 0.13));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} importantForAccessibility="no-hide-descendants">
      <View
        style={{
          width: size,
          height: size * 0.72,
          borderRadius: size * 0.3,
          borderWidth: 2,
          borderColor: color,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: dot * 0.7,
        }}
      >
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: color }} />
        ))}
      </View>
      <View
        style={{
          position: 'absolute',
          bottom: size * 0.04,
          left: size * 0.2,
          width: size * 0.2,
          height: size * 0.2,
          borderLeftWidth: 2,
          borderBottomWidth: 2,
          borderColor: color,
          transform: [{ skewY: '-30deg' }],
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'flex-end' },
  row: { flexDirection: 'row', alignItems: 'center' },
});
