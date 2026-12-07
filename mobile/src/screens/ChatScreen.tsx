// mobile/src/screens/ChatScreen.tsx — E6, FR-4.7.1–4.7.8, BR-5.5.14, NFR-5.2.1
/**
 * Gıda sohbeti: mesaj balonları, yanıt altında "Kaynaklar", 500 karakter sayacı (boş veya fazla
 * ise gönder pasif), üye seçici, son 20 mesaj, geçmişi sil, tıbbi uyarı.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { chatApi } from '../api/endpoints';
import type { ChatMessage } from '../api/types';
import { useProfiles } from '../auth/ProfilesContext';
import { Dugme } from '../components/Dugme';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { OnayPenceresi } from '../components/OnayPenceresi';
import { ProfilCipi } from '../components/ProfilCipi';
import { TibbiUyari } from '../components/TibbiUyari';
import type { MainStackParamList } from '../navigation/types';
import { colors, minTouch, radius, screenPadding, space } from '../theme/tokens';
import { errorMessage } from '../utils/errors';
import { formatDateTime } from '../utils/format';

type Props = NativeStackScreenProps<MainStackParamList, 'Chat'>;

export const MAX_CHAT_LENGTH = 500;
const VISIBLE_MESSAGES = 20;

export function ChatScreen({ navigation, route }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const { profiles, selectedIds, setSelectedIds } = useProfiles();
  const productName = route.params?.productName;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState(productName ? t('chat.aboutProduct', { name: productName }) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const list = useRef<FlatList<ChatMessage>>(null);

  const load = useCallback(async () => {
    try {
      setMessages((await chatApi.history()).items.slice(-VISIBLE_MESSAGES));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const trimmed = text.trim();
  const canSend = trimmed.length > 0 && text.length <= MAX_CHAT_LENGTH && !busy;

  const send = async (): Promise<void> => {
    if (!canSend) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await chatApi.send(trimmed, selectedIds, route.params?.productId);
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
        right={<Dugme label={t('chat.clear')} variant="link" onPress={() => setConfirmClear(true)} />}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={styles.chipsContent}>
        {profiles.map((p) => (
          <ProfilCipi
            key={p.id}
            label={p.is_owner ? t('profile.me') : p.name}
            selected={selectedIds.length === 0 || selectedIds.includes(p.id)}
            onPress={() => setSelectedIds(selectedIds.includes(p.id) ? selectedIds.filter((x) => x !== p.id) : [...selectedIds, p.id])}
          />
        ))}
      </ScrollView>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={styles.messages}
          ListEmptyComponent={<Text style={styles.empty}>{t('chat.empty')}</Text>}
          ListFooterComponent={<TibbiUyari />}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          renderItem={({ item }) => (
            <View style={[styles.bubble, item.role === 'KULLANICI' ? styles.mine : styles.theirs]}>
              <Text style={item.role === 'KULLANICI' ? styles.mineText : styles.theirsText}>{item.content}</Text>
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
            <Text style={styles.sendIcon}>{busy ? '…' : '↑'}</Text>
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

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  chips: { flexGrow: 0 },
  chipsContent: { paddingHorizontal: screenPadding, paddingBottom: space.sm },
  messages: { padding: screenPadding, gap: space.md },
  empty: { color: colors.textMuted, textAlign: 'center', padding: space.xl },
  bubble: { maxWidth: '85%', borderRadius: radius.card, padding: space.md, gap: space.xs },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  mineText: { color: colors.onPrimary, fontSize: 15 },
  theirsText: { color: colors.text, fontSize: 15 },
  sources: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: space.xs },
  sourcesTitle: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  source: { fontSize: 13, color: colors.textMuted },
  time: { fontSize: 11, color: colors.textMuted, alignSelf: 'flex-end' },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', padding: screenPadding, gap: space.sm, borderTopWidth: 1, borderTopColor: colors.border },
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
  send: { width: minTouch, height: minTouch, borderRadius: minTouch / 2, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  sendDisabled: { opacity: 0.4 },
  sendIcon: { color: colors.onPrimary, fontSize: 20, fontWeight: '700' },
});
