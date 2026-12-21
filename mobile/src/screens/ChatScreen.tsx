// mobile/src/screens/ChatScreen.tsx — E6, FR-4.7.1–4.7.8, BR-5.5.14, NFR-5.2.1
/**
 * Gıda sohbeti: mesaj balonları, yanıt altında "Kaynaklar", 500 karakter sayacı (boş veya fazla
 * ise gönder pasif), üye seçici, son 20 mesaj, geçmişi sil, tıbbi uyarı.
 */
import { ArrowUp, ArrowUpRight, Trash2, Package } from 'lucide-react-native';
import { Mark } from '../components/Mark';
import { LoadingRows } from '../components/LoadingRows';
import { Text, themed, useTheme } from '../theme/Theme';
import { ProfilePicker } from '../components/ProfilePicker';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { PresentationAI } from '../components/PresentationAI';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { chatApi } from '../api/endpoints';
import type { ChatMessage } from '../api/types';
import { useProfiles } from '../auth/ProfilesContext';

import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { OnayPenceresi } from '../components/OnayPenceresi';
import { TibbiUyari } from '../components/TibbiUyari';
import type { MainStackParamList } from '../navigation/types';
import { minTouch, radius, screenPadding, space } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDateTime } from '../utils/format';

type Props = NativeStackScreenProps<MainStackParamList, 'Chat'>;

export const MAX_CHAT_LENGTH = 500;
const VISIBLE_MESSAGES = 20;

export function ChatScreen({ navigation, route }: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: colors } = useTheme();
  const { t } = useTranslation();
  const [useAI, setUseAI] = useState(false);
  useFocusEffect(useCallback(() => () => setUseAI(false), [route.params?.productId]));
  const { selectedIds, profiles } = useProfiles();
  const productName = route.params?.productName;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const input = useRef<React.ElementRef<typeof TextInput>>(null);
  const list = useRef<FlatList<ChatMessage>>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setMessages((await chatApi.history()).items.slice(-VISIBLE_MESSAGES));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const trimmed = text.trim();
  const canSend = trimmed.length > 0 && text.length <= MAX_CHAT_LENGTH && !busy && !loading;

  const send = async (): Promise<void> => {
    if (!canSend) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = useAI && !route.params?.productId
        ? await chatApi.send(trimmed, selectedIds, undefined, true)
        : await chatApi.send(trimmed, selectedIds, route.params?.productId);
      setMessages((m) => [...m, response.user_message, response.reply].slice(-VISIBLE_MESSAGES));
      setText('');
      setTimeout(() => list.current?.scrollToEnd({ animated: true }), 50);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <EkranBasligi
        title={t('chat.title')}
        onBack={navigation.goBack}
        right={
          messages.length ? (
            <Pressable
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={t('chat.clear')}
              style={{ height: 48, width: 48, alignItems: 'center', justifyContent: 'center' }}
              onPress={() => setConfirmClear(true)}
            >
              <Trash2 size={21} color={colors.textMuted} />
            </Pressable>
          ) : null
        }
      />
      <View style={{ paddingHorizontal: 20 }}>
        {profiles?.length === 1 ? (
          <Text>{profiles[0].name}</Text>
        ) : (
          <ProfilePicker
            disabled={busy}
            selectionLabel={profiles
              ?.filter((p) => selectedIds.includes(p.id))
              .map((p) => p.name)
              .join(', ')}
          />
        )}
        {!route.params?.productId && (
          <PresentationAI kind="question" disabled={busy} value={useAI} onChange={setUseAI} />
        )}
        {!!productName && (
          <View
            style={{
              flexDirection: 'row',
              gap: 10,
              alignItems: 'center',
              padding: 12,
              borderRadius: 14,
              backgroundColor: colors.hero,
            }}
          >
            <Package color={colors.primary} size={20} />
            <Text style={{ flex: 1, fontWeight: '600' }}>
              {t('chat.aboutProduct', { name: productName })}
            </Text>
          </View>
        )}
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={styles.messages}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            loading ? (
              <LoadingRows label={t('common.loading')} />
            ) : (
              <View style={{ gap: 12, paddingTop: 6 }}>
                <Mark size={46} />
                <Text style={{ fontWeight: '700', fontSize: 25 }}>{t('chat.welcome')}</Text>
                <Text style={{ color: colors.textMuted, lineHeight: 22 }}>{t(process.env.EXPO_PUBLIC_PRESENTATION === 'true' ? 'chat.demo' : 'chat.empty')}</Text>
                {(t(route.params?.productId ? 'chat.productTopics' : 'chat.topics', {
                  returnObjects: true,
                }) as string[])
                  .map((q) => (
                    <Pressable
                      key={q}
                      accessibilityRole="button"
                      onPress={() => {
                        setText(q);
                        input.current?.focus();
                      }}
                      style={{
                        flexDirection: 'row',
                        gap: 12,
                        alignItems: 'center',
                        padding: 14,
                        minHeight: 48,
                        borderRadius: 16,
                        backgroundColor: colors.surface,
                      }}
                    >
                      <Text style={{ flex: 1, lineHeight: 21, color: colors.primary, fontWeight: '600' }}>
                        {q}
                      </Text>
                      <ArrowUpRight size={19} color={colors.accent} />
                    </Pressable>
                  ))}
              </View>
            )
          }
          ListFooterComponent={
            <>
              {busy && (
                <Text accessibilityLiveRegion="polite" style={styles.empty}>
                  {t('chat.thinking')}
                </Text>
              )}
              <TibbiUyari />
            </>
          }
          onContentSizeChange={() => {
            if (messages.length) list.current?.scrollToEnd({ animated: false });
          }}
          renderItem={({ item }) => (
            <View style={[styles.bubble, item.role === 'KULLANICI' ? styles.mine : styles.theirs]}>
              {item.role === 'ASISTAN' && ['LLM', 'UYUM_MOTORU', 'SUNUM'].includes(item.origin ?? '') && (
                <Text style={styles.sourcesTitle}>
                  {t(item.origin === 'LLM' ? 'chat.model' : item.origin === 'SUNUM' ? 'chat.guide' : 'chat.engine')}
                </Text>
              )}
              <Text style={item.role === 'KULLANICI' ? styles.mineText : styles.theirsText}>
                {item.content}
              </Text>
              {item.role === 'ASISTAN' && item.sources.length > 0 ? (
                <View style={styles.sources}>
                  <Text style={styles.sourcesTitle}>{t('chat.sources')}</Text>
                  {item.sources.map((s) => (
                    <Text key={s} style={styles.source}>
                      • {s}
                    </Text>
                  ))}
                </View>
              ) : null}
              <Text style={styles.time}>{formatDateTime(item.created_at)}</Text>
            </View>
          )}
        />
        {error ? <HataBandi message={error} /> : null}
        <View style={styles.inputBar}>
          <View style={styles.flex}>
            <TextInput
              ref={input}
              editable={!busy}
              value={text}
              onChangeText={setText}
              placeholder={t('home.askPlaceholder')}
              placeholderTextColor={colors.textMuted}
              accessibilityLabel={t('home.askPlaceholder')}
              multiline
              style={styles.input}
            />
            <Text style={[styles.counter, text.length > MAX_CHAT_LENGTH && styles.counterOver]}>
              {t('chat.counter', { count: text.length, max: MAX_CHAT_LENGTH })}
            </Text>
          </View>
          <Pressable
            onPress={() => void send()}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel={t('chat.send')}
            accessibilityState={{ disabled: !canSend, busy }}
            style={[styles.send, !canSend && styles.sendDisabled]}
          >
            <ArrowUp size={23} color={colors.onAction} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      <OnayPenceresi
        visible={confirmClear}
        title={t('chat.clearTitle')}
        message={t('chat.clearMessage')}
        confirmLabel={t('common.delete')}
        destructive
        onCancel={() => setConfirmClear(false)}
        onConfirm={async () => {
          try {
            await chatApi.clear();
            setMessages([]);
          } catch (e) {
            setError(errorMessage(e));
          }
          setConfirmClear(false);
        }}
      />
    </SafeAreaView>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    chips: { flexGrow: 0 },
    chipsContent: { paddingHorizontal: screenPadding, paddingBottom: space.sm },
    messages: { padding: screenPadding, gap: space.md },
    empty: { color: colors.textMuted, textAlign: 'center', padding: space.xl },
    bubble: { maxWidth: '85%', borderRadius: radius.card, padding: space.md, gap: space.xs },
    mine: { alignSelf: 'flex-end', backgroundColor: colors.peach },
    theirs: {
      alignSelf: 'flex-start',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    mineText: { color: colors.text, lineHeight: 22, fontSize: 15 },
    theirsText: { color: colors.text, lineHeight: 22, fontSize: 15 },
    sources: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.xs },
    sourcesTitle: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
    source: { fontSize: 13, color: colors.textMuted },
    time: { fontSize: 11, color: colors.textMuted, alignSelf: 'flex-end' },
    inputBar: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      paddingHorizontal: screenPadding,
      paddingVertical: 12,
      gap: space.sm,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    input: {
      minHeight: minTouch,
      maxHeight: 120,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.card,
      backgroundColor: colors.surface,
      paddingHorizontal: space.md,
      paddingVertical: space.sm,
      fontSize: 15,
      color: colors.text,
    },
    counter: { fontSize: 12, color: colors.textMuted, alignSelf: 'flex-end', marginTop: 2 },
    counterOver: { color: colors.danger, fontWeight: '700' },
    send: {
      width: minTouch,
      height: minTouch,
      borderRadius: minTouch / 2,
      backgroundColor: colors.action,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 18,
    },
    sendDisabled: { opacity: 0.4 },
    sendIcon: { color: colors.onAction, fontSize: 20, fontWeight: '700' },
  }),
);
