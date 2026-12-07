// mobile/src/screens/ShoppingListScreen.tsx — FR-4.8.6–4.8.8
/** Alışveriş listesi: plandan gelen eksik malzemeler; ekle, sil, alındı işaretle. */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import { plansApi } from '../api/endpoints';
import type { ShoppingItem } from '../api/types';
import { Alan } from '../components/Alan';
import { BosDurum } from '../components/BosDurum';
import { Dugme } from '../components/Dugme';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { HataBandi } from '../components/HataBandi';
import { Ayirici, Kart } from '../components/Kart';
import type { MainStackParamList } from '../navigation/types';
import { colors, minTouch, space } from '../theme/tokens';
import { errorMessage } from '../utils/errors';

type Props = NativeStackScreenProps<MainStackParamList, 'ShoppingList'>;

export function ShoppingListScreen({ navigation }: Props): React.JSX.Element {
  const { t } = useTranslation();
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await plansApi.shoppingList()).items);
      setError(null);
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

  return (
    <Ekran header={<EkranBasligi title={t('shopping.title')} onBack={navigation.goBack} />}>
      {error ? <HataBandi message={error} onRetry={load} /> : null}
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
      {items.length === 0 ? <BosDurum message={t('shopping.empty')} /> : null}
      {items.length > 0 ? (
        <Kart>
          {items.map((item, index) => (
            <View key={item.id}>
              {index > 0 ? <Ayirici /> : null}
              <View style={styles.row}>
                <Pressable
                  onPress={() => void act(() => plansApi.toggleItem(item.id, !item.checked))}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: item.checked }}
                  style={styles.check}
                >
                  <Text style={styles.checkText}>{item.checked ? '☑' : '☐'}</Text>
                </Pressable>
                <Text style={[styles.name, item.checked && styles.done]}>{item.name}</Text>
                <Dugme label={t('common.delete')} variant="link" onPress={() => void act(() => plansApi.removeItem(item.id))} />
              </View>
            </View>
          ))}
        </Kart>
      ) : null}
    </Ekran>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, gap: space.sm },
  check: { width: minTouch, height: minTouch, alignItems: 'center', justifyContent: 'center' },
  checkText: { fontSize: 22, color: colors.primary },
  name: { flex: 1, fontSize: 15, color: colors.text },
  done: { textDecorationLine: 'line-through', color: colors.textMuted },
});
