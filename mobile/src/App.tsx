// mobile/src/App.tsx — UI-3.1.1, LOC-6.3.1
/** Uygulama kökü: dil dosyası, güvenli alan, oturum bağlamı ve gezinme. */
import './i18n';
import { useTranslation } from 'react-i18next';

import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { DefaultTheme, NavigationContainer, type Theme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFonts } from 'expo-font';
import { Manrope_400Regular } from '@expo-google-fonts/manrope/400Regular';
import { Manrope_600SemiBold } from '@expo-google-fonts/manrope/600SemiBold';
import { Manrope_700Bold } from '@expo-google-fonts/manrope/700Bold';
import { ThemeContext, type Mode } from './theme/Theme';
import { useColorScheme, Platform, StyleSheet, View } from 'react-native';

import { ServerReady } from './components/ServerReady';
import { AuthProvider } from './auth/AuthContext';
import { RootNavigator } from './navigation/RootNavigator';
import { colors as light, night } from './theme/tokens';

const key = 'healthbite.appearance';
export default function App(): React.JSX.Element {
  const { t } = useTranslation();
  const Startup = Platform.OS === 'android' && process.env.EXPO_PUBLIC_PRESENTATION === 'true'
    ? ServerReady : React.Fragment;
  const system = useColorScheme();
  const [mode, setMode] = React.useState<Mode>('light');
  const [fonts] = useFonts({ Manrope_400Regular, Manrope_600SemiBold, Manrope_700Bold });
  React.useEffect(() => {
    let alive = true;
    void AsyncStorage.getItem(key)
      .then((value) => {
        if (alive && (value === 'dark' || value === 'light' || value === 'system')) setMode(value);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const change = (value: Mode) => {
    setMode(value);
    void AsyncStorage.setItem(key, value).catch(() => {});
  };
  const dark = (mode === 'system' ? system : mode) === 'dark';
  const colors = dark ? night : light;
  const theme: Theme = {
    ...DefaultTheme,
    dark,
    colors: {
      ...DefaultTheme.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
      notification: colors.danger,
    },
  };

  return (
    <ThemeContext.Provider value={{ palette: colors, mode, dark, fonts, change }}>
      <View style={styles.outer}>
        <View style={styles.app}>
          <SafeAreaProvider>
            <Startup>
              <AuthProvider>
                <NavigationContainer theme={theme} documentTitle={{ formatter: () => t('common.appName') }}>
                  <StatusBar style={dark ? 'light' : 'dark'} />
                  <RootNavigator />
                </NavigationContainer>
              </AuthProvider>
            </Startup>
          </SafeAreaProvider>
        </View>
      </View>
    </ThemeContext.Provider>
  );
}

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: Platform.OS === 'web' ? '#e5e8ed' : light.background,
  },
  app: { flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? 430 : undefined, overflow: 'hidden' },
});
