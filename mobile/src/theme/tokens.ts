// mobile/src/theme/tokens.ts — UI_SPEC §1, UI-3.1.12, UI-3.1.15
/**
 * Tasarım belirteçleri.
 * UI-3.1.12: tüm metin/zemin çiftleri WCAG AA ≥ 4,5:1 (tokens.test.ts doğrular).
 * UI-3.1.15: dokunma hedefi en az 48 dp.
 */
export const colors = {
  primary: '#142239',
  action: '#C44225',
  onAction: '#FFFFFF',
  accent: '#B7381D',
  scrim: '#142239',
  hero: '#EEF2E7',
  coral: '#E85D3A',
  peach: '#FFE9E0',
  onPrimary: '#FFFFFF',
  background: '#F8F9F7',
  surface: '#FFFFFF',
  border: '#E5E7EB',
  iconTile: '#F2EFE9',
  text: '#142239',
  textMuted: '#526176',
  danger: '#C53030',
  warning: '#935700',
  success: '#18794E',
} as const;

export type Palette = Record<keyof typeof colors, string>;
export const night: Palette = {
  primary: '#F8FAFC',
  onPrimary: '#142239',
  action: '#FF9377',
  onAction: '#28120E',
  accent: '#FFA58F',
  hero: '#20332F',
  coral: '#FF9377',
  peach: '#40251F',
  scrim: '#142239',
  background: '#0F172A',
  surface: '#1E293B',
  border: '#394860',
  iconTile: '#29374D',
  text: '#F8FAFC',
  textMuted: '#C1CDDF',
  danger: '#FFA7A7',
  warning: '#FFD17A',
  success: '#70E1B0',
};

export const radius = { card: 18, button: 14, chip: 999 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 } as const;

export const screenPadding = 20;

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
