// mobile/src/screens/ShoppingListScreen.tsx — FR-4.8.6–4.8.8
/** Alışveriş listesi: plandan gelen eksik malzemeler; ekle, sil, alındı işaretle. */
import { Text, themed, useTheme } from '../theme/Theme';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { plansApi } from '../api/endpoints';
import type { ShoppingItem } from '../api/types';
import { Alan } from '../components/Alan';
import { ShoppingBasket, CheckCircle2, Circle } from 'lucide-react-native';
import { LoadingRows } from '../components/LoadingRows';
import { BosDurum } from '../components/BosDurum';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { Ayirici, Kart } from '../components/Kart';
import type { MainStackParamList } from '../navigation/types';
import { minTouch, space } from '../theme/tokens';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'ShoppingList'>;

export function ShoppingListScreen({ navigation }: Props): React.JSX.Element {
  const styles = useStyles();
  const { palette: colors } = useTheme();
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState(false);
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await plansApi.shoppingList()).items);
      setError(null);
      setLoaded(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<unknown>): Promise<void> => {
    try {
      await fn();
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const [pending, setPending] = useState<ShoppingItem | null>(null);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => {
      setPending(null);
      void act(() => plansApi.removeItem(pending.id));
    }, 5000);
    return () => clearTimeout(timer);
  }, [pending]);
  const [hide, setHide] = useState(false);
  const done = items.filter((x) => x.checked).length;
  return (
    <Ekran header={<EkranBasligi title={t('shopping.title')} onBack={navigation.goBack} />}>
      {error ? <HataBandi message={error} onRetry={load} /> : null}
      {items.length > 0 && (
        <View style={{ gap: 10 }}>
          <Text style={{ fontWeight: '700', fontSize: 18 }}>
            {t('shopping.progress', { done, total: items.length })}
          </Text>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.border }}>
            <View
              style={{
                height: 8,
                borderRadius: 4,
                backgroundColor: done === items.length ? colors.success : colors.action,
                width: `${(100 * done) / items.length}%`,
              }}
            />
          </View>
          <Dugme
            variant="link"
            label={t(hide ? 'shopping.show' : 'shopping.hide')}
            onPress={() => setHide(!hide)}
          />
        </View>
      )}
      <Alan label={t('shopping.add')} value={name} onChangeText={setName} />
      <Dugme
        label={t('common.add')}
        disabled={!name.trim()}
        onPress={() =>
          void act(async () => {
            await plansApi.addItem(name.trim());
            setName('');
          })
        }
      />
      {!loaded && !error && <LoadingRows label={t('common.loading')} />}
      {loaded && !items.length && !error && (
        <BosDurum icon={ShoppingBasket} message={t('shopping.empty')} detail={t('shopping.guide')} />
      )}
      {items.length > 0 && hide && done === items.length && !pending && (
        <BosDurum icon={CheckCircle2} message={t('shopping.complete')} />
      )}
      {items.length > 0 ? (
        <Kart>
          {items
            .filter((x) => pending?.id === x.id || !hide || !x.checked)
            .map((item, index) => (
              <View key={item.id}>
                {index > 0 ? <Ayirici /> : null}
                {pending?.id === item.id ? (
                  <View style={styles.row}>
                    <Text accessibilityLiveRegion="polite" style={styles.name}>
                      {t('library.pending', { name: item.name })}
                    </Text>
                    <Dugme label={t('library.undo')} variant="link" onPress={() => setPending(null)} />
                  </View>
                ) : (
                  <View style={styles.row}>
                    <Pressable
                      onPress={() => void act(() => plansApi.toggleItem(item.id, !item.checked))}
                      accessibilityRole="checkbox"
                      accessibilityLabel={item.name}
                      accessibilityState={{ checked: item.checked }}
                      style={[
                        styles.check,
                        { flex: 1, flexDirection: 'row', gap: 12, minHeight: 56, height: undefined },
                      ]}
                    >
                      {item.checked ? (
                        <CheckCircle2 size={23} color={colors.success} />
                      ) : (
                        <Circle size={23} color={colors.textMuted} />
                      )}
                      <Text style={[styles.name, item.checked && styles.done]}>{item.name}</Text>
                    </Pressable>
                    <Dugme
                      label={t('common.delete')}
                      variant="link"
                      disabled={!!pending}
                      onPress={() => setPending(item)}
                    />
                  </View>
                )}
              </View>
            ))}
        </Kart>
      ) : null}
    </Ekran>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, gap: space.sm },
    check: { width: minTouch, height: minTouch, alignItems: 'center', justifyContent: 'center' },
    checkText: { fontSize: 22, color: colors.primary },
    name: { flex: 1, fontSize: 15, color: colors.text },
    done: { textDecorationLine: 'line-through', color: colors.textMuted },
  }),
);
