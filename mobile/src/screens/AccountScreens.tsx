// mobile/src/screens/AccountScreens.tsx
import { Text } from '../theme/Theme';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Constants from 'expo-constants';
import {
  ChevronRight,
  Check,
  UserRound,
  Shield,
  KeyRound,
  Users,
  Sun,
  Moon,
  Smartphone,
} from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTheme } from '../theme/Theme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { Dugme } from '../components/Dugme';
import { Alan } from '../components/Alan';
import { Kart, Ayirici } from '../components/Kart';

import { useAuth } from '../auth/AuthContext';
import { PhotoEditor } from '../components/LocalLibrary';
import { useProfiles } from '../auth/ProfilesContext';
import { ResetPasswordScreen } from './ResetPasswordScreen';

import type { MainStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<MainStackParamList, 'Settings'>;
function Row({
  icon: Icon,
  label,
  action,
  selected,
}: {
  icon?: typeof Sun;
  label: string;
  action: () => void;
  selected?: boolean;
}) {
  const { palette: p } = useTheme();
  return (
    <Pressable
      accessibilityRole={selected === undefined ? 'button' : 'radio'}
      accessibilityState={{ checked: selected }}
      onPress={action}
      style={({ pressed }) => ({
        padding: 16,
        gap: 14,
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 58,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      {Icon && <Icon size={21} color={p.textMuted} />}
      <Text style={{ flex: 1, fontSize: 16, fontWeight: '600' }}>{label}</Text>
      {selected === undefined ? (
        <ChevronRight size={18} color={p.textMuted} />
      ) : selected ? (
        <Check color={p.accent} />
      ) : null}
    </Pressable>
  );
}

/** Ayarlar — UI-3.1.3, UI-3.1.12, FR-4.1.5 */
export function SettingsScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const { mode, change, palette: p } = useTheme();
  const { logout } = useAuth();
  const [notice, setNotice] = useState(false);
  const owner = useProfiles().profiles.find((x) => x.is_owner);
  return (
    <Ekran header={<EkranBasligi title={t('settings.title')} onBack={navigation.goBack} />}>
      <Text style={{ color: p.textMuted }}>{t('settings.account')}</Text>
      <Kart>
        {owner && (
          <Row
            icon={UserRound}
            label={t('health.editProfile')}
            action={() => navigation.navigate('EditProfile', { profileId: owner.id })}
          />
        )}
        <Ayirici />
        <Row
          icon={KeyRound}
          label={t('settings.password')}
          action={() => navigation.navigate('ForgotPassword')}
        />
        <Ayirici />
        <Row icon={Users} label={t('settings.profiles')} action={() => navigation.navigate('Profiles')} />
      </Kart>
      <Text style={{ color: p.textMuted }}>{t('settings.appearance')}</Text>
      <Kart>
        {(['light', 'dark', 'system'] as const).map((item, i) => (
          <View key={item}>
            {i > 0 && <Ayirici />}
            <Row
              icon={[Sun, Moon, Smartphone][i]}
              label={t(`settings.${item}`)}
              selected={mode === item}
              action={() => change(item)}
            />
          </View>
        ))}
      </Kart>
      <Text style={{ color: p.textMuted }}>{t('settings.privacy')}</Text>
      <Kart>
        <Row icon={Shield} label={t('privacy.title')} action={() => navigation.navigate('Privacy')} />
        <Ayirici />
        <Row icon={Shield} label={t('settings.legal')} action={() => setNotice(!notice)} />
        {notice && <Text style={{ padding: 16, lineHeight: 23 }}>{t('auth.aydinlatmaText')}</Text>}
      </Kart>
      <Text style={{ color: p.textMuted }}>
        {t('settings.app')} · {Constants.expoConfig?.version}
      </Text>
      <Dugme variant="secondary" label={t('auth.logout')} onPress={() => void logout()} />
    </Ekran>
  );
}

/** Profil yönetimi — FR-4.1.13, FR-4.1.15 */
export function ProfilesScreen({ navigation }: NativeStackScreenProps<MainStackParamList, 'Profiles'>) {
  const { t } = useTranslation();
  const { profiles } = useProfiles();
  return (
    <Ekran header={<EkranBasligi title={t('settings.profiles')} onBack={navigation.goBack} />}>
      <Text>{t('settings.profileCount', { count: profiles.length })}</Text>
      <Text>{t('library.local')}</Text>
      {profiles.map((x) => (
        <Kart key={x.id}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: 12 }}>
            <PhotoEditor photoKey={'profile.' + x.id} name={x.name} />
            <View style={{ flex: 1 }}>
              <Row
                label={[
                  x.name.charAt(0).toLocaleUpperCase('tr') + x.name.slice(1),
                  x.is_owner ? t('settings.owner') : x.relation,
                  t('health.age', { age: x.age }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                action={() => navigation.navigate('EditProfile', { profileId: x.id })}
              />
            </View>
          </View>
        </Kart>
      ))}
      <Dugme
        disabled={profiles.length >= 6}
        label={t('health.addMember')}
        onPress={() => navigation.navigate('AddMember')}
      />
    </Ekran>
  );
}

/** Şifre sıfırlama — FR-4.1.6 */
export function ResetScreen({ navigation }: { navigation: { goBack: () => void; popToTop: () => void } }) {
  const { t } = useTranslation();
  const { markSignedOut } = useAuth();
  const [link, setLink] = useState('');
  const [token, setToken] = useState<string | null>(null);
  if (token)
    return (
      <ResetPasswordScreen
        token={token}
        onClose={navigation.popToTop}
        onRequestReset={navigation.goBack}
        onPasswordChanged={markSignedOut}
      />
    );
  return (
    <Ekran header={<EkranBasligi title={t('auth.reset')} onBack={navigation.goBack} />}>
      <Alan
        label={t('auth.token')}
        value={link}
        onChangeText={setLink}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Dugme
        label={t('auth.reset')}
        disabled={!link.trim()}
        onPress={() => {
          setToken(link.trim().match(/[?&]token=([^&#]+)/)?.[1] ?? link.trim());
          setLink('');
        }}
      />
    </Ekran>
  );
}
