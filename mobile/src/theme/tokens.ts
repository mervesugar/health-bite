// mobile/src/theme/tokens.ts — UI_SPEC §1, UI-3.1.12, UI-3.1.15
/**
 * Tasarım belirteçleri (docs/UI_SPEC.md bölüm 1 ile birebir).
 * UI-3.1.12: tüm metin/zemin çiftleri WCAG AA ≥ 4,5:1 (tokens.test.ts doğrular).
 * UI-3.1.15: dokunma hedefi en az 48 dp.
 */
export const colors = {
  primary: '#1F3A5F',
  onPrimary: '#FFFFFF',
  background: '#F7F5F0',
  surface: '#FFFFFF',
  border: '#E6E2DB',
  iconTile: '#F2EFE9',
  text: '#1E212D',
  textMuted: '#5C5A62',
  danger: '#B83227',
  warning: '#8A5D0C',
  success: '#2E7D4F',
} as const;

export const radius = { card: 12, button: 10, chip: 999 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 } as const;

export const screenPadding = 16;

export const minTouch = 48;

export const typography = {
  title: { fontSize: 28, fontWeight: '700' as const },
  section: { fontSize: 20, fontWeight: '700' as const },
  cardTitle: { fontSize: 17, fontWeight: '600' as const },
  body: { fontSize: 15, fontWeight: '400' as const },
  caption: { fontSize: 13, fontWeight: '400' as const },
};

export type ResultLevel = 'UYGUN' | 'DIKKAT' | 'UYGUN_DEGIL';

/** UI-3.1.5: sonuç rengi + ikon birlikte (renk tek başına anlam taşımaz, UI-3.1.16). */
export const resultStyle: Record<ResultLevel, { color: string; icon: string; labelKey: string }> = {
  UYGUN: { color: colors.success, icon: '✓', labelKey: 'result.UYGUN' },
  DIKKAT: { color: colors.warning, icon: '!', labelKey: 'result.DIKKAT' },
  UYGUN_DEGIL: { color: colors.danger, icon: '✕', labelKey: 'result.UYGUN_DEGIL' },
};

/** WCAG göreli parlaklık ve kontrast oranı (UI-3.1.12 testi için). */
export function contrastRatio(foreground: string, background: string): number {
  const luminance = (hex: string): number => {
    const value = hex.replace('#', '');
    const channels = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
    const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}
