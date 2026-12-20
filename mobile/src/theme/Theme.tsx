// mobile/src/theme/Theme.tsx — UI-3.1.12, UI-3.1.13
import React from 'react';
import { StyleSheet, Text as NativeText, type TextProps } from 'react-native';
import { colors, type Palette } from './tokens';

export type Mode = 'system' | 'light' | 'dark';
export const ThemeContext = React.createContext({
  palette: colors as Palette,
  mode: 'system' as Mode,
  dark: false,
  fonts: false,
  change: (_value: Mode): void => {},
});
export const useTheme = () => React.useContext(ThemeContext);

export function themed<T>(factory: (colors: Palette) => T) {
  const cache = new WeakMap<Palette, T>();
  return function useStyles() {
    const { palette } = useTheme();
    if (!cache.has(palette)) cache.set(palette, factory(palette));
    return cache.get(palette)!;
  };
}

export function Text({ style, ...props }: TextProps): React.JSX.Element {
  const { fonts, palette } = useTheme();
  const flat = StyleSheet.flatten(style);
  const weight = flat?.fontWeight === 'bold' ? 700 : Number(flat?.fontWeight) || 400;
  const fontFamily =
    weight >= 700 ? 'Manrope_700Bold' : weight >= 600 ? 'Manrope_600SemiBold' : 'Manrope_400Regular';
  return (
    <NativeText
      {...props}
      style={[{ color: palette.text }, style, fonts && { fontFamily, fontWeight: 'normal' }]}
    />
  );
}
