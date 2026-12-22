// mobile/src/navigation/RootNavigator.tsx — UI-3.1.1, FR-4.1.7, SI-3.3.7
/**
 * Kök gezinme: oturum yoksa giriş yığını; oturum varken profil yoksa ilk profil kurulumu,
 * profil varsa 5 sekmeli ana uygulama ve üstündeki ayrıntı ekranları.
 */
import { themed, useTheme } from '../theme/Theme';
import { HataBandi } from '../components/HataBandi';
import { Dugme } from '../components/Dugme';
import { errorMessage } from '../utils/errors';
import { usePasswordResetLink } from './passwordResetLink';
import { ResetPasswordScreen } from '../screens/ResetPasswordScreen';
import { SettingsScreen, ProfilesScreen, ResetScreen } from '../screens/AccountScreens';
import { LibraryProvider } from '../components/LocalLibrary';
import { ActivityScreen } from '../screens/ActivityScreen';
import { LibraryScreen } from '../screens/LibraryScreen';
import { AssistantButton } from '../components/AssistantButton';
import { Mark } from '../components/Mark';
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
import { SubmissionsScreen } from '../screens/SubmissionsScreen';
import { LabelCheckScreen } from '../screens/LabelCheckScreen';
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

import { AltGezinme } from './AltGezinme';
import type { AuthStackParamList, MainStackParamList, TabParamList } from './types';

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const MainStack = createNativeStackNavigator<MainStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

function Yukleniyor(): React.JSX.Element {
  const styles = useStyles();
  const { palette: colors } = useTheme();
  const { t } = useTranslation();
  return (
    <View style={styles.center} accessible accessibilityLabel={t('common.loading')}>
      <Mark size={100} />
      <ActivityIndicator color={colors.action} size="small" />
    </View>
  );
}

function Tabs(): React.JSX.Element {
  return (
    <Tab.Navigator
      screenLayout={({ children, navigation, route }) => (
        <View style={{ flex: 1 }}>
          {children}
          {route.name !== 'Scan' && <AssistantButton open={() => navigation.getParent()?.navigate('Chat')} />}
        </View>
      )}
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <AltGezinme {...props} />}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Plan" component={PlanScreen} />
      <Tab.Screen name="Scan" component={ScanScreen} />
      <Tab.Screen name="Announcements" component={AnnouncementsScreen} />
      <Tab.Screen name="Profile" component={HealthScreen} />
    </Tab.Navigator>
  );
}

function MainNavigator(): React.JSX.Element {
  const { palette: colors } = useTheme();
  const { profiles, loaded, error, refresh } = useProfiles();
  const { logout } = useAuth();
  const { t } = useTranslation();
  if (!loaded) {
    return <Yukleniyor />;
  }
  if (error && !profiles.length)
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
        <HataBandi message={errorMessage(error)} onRetry={refresh} />
        <Dugme label={t('auth.logout')} variant="link" onPress={() => void logout()} />
      </View>
    );
  const stackOptions = {
    animation: 'fade_from_bottom' as const,
    headerShown: false,
    contentStyle: { backgroundColor: colors.background },
  };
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
      <MainStack.Screen name="Activity" component={ActivityScreen} />
      <MainStack.Screen name="Library" component={LibraryScreen} />
      <MainStack.Screen name="Submissions" component={SubmissionsScreen} />
      <MainStack.Screen name="LabelCheck" component={LabelCheckScreen} />
      <MainStack.Screen name="ProductResult" component={ProductResultScreen} />
      <MainStack.Screen name="AddProduct" component={AddProductScreen} />
      <MainStack.Screen name="ScanHistory" component={ScanHistoryScreen} />
      <MainStack.Screen name="Consent" component={ConsentScreen} />
      <MainStack.Screen name="AddMember" component={AddMemberScreen} />
      <MainStack.Screen name="EditProfile" component={EditProfileScreen} />
      <MainStack.Screen name="HealthEdit" component={HealthEditScreen} />
      <MainStack.Screen name="Templates" component={TemplatesScreen} />
      <MainStack.Screen name="Settings" component={SettingsScreen} />
      <MainStack.Screen name="Profiles" component={ProfilesScreen} />
      <MainStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <MainStack.Screen name="Reset" component={ResetScreen} />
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
  const { palette: colors } = useTheme();
  const { status, markSignedOut } = useAuth();
  const [link, dismiss] = usePasswordResetLink();
  const [renew, setRenew] = React.useState(false);
  React.useEffect(() => {
    if (link) setRenew(false);
  }, [link]);
  if (status === 'loading') {
    return <Yukleniyor />;
  }
  if (link && !renew)
    return (
      <ResetPasswordScreen
        key={link.token}
        token={link.token}
        onPasswordChanged={markSignedOut}
        onClose={dismiss}
        onRequestReset={() => {
          dismiss();
          setRenew(true);
        }}
      />
    );
  if (renew)
    return (
      <AuthStack.Navigator screenOptions={{ headerShown: false }}>
        <AuthStack.Screen name="ForgotPassword">
          {(props) => <ForgotPasswordScreen {...props} onClose={() => setRenew(false)} />}
        </AuthStack.Screen>
        <AuthStack.Screen name="Reset" component={ResetScreen} />
      </AuthStack.Navigator>
    );
  if (status === 'signedOut') {
    return (
      <AuthStack.Navigator
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
      >
        <AuthStack.Screen name="Login" component={LoginScreen} />
        <AuthStack.Screen name="Register" component={RegisterScreen} />
        <AuthStack.Screen name="Reset" component={ResetScreen} />
        <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      </AuthStack.Navigator>
    );
  }
  return (
    <ProfilesProvider>
      <LibraryProvider>
        <MainNavigator />
      </LibraryProvider>
    </ProfilesProvider>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  }),
);
