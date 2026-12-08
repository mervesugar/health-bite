// mobile/src/navigation/RootNavigator.tsx — UI-3.1.1, FR-4.1.7, SI-3.3.7
/**
 * Kök gezinme: oturum yoksa giriş yığını; oturum varken profil yoksa ilk profil kurulumu,
 * profil varsa 5 sekmeli ana uygulama ve üstündeki ayrıntı ekranları.
 */
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { useAuth } from '../auth/AuthContext';
import { ProfilesProvider, useProfiles } from '../auth/ProfilesContext';
import { BilesenGalerisi } from '../dev/BilesenGalerisi';
import { AddMemberScreen } from '../screens/AddMemberScreen';
import { AddProductScreen } from '../screens/AddProductScreen';
import { AnnouncementDetailScreen } from '../screens/AnnouncementDetailScreen';
import { AnnouncementsScreen } from '../screens/AnnouncementsScreen';
import { ChatScreen } from '../screens/ChatScreen';
import { ConsentScreen } from '../screens/ConsentScreen';
import { EditProfileScreen } from '../screens/EditProfileScreen';
import { ForgotPasswordScreen } from '../screens/ForgotPasswordScreen';
import { HealthEditScreen } from '../screens/HealthEditScreen';
import { HealthScreen } from '../screens/HealthScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { MealResultScreen } from '../screens/MealResultScreen';
import { PlanScreen } from '../screens/PlanScreen';
import { PrivacyScreen } from '../screens/PrivacyScreen';
import { ProductResultScreen } from '../screens/ProductResultScreen';
import { ProfileSetupScreen } from '../screens/ProfileSetupScreen';
import { ReceiptResultScreen } from '../screens/ReceiptResultScreen';
import { ReceiptReviewScreen } from '../screens/ReceiptReviewScreen';
import { ReceiptsScreen } from '../screens/ReceiptsScreen';
import { RecipeDetailScreen } from '../screens/RecipeDetailScreen';
import { RegisterScreen } from '../screens/RegisterScreen';
import { ScanHistoryScreen } from '../screens/ScanHistoryScreen';
import { ScanScreen } from '../screens/ScanScreen';
import { ShoppingListScreen } from '../screens/ShoppingListScreen';
import { TemplatesScreen } from '../screens/TemplatesScreen';
import { colors } from '../theme/tokens';
import { AltGezinme } from './AltGezinme';
import type { AuthStackParamList, MainStackParamList, TabParamList } from './types';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const MainStack = createNativeStackNavigator<MainStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

function Yukleniyor(): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <View style={styles.center} accessible accessibilityLabel={t('common.loading')}>
      <ActivityIndicator color={colors.primary} size="large" />
    </View>
  );
}

function Tabs(): React.JSX.Element {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false }} tabBar={(props) => <AltGezinme {...props} />}>
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Plan" component={PlanScreen} />
      <Tab.Screen name="Scan" component={ScanScreen} />
      <Tab.Screen name="Announcements" component={AnnouncementsScreen} />
      <Tab.Screen name="Profile" component={HealthScreen} />
    </Tab.Navigator>
  );
}

function MainNavigator(): React.JSX.Element {
  const { profiles, loaded } = useProfiles();
  if (!loaded) {
    return <Yukleniyor />;
  }
  const stackOptions = { headerShown: false, contentStyle: { backgroundColor: colors.background } };
  if (profiles.length === 0) {
    return (
      <MainStack.Navigator screenOptions={stackOptions}>
        <MainStack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
      </MainStack.Navigator>
    );
  }
  return (
    <MainStack.Navigator screenOptions={stackOptions}>
      <MainStack.Screen name="Tabs" component={Tabs} />
      <MainStack.Screen name="ProductResult" component={ProductResultScreen} />
      <MainStack.Screen name="AddProduct" component={AddProductScreen} />
      <MainStack.Screen name="ScanHistory" component={ScanHistoryScreen} />
      <MainStack.Screen name="Consent" component={ConsentScreen} />
      <MainStack.Screen name="AddMember" component={AddMemberScreen} />
      <MainStack.Screen name="EditProfile" component={EditProfileScreen} />
      <MainStack.Screen name="HealthEdit" component={HealthEditScreen} />
      <MainStack.Screen name="Templates" component={TemplatesScreen} />
      <MainStack.Screen name="Privacy" component={PrivacyScreen} />
      <MainStack.Screen name="ReceiptReview" component={ReceiptReviewScreen} />
      <MainStack.Screen name="ReceiptResult" component={ReceiptResultScreen} />
      <MainStack.Screen name="Receipts" component={ReceiptsScreen} />
      <MainStack.Screen name="MealResult" component={MealResultScreen} />
      <MainStack.Screen name="Chat" component={ChatScreen} />
      <MainStack.Screen name="RecipeDetail" component={RecipeDetailScreen} />
      <MainStack.Screen name="ShoppingList" component={ShoppingListScreen} />
      <MainStack.Screen name="AnnouncementDetail" component={AnnouncementDetailScreen} />
      {__DEV__ ? <MainStack.Screen name="ComponentGallery" component={BilesenGalerisi} /> : null}
    </MainStack.Navigator>
  );
}

export function RootNavigator(): React.JSX.Element {
  const { status } = useAuth();
  if (status === 'loading') {
    return <Yukleniyor />;
  }
  if (status === 'signedOut') {
    return (
      <AuthStack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <AuthStack.Screen name="Login" component={LoginScreen} />
        <AuthStack.Screen name="Register" component={RegisterScreen} />
        <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      </AuthStack.Navigator>
    );
  }
  return (
    <ProfilesProvider>
      <MainNavigator />
    </ProfilesProvider>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
});
