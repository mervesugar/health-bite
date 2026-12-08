// mobile/src/screens/ScanScreen.tsx — E3, FR-4.4.1–4.4.2, FR-4.4.8, FR-4.3.1, FR-4.6.1, HI-3.2.1–3.2.4
/**
 * Tara: "Barkod | Fiş | Yemek" seçici.
 * - Kamera yalnızca bu ekran odaktayken etkindir (HI-3.2.1); izin ilk kullanımda istenir
 *   (HI-3.2.2); verilmezse neden gerektiği, ayarlar bağlantısı, galeri ve elle giriş (HI-3.2.3).
 * - Barkod: EAN-13/EAN-8/UPC-A/QR; 10 sn'de okunamazsa "Barkod okunamadı" + elle giriş (A2).
 *   GTIN içermeyen QR → "Bu kod bir gıda ürününe ait değil"; bağlantı açılmaz (FR-4.4.8).
 * - Flaş düğmesi (HI-3.2.4).
 * - Fiş / yemek: fotoğraf çek veya galeriden seç; uzun kenar ≤ 2000 px'e küçültülür.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { useIsFocused, type CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';

import { mealsApi, receiptsApi } from '../api/endpoints';
import { Alan } from '../components/Alan';
import { Dugme } from '../components/Dugme';
import { HataBandi } from '../components/HataBandi';
import { IlerlemeGostergesi } from '../components/IlerlemeGostergesi';
import type { MainStackParamList, TabParamList } from '../navigation/types';
import { colors, minTouch, radius, screenPadding, space } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { gtinFromCode, imageForm, isValidManualBarcode, prepareImage } from '../utils/image';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, 'Scan'>,
  NativeStackScreenProps<MainStackParamList>
>;
type Mode = 'barcode' | 'receipt' | 'meal';

const SCAN_TIMEOUT_MS = 10_000;

export function ScanScreen({ navigation, route }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const focused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const [mode, setMode] = useState<Mode>(route.params?.mode ?? 'barcode');
  const [torch, setTorch] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [manual, setManual] = useState(false);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const camera = useRef<CameraView>(null);
  const handled = useRef(false);

  useEffect(() => {
    if (route.params?.mode) {
      setMode(route.params.mode);
    }
  }, [route.params?.mode]);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [permission, requestPermission]);

  // 4.4.2 A2: 10 sn içinde okunamazsa elle giriş önerilir.
  useEffect(() => {
    if (!focused || mode !== 'barcode') {
      return undefined;
    }
    handled.current = false;
    setTimedOut(false);
    const timer = setTimeout(() => setTimedOut(true), SCAN_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [focused, mode]);

  const openProduct = useCallback(
    (gtin: string) => navigation.navigate('ProductResult', { barcode: gtin }),
    [navigation],
  );

  const onBarcode = useCallback(
    (result: BarcodeScanningResult) => {
      if (handled.current) {
        return;
      }
      const gtin = gtinFromCode(result.type, result.data);
      if (!gtin) {
        setMessage(t('scan.notFoodCode'));
        return;
      }
      handled.current = true;
      openProduct(gtin);
    },
    [openProduct, t],
  );

  const submitManual = (): void => {
    if (!isValidManualBarcode(code)) {
      setMessage(t('scan.manualInvalid'));
      return;
    }
    setMessage(null);
    openProduct(code.trim());
  };

  const upload = async (uri: string, width: number, height: number): Promise<void> => {
    setBusy(t(mode === 'receipt' ? 'scan.readingReceipt' : 'scan.analyzingMeal'));
    setMessage(null);
    try {
      const prepared = await prepareImage(uri, width, height);
      const form = await imageForm(prepared);
      if (mode === 'receipt') {
        const uploaded = await receiptsApi.upload(form);
        navigation.navigate('ReceiptReview', { upload: uploaded });
      } else {
        const analysis = await mealsApi.analyze(form);
        navigation.navigate('MealResult', { analysis });
      }
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const takePhoto = async (): Promise<void> => {
    let photo: { uri: string; width: number; height: number } | undefined;
    try {
      photo = await camera.current?.takePictureAsync({ quality: 0.8 });
    } catch {
      setMessage(t('scan.photoFailed'));
      return;
    }
    if (photo) {
      await upload(photo.uri, photo.width, photo.height);
    } else {
      setMessage(t('scan.photoFailed'));
    }
  };

  const pickFromGallery = async (): Promise<void> => {
    let picked: ImagePicker.ImagePickerResult;
    try {
      picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    } catch {
      setMessage(t('scan.photoFailed'));
      return;
    }
    if (!picked.canceled && picked.assets[0]) {
      const asset = picked.assets[0];
      await upload(asset.uri, asset.width, asset.height);
    }
  };

  const modeSelector = (
    <View style={styles.segment} accessibilityRole="tablist">
      {(['barcode', 'receipt', 'meal'] as Mode[]).map((m) => (
        <Pressable
          key={m}
          onPress={() => {
            setMode(m);
            setMessage(null);
            setManual(false);
          }}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === m }}
          style={[styles.segmentItem, mode === m && styles.segmentSelected]}
        >
          <Text style={[styles.segmentText, mode === m && styles.segmentTextSelected]}>{t(`scan.mode.${m}`)}</Text>
        </Pressable>
      ))}
    </View>
  );

  const manualEntry = (
    <View style={styles.manual}>
      <Alan
        label={t('scan.manualLabel')}
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        maxLength={13}
        hint={t('scan.manualHint')}
      />
      <Dugme label={t('scan.search')} onPress={submitManual} disabled={code.length === 0} />
    </View>
  );

  if (busy) {
    return (
      <SafeAreaView style={styles.safe}>
        <IlerlemeGostergesi label={busy} />
      </SafeAreaView>
    );
  }

  const denied = permission && !permission.granted;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {modeSelector}
      {denied ? (
        <View style={styles.denied}>
          <Text style={styles.deniedTitle}>{t('scan.permissionTitle')}</Text>
          <Text style={styles.deniedText}>{t(`scan.permissionWhy.${mode}`)}</Text>
          <Dugme label={t('scan.openSettings')} variant="secondary" onPress={() => void Linking.openSettings().catch(() => undefined)} />
          {mode === 'barcode' ? manualEntry : <Dugme label={t('scan.gallery')} onPress={() => void pickFromGallery()} />}
        </View>
      ) : (
        <View style={styles.flex}>
          {focused && permission?.granted ? (
            <CameraView
              ref={camera}
              style={styles.flex}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={mode === 'barcode' ? { barcodeTypes: ['ean13', 'ean8', 'upc_a', 'qr'] } : undefined}
              onBarcodeScanned={mode === 'barcode' && !manual ? onBarcode : undefined}
            />
          ) : (
            <View style={[styles.flex, styles.cameraOff]} />
          )}
          {mode === 'barcode' ? <View style={styles.frame} pointerEvents="none" accessibilityLabel={t('scan.frame')} /> : null}
          <Pressable
            onPress={() => setTorch((v) => !v)}
            accessibilityRole="switch"
            accessibilityState={{ checked: torch }}
            accessibilityLabel={t('scan.torch')}
            style={styles.torch}
          >
            <Text style={styles.torchText}>{torch ? '⚡' : '🔦'}</Text>
          </Pressable>
        </View>
      )}
      <View style={styles.bottom}>
        {message ? <HataBandi message={message} /> : null}
        {mode === 'barcode' && !denied ? (
          <>
            {timedOut && !manual ? <Text style={styles.timeout}>{t('scan.unreadable')}</Text> : null}
            {manual ? manualEntry : <Dugme label={t('scan.enterManually')} variant="secondary" onPress={() => setManual(true)} />}
          </>
        ) : null}
        {mode !== 'barcode' && !denied ? (
          <View style={styles.row}>
            <Dugme label={t('scan.takePhoto')} onPress={() => void takePhoto()} style={styles.flex} />
            <Dugme label={t('scan.gallery')} variant="secondary" onPress={() => void pickFromGallery()} style={styles.flex} />
          </View>
        ) : null}
        {mode === 'meal' ? <Text style={styles.hint}>{t('scan.mealHint')}</Text> : null}
        {mode === 'receipt' ? <Text style={styles.hint}>{t('scan.receiptHint')}</Text> : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  segment: {
    flexDirection: 'row',
    margin: screenPadding,
    backgroundColor: colors.surface,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  segmentItem: { flex: 1, minHeight: minTouch, alignItems: 'center', justifyContent: 'center' },
  segmentSelected: { backgroundColor: colors.primary },
  segmentText: { color: colors.primary, fontWeight: '600', fontSize: 15 },
  segmentTextSelected: { color: colors.onPrimary },
  cameraOff: { backgroundColor: '#000' },
  frame: {
    position: 'absolute',
    left: '12%',
    right: '12%',
    top: '30%',
    height: '28%',
    borderWidth: 3,
    borderColor: colors.onPrimary,
    borderRadius: radius.card,
  },
  torch: {
    position: 'absolute',
    right: space.lg,
    top: space.lg,
    width: minTouch,
    height: minTouch,
    borderRadius: minTouch / 2,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  torchText: { fontSize: 22 },
  bottom: { padding: screenPadding, gap: space.md },
  row: { flexDirection: 'row', gap: space.md },
  timeout: { color: colors.danger, fontWeight: '600', fontSize: 15 },
  manual: { gap: space.sm },
  hint: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  denied: { flex: 1, padding: screenPadding, gap: space.md },
  deniedTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  deniedText: { fontSize: 15, color: colors.text },
});
