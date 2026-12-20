// mobile/src/screens/LibraryScreen.tsx — FR-4.4.5, FR-4.4.9, UI-3.1.15
import React, { useState, useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Heart, PlusCircle, CheckCircle2 } from 'lucide-react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { MainStackParamList } from '../navigation/types';
import { useLibrary } from '../components/LocalLibrary';
import { Ekran } from '../components/Ekran';
import { EkranBasligi } from '../components/EkranBasligi';
import { Alan } from '../components/Alan';
import { UrunSatiri } from '../components/UrunSatiri';
import { Kart } from '../components/Kart';
import { LoadingRows } from '../components/LoadingRows';
import { HataBandi } from '../components/HataBandi';
import { Text, useTheme } from '../theme/Theme';
import { productsApi } from '../api/endpoints';
import type { Product, ScanItem } from '../api/types';
import { errorMessage } from '../utils/errors';

export function LibraryScreen({ navigation, route }: NativeStackScreenProps<MainStackParamList, 'Library'>) {
  const { t } = useTranslation(),
    { palette: p } = useTheme();
  const { favorites, favorite, photos, ready } = useLibrary();
  const [selected, setSelected] = useState<number[]>(route.params?.productId ? [route.params.productId] : []);
  const [cache, setCache] = useState<Record<number, Product>>({});
  const [recent, setRecent] = useState<ScanItem[]>([]);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Product[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [attempt, retry] = React.useReducer((x) => x + 1, 0);
  const [limit, setLimit] = useState(6);
  const query = q.trim();
  const shown = favorites.slice(0, limit);
  useEffect(() => {
    let active = true;
    setError('');
    setResults([]);
    setLoading(true);
    const timer = setTimeout(
      async () => {
        try {
          if (query.length >= 3) {
            const page = await productsApi.search(query);
            if (active) {
              setResults(page.items);
              setCache((prev) => ({ ...prev, ...Object.fromEntries(page.items.map((x) => [x.id, x])) }));
            }
          } else if (!query) {
            const scans = await productsApi.scans();
            if (active) setRecent(scans.items);
          }
        } catch (e) {
          if (active) setError(errorMessage(e));
        } finally {
          if (active) setLoading(false);
        }
      },
      query ? 350 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, attempt]);
  const needed = [...new Set([...selected, ...(query ? [] : shown)])].filter((id) => !cache[id]).join(',');
  useEffect(() => {
    if (!needed) return;
    let active = true;
    void Promise.allSettled(needed.split(',').map((id) => productsApi.get(Number(id)))).then((rows) => {
      if (!active) return;
      const next: Record<number, Product> = {};
      for (const row of rows)
        if (row.status === 'fulfilled') next[row.value.id] = row.value;
        else setError(errorMessage(row.reason));
      setCache((prev) => ({ ...prev, ...next }));
    });
    return () => {
      active = false;
    };
  }, [needed, attempt]);
  function toggle(id: number) {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 2 ? [...prev, id] : prev,
    );
  }
  const action = { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' } as const;
  function row(id: number, name?: string | null) {
    const item = cache[id],
      chosen = selected.includes(id),
      saved = favorites.includes(id);
    const disabled = !chosen && selected.length === 2;
    return (
      <View
        key={id}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          borderBottomColor: p.border,
          borderBottomWidth: 1,
        }}
      >
        <View style={{ flex: 1 }}>
          <UrunSatiri
            title={item?.name ?? name ?? t('common.unknownProduct')}
            photo={photos['product.' + id]}
            subtitle={item?.brand}
            onPress={() => navigation.push('ProductResult', { productId: id })}
          />
        </View>
        <Pressable
          style={action}
          accessibilityRole="button"
          disabled={!ready}
          onPress={() => void favorite(id)}
          accessibilityLabel={saved ? t('library.unstar') : t('library.star')}
        >
          <Heart size={20} color={p.action} fill={saved ? p.action : 'transparent'} />
        </Pressable>
        <Pressable
          style={action}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: chosen, disabled }}
          disabled={disabled}
          accessibilityLabel={t('library.pick', { name: item?.name ?? name })}
          onPress={() => toggle(id)}
        >
          {chosen ? (
            <CheckCircle2 color={p.success} />
          ) : (
            <PlusCircle color={disabled ? p.border : p.primary} />
          )}
        </Pressable>
      </View>
    );
  }
  const heading = { fontSize: 17, fontWeight: '700' } as const;
  const history = recent
    .filter(
      (x, i) =>
        x.product_id &&
        !favorites.includes(x.product_id) &&
        recent.findIndex((r) => r.product_id === x.product_id) === i,
    )
    .slice(0, 5);
  const fields: [string, (x: Product) => string | null][] = [
    [t('product.ingredients'), (x) => x.ingredients_text],
    [
      t('product.allergens'),
      (x) =>
        x.allergens.map((a) => a.name).join(', ') ||
        (x.allergens_confirmed ? t('product.none') : t('product.unknownLabel')),
    ],
    [t('product.traces'), (x) => x.traces.map((a) => a.name).join(', ')],
    [t('library.score'), (x) => x.nutri_score],
    [t('library.source'), (x) => x.source_note ?? t(`product.source.${x.source}`)],
  ];
  return (
    <Ekran header={<EkranBasligi title={t('library.title')} onBack={navigation.goBack} />}>
      <Alan search label={t('library.search')} value={q} onChangeText={setQ} />
      {selected.length > 0 && (
        <Text style={heading}>
          {t('library.compare')} · {selected.length}/2
        </Text>
      )}
      {selected.length < 2 && <Text>{t('library.hint')}</Text>}
      {error !== '' && <HataBandi message={error} onRetry={retry} />}
      {selected.length > 0 && (
        <Kart>
          <View style={{ padding: 14, gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 14 }}>
              {selected.map((id) => (
                <Pressable
                  key={id}
                  style={{ flex: 1, minHeight: 48 }}
                  accessibilityRole="button"
                  onPress={() => toggle(id)}
                >
                  <Text style={heading}>{cache[id]?.name ?? t('common.unknownProduct')}</Text>
                  <Text>{cache[id]?.brand}</Text>
                  {!!cache[id]?.unverified_label && (
                    <Text style={{ color: p.warning }}>{cache[id].unverified_label}</Text>
                  )}
                  <Text style={{ color: p.action }}>{t('library.drop')}</Text>
                </Pressable>
              ))}
            </View>
            {selected.length === 2 &&
              selected.every((id) => cache[id]) &&
              fields.map(([label, value]) => (
                <View
                  key={label}
                  style={{ gap: 6, borderTopWidth: 1, borderTopColor: p.border, paddingTop: 10 }}
                >
                  <Text style={{ fontWeight: '600' }}>{label}</Text>
                  <View style={{ flexDirection: 'row', gap: 14 }}>
                    {selected.map((id) => (
                      <Text key={id} style={{ flex: 1, lineHeight: 21 }}>
                        {value(cache[id]) || t('library.unknown')}
                      </Text>
                    ))}
                  </View>
                </View>
              ))}
          </View>
        </Kart>
      )}

      {loading && <LoadingRows label={t('library.search')} />}
      {query ? (
        <>
          {results.map((x) => row(x.id, x.name))}
          {!loading && !error && !results.length && (
            <Text>{query.length < 3 ? t('library.short') : t('library.none')}</Text>
          )}
        </>
      ) : (
        <>
          <Text style={heading}>{t('library.title')}</Text>
          <Text style={{ color: p.textMuted }}>{t('library.local')}</Text>
          {ready && !favorites.length && <Text>{t('library.empty')}</Text>}
          {shown.map((id) => row(id))}
          {limit < favorites.length && (
            <Pressable
              style={{ minHeight: 48 }}
              accessibilityRole="button"
              onPress={() => setLimit(limit + 6)}
            >
              <Text>{t('library.more')}</Text>
            </Pressable>
          )}
          {!!history.length && <Text style={heading}>{t('home.recentScans')}</Text>}
          {history.map((x) => row(x.product_id!, x.product_name))}
        </>
      )}
    </Ekran>
  );
}
