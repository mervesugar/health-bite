// mobile/src/screens/ScanScreen.tsx — E3, FR-4.4.1–4.4.2, FR-4.4.8, FR-4.3.1, FR-4.6.1, HI-3.2.1–3.2.4
/** Tek kamera, cihazda fotoğraf önerisi ve gönderim onayı. HI-3.2.5, UI-3.1.15 */
import { TibbiUyari } from '../components/TibbiUyari';
import { ProfilePicker } from '../components/ProfilePicker';
import type { PhotoKind } from '../utils/scanHint';
import { Text, themed, useTheme } from '../theme/Theme';
import {
  Camera,
  Images,
  ReceiptText,
  ScanBarcode,
  Utensils,
  Keyboard,
  Check,
  UserRound,
  Flashlight,
  FlashlightOff,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, ScrollView, Platform, Linking, Pressable, StyleSheet, View } from 'react-native';
import { PresentationAI } from '../components/PresentationAI';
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
import { errorMessage } from '../utils/errors';
import { useProfiles } from '../auth/ProfilesContext';
import {
  suggestPhoto,
  discardTemp,
  gtinFromCode,
  imageForm,
  isValidManualBarcode,
  prepareImage,
} from '../utils/image';

type Props = CompositeScreenProps<
  BottomTabScreenProps<TabParamList, 'Scan'>,
  NativeStackScreenProps<MainStackParamList>
>;
type Shot = { uri: string; width: number; height: number; owned: boolean };

const SCAN_TIMEOUT_MS = 10_000;

export function ScanScreen({ navigation, route }: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: p } = useTheme();
  const [help, setHelp] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const { t } = useTranslation();
  const [useAI, setUseAI] = useState(false);
  const { profiles, selectedIds } = useProfiles();
  const names = profiles
    .filter((p) => selectedIds.includes(p.id))
    .map((p) => p.name.trim().replace(/^./u, (c) => c.toLocaleUpperCase('tr-TR')))
    .join(', ');
  const [cameraKey, restart] = React.useReducer((x) => x + 1, 0);
  const [ready, setReady] = useState(false);
  const focused = useIsFocused();
  const [permission, requestPermission, checkPermission] = useCameraPermissions({ get: false });

  const [automatic, toggle] = useState(!route.params?.mode || route.params.mode === 'barcode');
  const [shot, setShot] = useState<Shot | null>(null);
  const [hint, setHint] = useState<PhotoKind | null>(null);
  const [kind, select] = useState<PhotoKind | null>(null);
  const pending = useRef<Shot | null>(null);
  const revision = useRef(0);
  const working = useRef(false);
  const supported = Platform.OS !== 'web' || 'BarcodeDetector' in globalThis;
  const resetPhoto = useCallback(() => {
    setUseAI(false);
    revision.current++;
    const old = pending.current;
    pending.current = null;
    if (old?.owned) void discardTemp(old.uri);
    working.current = false;
    setShot(null);
    setHint(null);
    select(null);
    setMessage(null);
    setBusy(null);
    setReady(false);
  }, []);
  useEffect(() => {
    if (!shot) return;
    const timer = setTimeout(resetPhoto, 290000);
    return () => clearTimeout(timer);
  }, [shot, resetPhoto]);

  const [torch, setTorch] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [manual, setManual] = useState(false);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const camera = useRef<CameraView>(null);

  const handled = useRef(false);
  const previous = useRef('');
  const [repeat, setRepeat] = useState(false);

  useEffect(() => {
    if (!focused) return;
    handled.current = false;
    setRepeat(false);
    resetPhoto();
    restart();
    setManual(route.params?.manualCode !== undefined);
    setCode(route.params?.manualCode ?? '');
    setTorch(false);
    toggle(!route.params?.mode || route.params.mode === 'barcode');
    return () => {
      revision.current++;
      const old = pending.current;
      pending.current = null;
      if (old?.owned) void discardTemp(old.uri);
    };
  }, [route.params?.manualCode, route.params?.mode, focused, resetPhoto]);

  useEffect(() => {
    if (!focused) {
      setReady(false);
      setTorch(false);
      return;
    }
    const refresh = () => void checkPermission().catch(() => undefined);
    refresh();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => sub.remove();
  }, [focused, checkPermission]);
  async function enableCamera() {
    setAsking(true);
    setMessage(null);
    setHelp(false);
    try {
      if (failed) {
        setFailed(false);
        restart();
        return;
      }
      if (Platform.OS !== 'web' && permission && !permission.canAskAgain) {
        await Linking.openSettings();
        return;
      }
      const response = await requestPermission();
      if (!response.granted) setHelp(true);
    } catch {
      setHelp(true);
      setMessage(t('library.camera'));
    } finally {
      setAsking(false);
    }
  }

  // 4.4.2 A2: 10 sn içinde okunamazsa elle giriş önerilir.
  useEffect(() => {
    setTimedOut(false);
    if (!focused || !automatic || !ready || manual || shot || !supported) {
      return undefined;
    }
    handled.current = false;
    const timer = setTimeout(() => setTimedOut(true), SCAN_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [focused, automatic, ready, manual, shot, supported]);

  const openProduct = useCallback(
    (gtin: string) => navigation.navigate('ProductResult', { barcode: gtin }),
    [navigation],
  );

  const onBarcode = useCallback(
    (result: BarcodeScanningResult) => {
      if (handled.current || working.current || !automatic || !focused || manual || shot) {
        return;
      }
      const gtin = gtinFromCode(result.type, result.data);
      if (!gtin) {
        setMessage(t('scan.notFoodCode'));
        return;
      }
      if (gtin === previous.current) {
        setRepeat(true);
        return;
      }
      previous.current = gtin;
      handled.current = true;
      openProduct(gtin);
    },
    [openProduct, t, automatic, focused, manual, shot],
  );

  const submitManual = (): void => {
    if (!isValidManualBarcode(code)) {
      setMessage(t('scan.manualInvalid'));
      return;
    }
    if (handled.current) return;
    handled.current = true;
    setMessage(null);
    openProduct(code.trim());
  };

  const manualEntry = (
    <View style={styles.manual}>
      <Alan
        label={t('scan.manualLabel')}
        value={code}
        autoFocus
        onChangeText={(v) => {
          setCode(v.replace(/\s/g, ''));
          setMessage(null);
        }}
        keyboardType="number-pad"
        maxLength={24}
        hint={t('scan.manualHint')}
      />
      <Dugme label={t('scan.search')} onPress={submitManual} disabled={code.length === 0} />
    </View>
  );

  async function getPhoto(gallery: boolean) {
    if (working.current || (handled.current && automatic && ready)) return;
    working.current = true;
    setMessage(null);
    const ticket = ++revision.current;
    try {
      let photo: Shot | undefined;
      if (gallery) {
        const picker = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
        if (!picker.canceled && picker.assets[0])
          photo = { ...picker.assets[0], owned: Platform.OS !== 'web' };
      } else {
        const captured = await camera.current?.takePictureAsync({ quality: 0.85 });
        if (captured) photo = { ...captured, owned: true };
      }
      if (!photo) return;
      if (ticket !== revision.current) {
        if (photo.owned) await discardTemp(photo.uri);
        return;
      }
      pending.current = photo;
      setTorch(false);
      setReady(false);
      setBusy(t('scan.checking'));
      setShot(photo);
      const guess = await suggestPhoto(photo.uri, photo.width, photo.height);
      if (ticket !== revision.current) return;
      setHint(automatic ? guess : null);
      const shortcut = route.params?.mode;
      select(!automatic && shortcut && shortcut !== 'barcode' ? shortcut : guess);
    } catch {
      if (ticket === revision.current) setMessage(t('library.camera'));
    } finally {
      if (ticket === revision.current) {
        setBusy(null);
        working.current = false;
      }
    }
  }
  async function submit() {
    if (!shot || !kind || working.current) return;
    const ticket = revision.current;
    working.current = true;
    setMessage(null);
    setBusy(t(kind === 'receipt' ? 'scan.readingReceipt' : 'scan.analyzingMeal'));
    let prepared: string | undefined;
    try {
      prepared = await prepareImage(shot.uri, shot.width, shot.height, kind === 'receipt');
      const body = await imageForm(prepared);
      if (ticket !== revision.current) return;
      if (kind === 'receipt') {
        const upload = await receiptsApi.upload(body);
        if (ticket === revision.current) {
          resetPhoto();
          navigation.navigate('ReceiptReview', { upload });
        }
      } else {
        if (useAI) body.append('use_ai', 'true');
        setUseAI(false);
        const analysis = await mealsApi.analyze(body);
        if (ticket === revision.current) {
          pending.current = null;
          resetPhoto();
          navigation.navigate('MealResult', { analysis, uri: shot.uri });
        }
      }
    } catch (e) {
      if (ticket === revision.current) {
        if (kind === 'receipt') resetPhoto();
        setMessage(errorMessage(e));
      }
    } finally {
      if (prepared && prepared !== shot.uri) await discardTemp(prepared);
      if (ticket === revision.current) {
        working.current = false;
        setBusy(null);
      }
    }
  }
  const live = permission?.granted && !failed && !manual && !shot;
  const profilesRow = names ? (
    <View style={styles.people}>
      {profiles.length > 1 ? (
        <ProfilePicker selectionLabel={names} disabled={!!busy} />
      ) : (
        <View style={styles.person}>
          <UserRound size={18} color={p.textMuted} />
          <Text style={styles.personName}>{names}</Text>
        </View>
      )}
    </View>
  ) : null;
  const manualFirst = !supported && !live && automatic;
  const enterCode = () => {
    setReady(false);
    setTorch(false);
    setManual(true);
    setMessage(null);
  };
  const controls = (
    <View style={styles.controls}>
      <Pressable accessibilityRole="button" onPress={() => void getPhoto(true)} style={styles.side}>
        <Images color={p.primary} size={24} />
        <Text style={styles.sideText}>{t('scan.gallery')}</Text>
      </Pressable>
      {live && (
        <Pressable
          disabled={!ready}
          accessibilityRole="button"
          accessibilityLabel={t('scan.takePhoto')}
          onPress={() => void getPhoto(false)}
          style={({ pressed }) => [styles.shutter, (!ready || pressed) && { opacity: 0.55 }]}
        >
          <View style={styles.inner}>
            <Camera color={p.onAction} size={25} />
          </View>
        </Pressable>
      )}
      <Pressable
        accessibilityRole="button"
        disabled={asking}
        onPress={manualFirst ? () => void enableCamera() : enterCode}
        style={styles.side}
      >
        {manualFirst ? <Camera color={p.primary} size={24} /> : <Keyboard color={p.primary} size={24} />}
        <Text style={styles.sideText}>{t(manualFirst ? 'scan.enable' : 'scan.enterManually')}</Text>
      </Pressable>
    </View>
  );
  const error = message ? <HataBandi message={message} /> : null;
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading}>
          {manual ? t('scan.heading.barcode') : shot ? t('scan.preview') : t('scan.autoTitle')}
        </Text>
        {live && supported && (
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: automatic }}
            accessibilityLabel={t(automatic ? 'scan.pause' : 'scan.autoBack')}
            onPress={() => {
              toggle(!automatic);
              setMessage(null);
            }}
            style={styles.switch}
          >
            <ScanBarcode size={20} color={p.primary} />
            <Text style={styles.personName}>{t(automatic ? 'scan.automatic' : 'scan.photoOnly')}</Text>
            <View style={[styles.dot, { backgroundColor: automatic ? p.success : p.textMuted }]} />
          </Pressable>
        )}
      </View>
      {profilesRow}
      {busy ? (
        <View style={styles.center}>
          <IlerlemeGostergesi label={busy} />
        </View>
      ) : manual ? (
        <ScrollView contentContainerStyle={styles.panel} keyboardShouldPersistTaps="handled">
          <Text style={styles.body}>{t('scan.manualInfo')}</Text>
          {manualEntry}
          {error}
          <Dugme
            label={t('scan.back')}
            variant="secondary"
            onPress={() => {
              setMessage(null);
              setManual(false);
            }}
          />
          <TibbiUyari />
        </ScrollView>
      ) : shot ? (
        <ScrollView contentContainerStyle={styles.panel}>
          <Image
            accessibilityLabel={t('scan.previewAlt')}
            source={{ uri: shot.uri }}
            resizeMode="contain"
            style={styles.preview}
          />
          <Text accessibilityRole="header" style={styles.title}>
            {hint ? t(`scan.suggestion.${hint}`) : t('scan.choose')}
          </Text>
          <View style={styles.options}>
            {(['receipt', 'meal'] as const).map((k) => (
              <Pressable
                key={k}
                accessibilityRole="radio"
                accessibilityState={{ checked: kind === k }}
                onPress={() => {
                  setUseAI(false);
                  select(k);
                  setMessage(null);
                }}
                style={[styles.option, kind === k && styles.chosen]}
              >
                {React.createElement(k === 'receipt' ? ReceiptText : Utensils, {
                  color: p.primary,
                  size: 20,
                })}
                <Text style={styles.personName}>{t(`scan.mode.${k}`)}</Text>
                {kind === k && <Check color={p.accent} size={19} />}
              </Pressable>
            ))}
          </View>
          <Text style={styles.body}>{t('scan.review')}</Text>
          {kind === 'meal' && (
            <PresentationAI kind="meal" value={useAI} onChange={setUseAI} />
          )}
          {error}
          <Dugme
            disabled={!kind}
            label={kind ? t(`scan.send.${kind}`) : t('scan.askType')}
            onPress={() => void submit()}
          />
          <Dugme label={t('scan.back')} variant="link" onPress={resetPhoto} />
          <TibbiUyari />
        </ScrollView>
      ) : live ? (
        <ScrollView contentContainerStyle={styles.livePanel} keyboardShouldPersistTaps="handled">
          {repeat && automatic && <Dugme label={t('label.repeat')} variant="secondary" onPress={()=>{
            if (handled.current || working.current) return;
            handled.current = true;
            openProduct(previous.current);
          }}/>}
          <View style={styles.camera}>
            {focused && (
              <CameraView
                testID="scan-camera"
                key={cameraKey}
                ref={camera}
                style={StyleSheet.absoluteFill}
                facing="back"
                enableTorch={torch}
                onCameraReady={() => setReady(true)}
                onMountError={() => {
                  setFailed(true);
                  setReady(false);
                  setMessage(t('library.camera'));
                }}
                barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'qr'] }}
                onBarcodeScanned={automatic && ready && supported ? onBarcode : undefined}
              />
            )}
            <Pressable
              accessibilityLabel={t('scan.torch')}
              accessibilityRole="switch"
              accessibilityState={{ checked: torch }}
              onPress={() => setTorch(!torch)}
              style={[styles.torch, torch && { backgroundColor: '#BC3D21' }]}
            >
              {React.createElement(torch ? Flashlight : FlashlightOff, { color: 'white', size: 23 })}
            </Pressable>
            <View
              pointerEvents="none"
              style={[styles.frame, (!automatic || !supported) && { height: '56%' }]}
            >
              {[0, 1, 2, 3].map((i) => (
                <View
                  key={i}
                  style={[
                    styles.corner,
                    i < 2 ? { top: 0 } : { bottom: 0 },
                    i % 2 ? { right: 0 } : { left: 0 },
                    { transform: [{ rotate: (i === 2 ? 270 : i === 3 ? 180 : i * 90) + 'deg' }] },
                  ]}
                />
              ))}
            </View>
            <View style={styles.tip}>
              <Text style={styles.white}>
                {!supported ? t('scan.unsupported') : automatic ? t('scan.live') : t('scan.photoOnly')}
              </Text>
            </View>
          </View>
          {error}
          <Text accessibilityLiveRegion="polite" style={styles.hint}>
            {timedOut ? t('scan.unreadable') : t('scan.captureHelp')}
          </Text>
          {controls}
          <TibbiUyari />
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.panel}>
          <View style={styles.art}>
            <Image accessible={false} source={require('../../assets/vegetables.jpg')} style={styles.dish} />
            <View style={styles.paper}>
              <ReceiptText size={24} color="#45685A" />
              {[1, 2, 3, 4, 5].map((i) => (
                <View
                  key={i}
                  style={{
                    height: 4,
                    borderRadius: 2,
                    width: i % 2 ? '100%' : '70%',
                    backgroundColor: '#BDCCC4',
                  }}
                />
              ))}
            </View>
            <View style={styles.code}>
              <ScanBarcode color="#142239" size={69} strokeWidth={1.4} />
            </View>
          </View>
          <Text style={styles.title}>{t('scan.guideTitle')}</Text>
          <Text style={styles.body}>{t(supported ? 'scan.lead' : 'scan.unsupported')}</Text>
          {error}
          {manualFirst ? (
            <Dugme label={t('scan.enterManually')} onPress={enterCode} />
          ) : (
            <Dugme
              label={t(
                Platform.OS !== 'web' && permission && !permission.canAskAgain && !failed
                  ? 'scan.openSettings'
                  : 'scan.enable',
              )}
              onPress={() => void enableCamera()}
              loading={asking}
            />
          )}
          {controls}
          {Platform.OS === 'web' && (permission?.status === 'denied' || help) && (
            <View>
              <Dugme label={t('scan.permissionHelp')} variant="link" onPress={() => setHelp(!help)} />
              {help && <Text style={styles.body}>{t('scan.webPermission')}</Text>}
            </View>
          )}
          <TibbiUyari />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const useStyles = themed((p) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: p.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      paddingVertical: 4,
      minHeight: 58,
      flexWrap: 'wrap',
    },
    heading: { fontSize: 26, fontWeight: '700', letterSpacing: -0.65, color: p.primary, flexShrink: 1 },
    people: { paddingHorizontal: 20, paddingBottom: 4 },
    person: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
    personName: { fontWeight: '600', fontSize: 15, color: p.text },
    switch: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 48,
      borderRadius: 24,
      backgroundColor: p.surface,
      paddingHorizontal: 14,
    },
    dot: { width: 8, height: 8, borderRadius: 4 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    panel: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40, gap: 14 },
    manual: { gap: 12 },
    body: { fontSize: 16, lineHeight: 24, color: p.textMuted },
    title: { fontSize: 22, fontWeight: '700', color: p.text },
    preview: { height: 250, width: '100%', backgroundColor: p.iconTile, borderRadius: 18 },
    options: { flexDirection: 'row', gap: 10 },
    option: {
      flex: 1,
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      borderWidth: 1,
      borderRadius: 15,
      borderColor: p.border,
    },
    chosen: { backgroundColor: p.peach, borderColor: p.action },
    livePanel: { flexGrow: 1, paddingBottom: 24, gap: 14 },
    camera: {
      minHeight: 320,
      flexGrow: 1,
      marginHorizontal: 12,
      backgroundColor: '#101923',
      borderRadius: 22,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
    },
    torch: {
      position: 'absolute',
      top: 16,
      right: 16,
      width: 48,
      height: 48,
      backgroundColor: '#101923ba',
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    frame: { width: '80%', height: '32%' },
    corner: {
      position: 'absolute',
      width: 28,
      height: 28,
      borderColor: 'white',
      borderTopWidth: 3,
      borderLeftWidth: 3,
      borderTopLeftRadius: 12,
    },
    tip: {
      position: 'absolute',
      bottom: 16,
      left: 16,
      right: 16,
      padding: 10,
      borderRadius: 15,
      backgroundColor: '#101923cc',
    },
    white: { color: 'white', fontWeight: '600', fontSize: 15, textAlign: 'center' },
    hint: { textAlign: 'center', fontSize: 15, lineHeight: 21, paddingHorizontal: 20, color: p.textMuted },
    controls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    side: { flex: 1, minHeight: 72, alignItems: 'center', justifyContent: 'center', gap: 6 },
    sideText: { textAlign: 'center', fontWeight: '600', fontSize: 14, color: p.primary },
    shutter: {
      width: 76,
      height: 76,
      borderRadius: 38,
      borderWidth: 2,
      borderColor: p.action,
      alignItems: 'center',
      justifyContent: 'center',
    },
    inner: {
      width: 62,
      height: 62,
      borderRadius: 31,
      backgroundColor: p.action,
      alignItems: 'center',
      justifyContent: 'center',
    },
    art: { height: 190, backgroundColor: p.hero, borderRadius: 22, overflow: 'hidden' },
    dish: { position: 'absolute', right: -30, top: -20, width: 220, height: 220, borderRadius: 110 },
    paper: {
      position: 'absolute',
      left: '12%',
      top: 20,
      padding: 16,
      gap: 8,
      width: 100,
      height: 145,
      transform: [{ rotate: '-10deg' }],
      backgroundColor: 'white',
      borderRadius: 7,
    },
    code: {
      position: 'absolute',
      bottom: 15,
      left: '31%',
      width: 90,
      borderRadius: 16,
      alignItems: 'center',
      backgroundColor: 'white',
      shadowColor: '#162439',
      shadowOpacity: 0.14,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 4,
    },
  }),
);
