// mobile/src/__tests__/tokens.test.ts — UI-3.1.12, UI-3.1.15
import { colors, contrastRatio, minTouch, resultStyle } from '../theme/tokens';

describe('tasarım belirteçleri', () => {
  it.each([
    ['text/background', colors.text, colors.background],
    ['text/surface', colors.text, colors.surface],
    ['textMuted/background', colors.textMuted, colors.background],
    ['textMuted/surface', colors.textMuted, colors.surface],
    ['primary/background', colors.primary, colors.background],
    ['onPrimary/primary', colors.onPrimary, colors.primary],
    ['onPrimary/danger', colors.onPrimary, colors.danger],
    ['danger/background', colors.danger, colors.background],
    ['warning/background', colors.warning, colors.background],
    ['success/background', colors.success, colors.background],
    ['warning/surface', colors.warning, colors.surface],
  ])('%s WCAG AA ≥ 4,5:1 (UI-3.1.12)', (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('dokunma hedefi en az 48 dp (UI-3.1.15)', () => {
    expect(minTouch).toBeGreaterThanOrEqual(48);
  });

  it('her sonuç düzeyinin ayrı ikonu ve rengi var (UI-3.1.16)', () => {
    const icons = Object.values(resultStyle).map((s) => s.icon);
    const tones = Object.values(resultStyle).map((s) => s.color);
    expect(new Set(icons).size).toBe(3);
    expect(new Set(tones).size).toBe(3);
  });
});
