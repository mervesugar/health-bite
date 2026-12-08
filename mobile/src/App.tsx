// mobile/src/App.tsx — UI-3.1.1, LOC-6.3.1
/**
 * Uygulama kökü: dil dosyası, güvenli alan, oturum bağlamı ve gezinme.
 * Web'de (sunum/demo) uygulama, geniş ekranda yayılmasın diye ortada telefon genişliğinde gösterilir.
 */
import './i18n';

import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { DefaultTheme, NavigationContainer, type Theme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider } from './auth/AuthContext';
import { RootNavigator } from './navigation/RootNavigator';
import { colors } from './theme/tokens';

const theme: Theme = {
  ...DefaultTheme,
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

const WEB_PHONE_WIDTH = 430;

function WebFrame({ children }: { children: React.ReactNode }): React.JSX.Element {
  if (Platform.OS !== 'web') {
    return <>{children}</>;
  }
  return (
    <View style={styles.webBackdrop}>
      <View style={styles.webPhone}>{children}</View>
    </View>
  );
}

export default function App(): React.JSX.Element {
  return (
    <WebFrame>
      <SafeAreaProvider>
        <AuthProvider>
          <NavigationContainer theme={theme}>
            <StatusBar style="dark" />
            <RootNavigator />
          </NavigationContainer>
        </AuthProvider>
      </SafeAreaProvider>
    </WebFrame>
  );
}

const styles = StyleSheet.create({
  webBackdrop: { flex: 1, alignItems: 'center', backgroundColor: colors.border },
  webPhone: { flex: 1, width: '100%', maxWidth: WEB_PHONE_WIDTH, overflow: 'hidden', backgroundColor: colors.background },
});
