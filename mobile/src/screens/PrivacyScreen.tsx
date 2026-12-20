// mobile/src/screens/PrivacyScreen.tsx — E10, FR-4.2.10, FR-4.9.1–4.9.8, NFR-5.3.4, UI-3.1.8
/**
 * Gizlilik ve veriler: rıza durumu + geri çekme, "Verilerimi indir" (JSON/PDF), "Sağlık Verisini
 * Sil" (profil seçimiyle), "Hesabımı kapat". Hepsi parola + onay penceresiyle (NFR-5.3.4).
 * İndirilen dosya cihazın geçici dizinine yazılır ve paylaşım menüsüyle açılır; sunucuda
 * saklanmaz (FR-4.9.7).
 */
import { Text, themed } from '../theme/Theme';
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { consentApi, privacyApi } from '../api/endpoints';
import type { ConsentStatus } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { purgeLibrary } from '../components/LocalLibrary';
import { useProfiles } from '../auth/ProfilesContext';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { Kart } from '../components/Kart';
import { OnayPenceresi } from '../components/OnayPenceresi';
import { ProfilCipi } from '../components/ProfilCipi';
import type { MainStackParamList } from '../navigation/types';
import { space, typography } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDateTime } from '../utils/format';

type Props = NativeStackScreenProps<MainStackParamList, 'Privacy'>;
type Action = 'withdraw' | 'exportJson' | 'exportPdf' | 'deleteHealth' | 'close' | null;

export function PrivacyScreen({ navigation }: Props): React.JSX.Element {
  const styles = useStyles();
  const { t } = useTranslation();
  const { markSignedOut } = useAuth();
  const { profiles } = useProfiles();
  const [consent, setConsent] = useState<ConsentStatus | null>(null);
  const [action, setAction] = useState<Action>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setConsent(await consentApi.status());
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (password: string): Promise<void> => {
    setBusy(true);
    setDialogError(null);
    try {
      if (action === 'withdraw') {
        setMessage((await consentApi.withdraw(password)).message);
        await load();
      } else if (action === 'exportJson' || action === 'exportPdf') {
        const format = action === 'exportPdf' ? 'pdf' : 'json';
        const response = await privacyApi.exportData(password, format);
        const fileName = 'healthbite-verilerim.' + format;
        const mimeType = format === 'pdf' ? 'application/pdf' : 'application/json';
        const content =
          format === 'pdf' ? new Uint8Array(response.data as unknown as ArrayBuffer) : String(response.data);
        if (Platform.OS === 'web') {
          const url = URL.createObjectURL(new Blob([content as BlobPart], { type: mimeType }));
          const link = document.createElement('a');
          try {
            link.href = url;
            link.download = fileName;
            document.body.appendChild(link);
            link.click();
          } finally {
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }
        } else {
          const file = new File(Paths.cache, fileName);
          try {
            file.create({ overwrite: true });
            await file.write(content);
            await Sharing.shareAsync(file.uri, { mimeType });
          } finally {
            if (file.exists) file.delete();
          }
        }
        setMessage(t('privacy.exported'));
      } else if (action === 'deleteHealth') {
        await privacyApi.deleteHealthData(password, selected);
        setMessage(
          t('privacy.deleted', {
            names: profiles
              .filter((p) => selected.includes(p.id))
              .map((p) => p.name)
              .join(', '),
          }),
        );
        setSelected([]);
      } else if (action === 'close') {
        await privacyApi.closeAccount(password);
        await purgeLibrary(profiles.find((p) => p.is_owner)?.id).catch(() => undefined);
        setAction(null);
        await markSignedOut();
        return;
      }
      setAction(null);
    } catch (e) {
      setDialogError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const dialog: Record<
    Exclude<Action, null>,
    { title: string; message: string; confirm: string; destructive: boolean }
  > = {
    withdraw: {
      title: t('privacy.withdrawTitle'),
      message: t('privacy.withdrawMessage'),
      confirm: t('privacy.withdraw'),
      destructive: true,
    },
    exportJson: {
      title: t('privacy.exportTitle'),
      message: t('privacy.exportMessage'),
      confirm: t('privacy.download'),
      destructive: false,
    },
    exportPdf: {
      title: t('privacy.exportTitle'),
      message: t('privacy.exportMessage'),
      confirm: t('privacy.download'),
      destructive: false,
    },
    deleteHealth: {
      title: t('privacy.deleteHealthTitle'),
      message: t('privacy.deleteHealthMessage', {
        names: profiles
          .filter((p) => selected.includes(p.id))
          .map((p) => p.name)
          .join(', '),
      }),
      confirm: t('common.delete'),
      destructive: true,
    },
    close: {
      title: t('privacy.closeTitle'),
      message: t('privacy.closeMessage'),
      confirm: t('privacy.closeAccount'),
      destructive: true,
    },
  };
  const current = action ? dialog[action] : null;

  return (
    <Ekran header={<EkranBasligi title={t('privacy.title')} onBack={navigation.goBack} />}>
      {error ? <HataBandi message={error} onRetry={load} /> : null}
      {message ? <Text style={styles.success}>{message}</Text> : null}

      <Kart style={styles.pad}>
        <Text style={styles.title}>{t('privacy.consentStatus')}</Text>
        <Text style={styles.body}>
          {consent?.active
            ? t('privacy.consentActive', {
                date: consent.given_at ? formatDateTime(consent.given_at) : '',
                version: consent.text_version ?? '',
              })
            : t('privacy.consentInactive')}
        </Text>
        {consent?.active ? (
          <Dugme label={t('privacy.withdraw')} variant="secondary" onPress={() => setAction('withdraw')} />
        ) : (
          <Dugme label={t('health.giveConsent')} onPress={() => navigation.navigate('Consent')} />
        )}
      </Kart>

      <Kart style={styles.pad}>
        <Text style={styles.title}>{t('privacy.exportTitle')}</Text>
        <Text style={styles.muted}>{t('privacy.exportInfo')}</Text>
        <View style={styles.row}>
          <Dugme
            label={t('privacy.json')}
            variant="secondary"
            style={styles.flex}
            onPress={() => setAction('exportJson')}
          />
          <Dugme
            label={t('privacy.pdf')}
            variant="secondary"
            style={styles.flex}
            onPress={() => setAction('exportPdf')}
          />
        </View>
      </Kart>

      <Text style={[styles.title, styles.danger]}>{t('privacy.irreversible')}</Text>
      <Kart style={styles.pad}>
        <Text style={styles.title}>{t('privacy.deleteHealthTitle')}</Text>
        <Text style={styles.muted}>{t('privacy.deleteHealthInfo')}</Text>
        <View style={styles.wrap}>
          {profiles.map((p) => (
            <ProfilCipi
              key={p.id}
              label={p.is_owner ? t('profile.me') : p.name}
              selected={selected.includes(p.id)}
              onPress={() =>
                setSelected((ids) => (ids.includes(p.id) ? ids.filter((x) => x !== p.id) : [...ids, p.id]))
              }
            />
          ))}
        </View>
        <Dugme
          label={t('privacy.deleteHealth')}
          variant="danger"
          disabled={selected.length === 0}
          onPress={() => setAction('deleteHealth')}
        />
      </Kart>

      <Kart style={styles.pad}>
        <Text style={[styles.title, styles.danger]}>{t('privacy.closeTitle')}</Text>
        <Text style={styles.muted}>{t('privacy.closeInfo')}</Text>
        <Dugme label={t('privacy.closeAccount')} variant="danger" onPress={() => setAction('close')} />
      </Kart>

      {current ? (
        <OnayPenceresi
          visible
          title={current.title}
          message={current.message}
          confirmLabel={current.confirm}
          destructive={current.destructive}
          requirePassword
          busy={busy}
          error={dialogError}
          onCancel={() => {
            setAction(null);
            setDialogError(null);
          }}
          onConfirm={(password) => void run(password)}
        />
      ) : null}
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    flex: { flex: 1 },
    pad: { padding: space.lg, gap: space.md },
    danger: { color: colors.danger },
    title: { ...typography.cardTitle, color: colors.text },
    body: { fontSize: 15, color: colors.text },
    muted: { fontSize: 13, color: colors.textMuted },
    success: { fontSize: 15, color: colors.success, fontWeight: '600' },
    row: { flexDirection: 'row', gap: space.md },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  }),
);
