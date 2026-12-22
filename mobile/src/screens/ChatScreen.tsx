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
  Keyboard,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { chatApi, productsApi } from '../api/endpoints';
import type { ChatMessage, Product } from '../api/types';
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
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const { selectedIds, profiles } = useProfiles();
  const productName = route.params?.productName;
  const [latestReply, setLatestReply] = useState<number>();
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
      const response =
        !route.params?.productId
          ? await chatApi.send(contextualQuestion(trimmed, messages), selectedIds, undefined, true)
          : await chatApi.send(trimmed, selectedIds, route.params?.productId);
      setLatestReply(response.reply.id);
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
    <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
      <SafeAreaView
        style={styles.safe}
        edges={typing ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']}
      >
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
        <View style={{ paddingHorizontal: 20, display: typing ? 'none' : 'flex' }}>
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
        <View style={styles.flex}>
          <FlatList
            ref={list}
            style={styles.flex}
            onLayout={() => {
              if (messages.length) list.current?.scrollToEnd({ animated: false });
            }}
            data={messages}
            keyExtractor={(m) => String(m.id)}
            contentContainerStyle={[styles.messages, messages.length > 0 && styles.bottomAligned]}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              loading ? (
                <LoadingRows label={t('common.loading')} />
              ) : (
                <View style={{ gap: 12, paddingTop: 6 }}>
                  <Mark size={46} />
                  <Text style={{ fontWeight: '700', fontSize: 25 }}>{t('chat.welcome')}</Text>
                  <Text style={{ color: colors.textMuted, lineHeight: 22 }}>
                    {t(process.env.EXPO_PUBLIC_PRESENTATION === 'true' ? 'chat.demo' : 'chat.empty')}
                  </Text>
                  {(
                    t(route.params?.productId ? 'chat.productTopics' : 'chat.topics', {
                      returnObjects: true,
                    }) as string[]
                  ).map((q) => (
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
                <TibbiUyari compact />
              </>
            }
            onContentSizeChange={() => {
              if (messages.length) list.current?.scrollToEnd({ animated: false });
            }}
            renderItem={({ item, index }) =>
              item.role === 'ASISTAN' &&
              needsLookup(messages, index, !!route.params?.productId) ? (
                <ProductLookup
                  autoSearch={latestReply === item.id && index === messages.length - 1}
                  question={lookupQuestion(messages, index)}
                  onAsk={name => {
                    setText(t('chat.generalPrompt', { name }));
                    input.current?.focus();
                  }}
                  onProduct={productId => navigation.navigate('ProductResult', { productId })}
                  onLabel={name => navigation.navigate('LabelCheck', { name: name || productName || t('product.ingredients') })}
                />
              ) : (
                <View style={[styles.bubble, item.role === 'KULLANICI' ? styles.mine : styles.theirs]}>
                  {item.role === 'ASISTAN' && ['LLM', 'UYUM_MOTORU', 'SUNUM'].includes(item.origin ?? '') && (
                    <Text style={styles.sourcesTitle}>
                      {t(
                        item.origin === 'LLM'
                          ? 'chat.model'
                          : item.origin === 'SUNUM'
                            ? 'chat.guide'
                            : 'chat.engine',
                      )}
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
              )
            }
          />
          {!route.params?.productId && (
            <Text style={styles.aiNotice}>{t('chat.aiActive')}</Text>
          )}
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
                style={[styles.input, typing && { maxHeight: 88 }]}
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
        </View>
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
    </KeyboardAvoidingView>
  );
}

// Carry only a recognized food topic across turns. Never forward a previous message.
export function contextualQuestion(question: string, messages: ChatMessage[]): string {
  const normalized = normalizeFood(question);
  if (question.length > 460 || noBarcode(question) ||
      !/^(peki\b|ya\b|bunun\b|onda\b|bunu\b|ne kadar\b|kac kalori\b|kalorisi\b|daha fazla\b|biraz daha\b|neden\b|nasil\b|alternatifi\b|besin degerleri\b)/.test(normalized)) return question;
  const foods = /\b(gofret|ayran|biskuvi|cikolata|yogurt|ekmek|peynir|dondurma|sut|elma|muz|yumurta|yulaf|pirinc|bulgur|mercimek|nohut|tavuk|brokoli|makarna|kefir|balik|kahve|zeytinyagi)\b/g;
  const recent = messages.slice(-4).reverse();
  const previous = recent.find(m => m.role === 'KULLANICI' && !noBarcode(m.content));
  if (!previous || normalized.match(foods)) return question;
  const topics = [...new Set(normalizeFood(previous.content).match(foods) ?? [])];
  if (topics.length !== 1) return question;
  const name = previous.content.split(/[^a-zA-ZçÇğĞıİöÖşŞüÜ]+/).find(w => normalizeFood(w) === topics[0]);
  return name ? `${name} · ${question}` : question;
}

function normalizeFood(text: string) {
  return text.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
}

function noBarcode(text: string) {
  return /\b(?:barkod\w* (?:yok|bulama\w*|olma\w*|okun\w*|bilmiyor\w*)|barkodsuz)\b/.test(normalizeFood(text));
}

function lookupQuestion(messages: ChatMessage[], index: number) {
  const question = messages[index - 1]?.content ?? '';
  const prior = messages[index - 3];
  return noBarcode(question) && prior?.role === 'KULLANICI' && asksAboutLabel(prior.content)
    ? prior.content : question;
}

function needsLookup(messages: ChatMessage[], index: number, hasProduct: boolean) {
  const reply = messages[index];
  const question = messages[index - 1];
  if (question?.role !== 'KULLANICI' || reply.origin === 'UYUM_MOTORU' || reply.origin === 'ON_FILTRE' ||
      /doktor|tedavi|ilaç dozu/i.test(reply.content)) return false;
  const label = asksAboutLabel(question.content);
  if (reply.origin === 'LLM' && reply.sources.length && !hasProduct &&
      /^(genel olarak|genellikle|genelde)\b/.test(normalizeFood(question.content))) return false;
  if (reply.origin === 'LLM' && label) return true;
  return !hasProduct && !reply.sources.length && (label || noBarcode(question.content));
}

export function productQuery(text: string) {
  return text.replace(/^(?:barkodsuz|barkodu olmayan|barkodsuz ürün)\s+/iu, '').replace(/\b(?:barkod\S*|bulamadım|yok|bilmiyorum|olmadan)\s*/giu, '')
    .split(/\s+(?:içinde|icinde|içeri|iceri|içindekiler|icindekiler|ne var|hakkında|var mı|palm|gluten|alerjen)/iu)[0]
    .replace(/[?.!,]+$/g, '').trim().slice(0, 100);
}

function ProductLookup({ question, onProduct, onLabel, onAsk, autoSearch }: {
  autoSearch: boolean;
  onAsk: (name: string) => void;
  question: string; onProduct: (id: number) => void; onLabel: (name: string) => void;
}) {
  const styles = useStyles();
  const { palette } = useTheme();
  const { t } = useTranslation();
  const [query, setQuery] = useState(() => productQuery(question));
  const [rows, setRows] = useState<Product[]>([]);
  const [notice, setNotice] = useState('');
  const [searching, setSearching] = useState(false);
  const category = normalizeFood(query).match(/\b(gofret|ayran|biskuvi|cikolata|yogurt|ekmek|peynir|dondurma)\b/)?.[1];
  const attempted = useRef(false);
  useEffect(() => {
    if (!autoSearch || attempted.current || query.trim().length < 2) return;
    attempted.current = true;
    void search();
  }, [autoSearch]);
  async function search() {
    if (searching || query.trim().length < 2) return;
    setSearching(true);
    setNotice('');
    try {
      const words = normalizeFood(query).split(/\s+/).filter(Boolean);
      let result = await productsApi.search(query.trim());
      if (!result.items.length && category && words.length > 1) {
        result = await productsApi.search(category);
      }
      const matches = result.items.filter(row => {
        const title = normalizeFood([row.brand, row.name].join(' '));
        return words.every(word => title.includes(word));
      });
      setRows(matches.slice(0, 5));
      if (!matches.length) setNotice(t('chat.missing'));
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setSearching(false);
    }
  }
  return (
    <View style={[styles.bubble, styles.theirs, { gap: 8, width: '100%', maxWidth: '100%' }]}>
      <Text style={styles.sourcesTitle}>{t('chat.catalogTitle')}</Text>
      {category && <Text style={styles.theirsText}>{t(`chat.food.${category}`)}</Text>}
      <Text style={styles.theirsText}>{t('chat.byName')}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <TextInput style={[styles.input, styles.flex]} value={query} maxLength={100}
          accessibilityLabel={t('chat.name')} placeholder={t('chat.name')}
          placeholderTextColor={palette.textMuted} editable={!searching}
          onChangeText={v => { setRows([]); setNotice(''); setQuery(v); }}
          onSubmitEditing={search} returnKeyType="search" />
        <Pressable accessibilityRole="button" disabled={searching || query.trim().length < 2}
          onPress={search} style={{ minHeight: 48, justifyContent: 'center' }}>
          <Text style={{ color: palette.action, fontWeight: '700' }}>{t(searching ? 'common.loading' : 'chat.lookup')}</Text>
        </Pressable>
      </View>
      {!!notice && <Text accessibilityLiveRegion="polite" style={styles.theirsText}>{notice}</Text>}
      {rows.map(row => (
        <Pressable key={row.id} accessibilityRole="button" onPress={() => onProduct(row.id)}
          style={{ paddingVertical: 8, minHeight: 48 }}>
          <Text style={{ color: palette.action, fontWeight: '700' }}>{[row.brand, row.name].filter(Boolean).join(' · ')}</Text>
          {!!row.unverified_label && <Text style={{ color: palette.warning }}>{row.unverified_label}</Text>}
          <Text style={styles.theirsText}>{row.ingredients_text || t('chat.noIngredients')}</Text>
          {!!row.source && <Text style={{ fontSize: 13, color: palette.textMuted }}>
            {row.source_note ?? t(`product.source.${row.source}`)}
          </Text>}
        </Pressable>
      ))}
      {!!query.trim() && (
        <Pressable accessibilityRole="button" style={{ paddingVertical: 12 }} onPress={() => onAsk(query.trim())}>
          <Text style={{ fontWeight: '700', color: palette.action }}>{t('chat.askGeneral')}</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" style={{ paddingVertical: 14 }} onPress={() => onLabel(query.trim())}>
        <Text style={{ fontWeight: '700', color: palette.action }}>{t('product.checkLabel')}</Text>
      </Pressable>
    </View>
  );
}

export function asksAboutLabel(question: string) {
  const normalized = question
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i');
  return /\b(icinde|icerigi|icerikleri|iceriyor|icerir mi|iceriginde|icindekiler|(?:palm|gluten|sut|laktoz|seker|alerjen|findik|soya|yumurta|yer fistigi)(?: yagi)? (?:var mi|bulunur mu))\b/.test(
    normalized,
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    chips: { flexGrow: 0 },
    chipsContent: { paddingHorizontal: screenPadding, paddingBottom: space.sm },
    bottomAligned: { flexGrow: 1, justifyContent: 'flex-end' },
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
    aiNotice: {
      textAlign: 'center', fontSize: 11, lineHeight: 15, color: colors.textMuted,
      paddingHorizontal: 12, paddingVertical: 4,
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
