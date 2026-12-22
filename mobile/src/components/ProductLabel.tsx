// mobile/src/components/ProductLabel.tsx — FR-4.4.5, FR-4.5.4
import React, { useState } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Product, Reason } from '../api/types';
import { Text, useTheme } from '../theme/Theme';
import { formatDecimal } from '../utils/format';
import { Kart } from './Kart';
import { AlertTriangle, ChevronDown, ChevronUp, CircleAlert, FlaskConical, Flame, Info, Layers, Wheat, Milk, Egg, Nut, Fish } from 'lucide-react-native';

export function ingredients(text: string) {
  let depth = 0;
  const parts = [''];
  text.split('').forEach((c, i) => {
    if (c === '(' || c === '[') depth++;
    if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
    if (!depth && (c === ';' || (c === ',' && !(/\d/.test(text[i - 1]) && /\d/.test(text[i + 1]))))) {
      parts.push('');
    } else parts[parts.length - 1] += c;
  });
  return parts.map((part) => part.trim()).filter(Boolean);
}

function number(value: number) {
  return formatDecimal(value, 2).replace(/,?0+$/, '');
}

export function labelCodes(text: string): string[] {
  const matches = text.match(/\bE[\s-]?\d{3,4}[a-z]?\b(?:\(i{1,3}v?\))?/gi) ?? [];
  return [...new Set(matches.map(code => code.replace(/[\s-]/g, '').toUpperCase()))];
}


const fold = (s: string) => s.toLocaleLowerCase('tr-TR').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, ' ').trim();

const families: Record<string, RegExp> = {
  sut: /\b(sut|sutu|sutlu|suttozu|peynir|yogurt|tereyagi|milk)\b/,
  gluten_iceren_tahillar: /\b(gluten|bugday|bugdayi|cavdar|arpa|wheat)\b/,
  yumurta: /\b(yumurta|yumurtasi|eggs?)\b/,
  sert_kabuklu_meyveler: /\b(findik|badem|ceviz|kaju|antep fistigi)\b/,
  yerfistigi: /\byer ?fistigi\b/,
  soya: /\b(soya|soy)\b/,
};

// Only highlight reasons from the engine. Keep traces separate.
export function ingredientWarning(part: string, reasons: Reason[], allergens: Product['allergens']) {
  const words = fold(part);
  let level: Reason['level'] | undefined;
  for (const reason of reasons) {
    if (reason.trace_only || reason.level === 'UYGUN') continue;
    const term = fold(reason.ingredient);
    if (!term) continue;
    const family = allergens.find(a => fold(a.name) === term)?.key;
    if ((' ' + words + ' ').includes(' ' + term + ' ') || (family && families[family]?.test(words))) {
      if (reason.level === 'UYGUN_DEGIL') return reason.level;
      level = reason.level;
    }
  }
  return level;
}

const additive = (s: string) => !/\b(icermez|katkisiz|koruyucusuz|yoktur)\b/.test(fold(s)) && /\b(kabartici\w*|emulgator\w*|koruyucu\w*|renklendirici\w*|stabilizator\w*|asitlik duzenleyici\w*|lesitin\w*|tatlandirici\w*|antioksidan\w*)\b/.test(fold(s));
const grades = ['#086842', '#487822', '#FFDA54', '#ED852D', '#B72B37'];

export function ProductLabel({ product: item, reasons = [] }: { product: Product; reasons?: Reason[] }) {
  const { t } = useTranslation();
  const { palette: p, dark } = useTheme();
  const [original, setOriginal] = useState(false);
  const [all, setAll] = useState(false);
  const [info, setInfo] = useState(false);
  const [basis, choose] = useState('base');
  const raw = item.ingredients_text?.trim() ?? '';
  const parts = ingredients(raw);
  const facts = item.nutrition;
  const entries = Object.entries(facts?.values ?? {}).filter(([, v]) => Number.isFinite(v) && v >= 0);
  const options = [{ key: 'base', size: 100 }];
  if (facts?.unit && facts.quantity) options.push({ key: 'pack', size: facts.quantity });
  if (facts?.unit && facts.serving_size) options.push({ key: 'portion', size: facts.serving_size });
  const factor = (options.find(o => o.key === basis)?.size ?? 100) / 100;
  const energy = entries.find(([key]) => key === 'energy-kcal')?.[1];
  const grade = item.nutri_score?.toUpperCase();
  const names = parts.filter(v => additive(v) && !labelCodes(v).length)
    .map(v => v.split(/[(:\[]/)[0].trim()).filter(Boolean);
  const additives = [...new Set([...labelCodes(raw), ...names])];
  const violet = dark ? '#D9C5FF' : '#6343A0';
  const lilac = dark ? '#37314E' : '#F2EDFF';
  const teal = dark ? '#A5E3D4' : '#185B55';
  const mint = dark ? '#213F42' : '#E7F4F1';
  const amber = dark ? '#443522' : '#FFF3DA';
  const rose = dark ? '#4B2936' : '#FFE9E9';
  const first = parts.map((part, i) => ({ part, i, level: ingredientWarning(part, reasons, item.allergens) }));
  const visible = first.filter(({ i, level }) => all || i < 12 || level);
  const hidden = first.filter(({ i, level }) => i >= 12 && !level).length;
  const Caret = original ? ChevronUp : ChevronDown;
  const quantity = (n: number) => n > 0 && n * factor < 0.01 ? '<0,01' : number(n * factor);
  const allergenIcons: Record<string, typeof Milk> = {
    sut: Milk, gluten_iceren_tahillar: Wheat, yumurta: Egg, sert_kabuklu_meyveler: Nut, balik: Fish,
  };
  return (
    <>
      <Kart style={s.card}>
        <View style={s.row}>
          <Layers size={21} color={teal} />
          <Text accessibilityRole="header" style={s.title}>{t('product.ingredients')}</Text>
          {!!parts.length && <Text style={[s.caption, { color: p.textMuted }]}>{t('label.countParts', { count: parts.length })}</Text>}
        </View>
        {!parts.length && <Text style={{ color: p.textMuted }}>{t('product.noIngredients')}</Text>}
        <View style={s.flow}>
          {visible.map(({ part, i, level }) => {
            const special = additive(part) || !!labelCodes(part).length;
            const fg = level === 'UYGUN_DEGIL' ? p.danger : level ? p.warning : special ? violet : teal;
            const bg = level === 'UYGUN_DEGIL' ? rose : level ? amber : special ? lilac : mint;
            const at = part.search(/\s*[(\[]/);
            const split = at > 0 && part.length > 32;
            return (
              <View key={i} style={[s.pill, { backgroundColor: bg }]}>
                {level ? <CircleAlert color={fg} size={16} /> : special ? <FlaskConical color={fg} size={15} /> :
                  <View style={[s.dot, { backgroundColor: dark ? teal : '#399287' }]} />}
                <View style={{ flexShrink: 1 }}>
                  <Text style={{ color: fg, fontSize: 14, fontWeight: level ? '700' : '600', lineHeight: 21 }}>
                    {split ? part.slice(0, at) : part}
                  </Text>
                  {split && <Text style={{ color: fg, fontSize: 13, lineHeight: 19 }}>{part.slice(at).trim()}</Text>}
                  {level && <Text style={{ color: fg, fontSize: 12 }}>{t('label.profileSignal')} · {t(`result.${level}`)}</Text>}
                </View>
              </View>
            );
          })}
        </View>
        {hidden > 0 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: all }}
          onPress={() => setAll(!all)} style={s.link}>
          <Text style={{ color: p.accent, fontWeight: '700' }}>{all ? t('label.fewerParts') : t('label.moreParts', { count: hidden })}</Text>
        </Pressable>}
        <View style={[s.section, { borderColor: p.border }]}>
          <Text style={s.subtitle}>{t('product.allergens')}</Text>
          {!item.allergens.length && <Text style={{ color: p.textMuted }}>{t(item.allergens_confirmed ? 'product.none' : 'product.unknownLabel')}</Text>}
          {item.allergens.map(a => {
            const Icon = allergenIcons[a.key] ?? Info;
            return <View key={a.key} style={s.row}>
              <View style={[s.tile, { backgroundColor: p.peach }]}><Icon size={18} color={p.accent} /></View>
              <Text style={s.body}>{a.name}</Text>
            </View>;
          })}
          {!!item.traces.length && <View style={[s.banner, { backgroundColor: amber }]}>
            <AlertTriangle size={18} color={p.warning} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text style={[s.subtitle, { color: p.warning }]}>{t('product.traces')}</Text>
              {item.traces.map(a => <Text key={a.key} style={{ color: p.warning, lineHeight: 20, fontSize: 14 }}>{a.name}</Text>)}
            </View>
          </View>}
        </View>
        {!!raw && <View style={[s.section, { borderColor: p.border }]}>
          <View style={s.row}>
            <FlaskConical size={18} color={violet} />
            <Text style={s.subtitle}>{t('product.labelNotes')}</Text>
          </View>
          {additives.length ? <View style={s.flow}>{additives.map(v =>
            <Text key={v} style={[s.code, { color: violet, backgroundColor: lilac }]}>{v}</Text>)}</View>
            : <Text style={[s.caption, { color: p.textMuted }]}>{t('product.noCodes')}</Text>}
        </View>}
        {!!raw && <Pressable accessibilityRole="button" accessibilityState={{ expanded: original }}
          style={[s.link, { backgroundColor: p.background }]} onPress={() => setOriginal(!original)}>
          <Text style={{ fontSize: 14, color: p.accent, fontWeight: '700', flexShrink: 1 }}>{t(original ? 'label.hide' : 'label.details')}</Text>
          <Caret color={p.accent} size={18} />
        </Pressable>}
        {original && <Text selectable style={{ lineHeight: 23 }}>{raw}</Text>}
        <Text style={[s.caption, { color: p.textMuted }]}>{item.source_note ?? t(`product.source.${item.source}`)}</Text>
      </Kart>

      <Kart style={s.card}>
        <Text accessibilityRole="header" style={s.title}>{t('label.facts')}</Text>
        {!!grade && grades['ABCDE'.indexOf(grade)] && <>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: info }}
            accessibilityLabel={t('label.gradeHint')} onPress={() => setInfo(!info)}
            style={[s.row, { minHeight: 48, flexWrap: 'wrap' }]}>
            <Text style={s.subtitle}>{t('label.grade')}</Text>
            <Info size={16} color={p.textMuted} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: 'auto' }}>
              {Array.from('ABCDE').map((g, i) => {
                const active = grade === g;
                return <View key={g} accessible accessibilityState={{ selected: active }}
                  style={{ backgroundColor: grades[i], width: active ? 36 : 26, height: active ? 44 : 29,
                    alignItems: 'center', justifyContent: 'center', borderRadius: active ? 9 : 5 }}>
                  <Text style={{ color: i === 2 || i === 3 ? '#142239' : '#FFFFFF',
                    fontSize: active ? 21 : 13, fontWeight: '700' }}>{g}</Text>
                </View>;
              })}
            </View>
          </Pressable>
          {info && <Text style={[s.caption, { color: p.textMuted }]}>{t('label.explain')}</Text>}
        </>}
        {!entries.length && <Text style={[s.caption, { color: p.textMuted }]}>{t('label.emptyFacts')}</Text>}
        {!!entries.length && <>
          {facts?.unit && options.length > 1 && <View style={[s.flow, { backgroundColor: p.background, padding: 4, borderRadius: 14, gap: 3 }]}>
            {options.map(o => <Pressable accessibilityRole="button" key={o.key} accessibilityState={{ selected: basis === o.key }}
              onPress={() => choose(o.key)} style={[s.tab, { backgroundColor: basis === o.key ? teal : 'transparent' }]}>
              <Text style={{ textAlign: 'center', fontWeight: '700', fontSize: 13,
                color: basis === o.key ? mint : p.textMuted }}>{t(`label.${o.key}`, { amount: number(o.size), unit: facts.unit })
                  .replace(/ (g|ml)$/, '\u00a0$1')}</Text>
            </Pressable>)}
          </View>}
          {options.length === 1 && <Text style={{ color: p.textMuted }}>{facts?.unit ? t('label.base', { unit: facts.unit }) : t('label.unknown')}</Text>}
          {energy !== undefined && <View style={[s.banner, { backgroundColor: p.peach, alignItems: 'center', flexWrap: 'wrap' }]}>
            <Flame size={23} color={p.accent} />
            <Text style={{ fontWeight: '700', color: p.accent, flexGrow: 1 }}>{t('label.energy-kcal')}</Text>
            <Text accessibilityLiveRegion="polite" style={{ fontWeight: '700', color: p.accent, fontSize: 21 }}>
              {t('product.labelEnergy', { value: quantity(energy) })}
            </Text>
          </View>}
          {['fat', 'saturated-fat', 'carbohydrates', 'sugars', 'fiber', 'proteins', 'salt'].map(key => {
            const value = entries.find(([name]) => name === key)?.[1];
            if (value === undefined) return null;
            const sub = key === 'sugars' || key === 'saturated-fat';
            return <View key={key} style={[s.row, { paddingLeft: sub ? 19 : 0 }]}>
              {!sub && <View style={[s.dot, { backgroundColor: key === 'fat' ? '#D79030' : key === 'proteins' ? violet :
                key === 'carbohydrates' ? '#4189C4' : teal }]} />}
              <Text style={[s.body, { color: sub ? p.textMuted : p.text }]}>{t(`label.${key}`)}</Text>
              <Text style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>{t('product.grams', { value: quantity(value) })}</Text>
            </View>;
          })}
        </>}
      </Kart>
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, gap: 14 },
  title: { flexGrow: 1, flexShrink: 1, fontWeight: '700', fontSize: 19 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  caption: { fontSize: 13, lineHeight: 19, flexShrink: 1 },
  subtitle: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  body: { fontSize: 15, lineHeight: 21, flex: 1 },
  flow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  section: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14, gap: 10 },
  link: { flexDirection: 'row', minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 8 },
  pill: { maxWidth: '100%', flexDirection: 'row', paddingVertical: 7, paddingHorizontal: 11, gap: 7, alignItems: 'center', borderRadius: 14 },
  dot: { height: 7, width: 7, borderRadius: 4 },
  tile: { alignItems: 'center', justifyContent: 'center', width: 34, height: 34, borderRadius: 11 },
  banner: { flexDirection: 'row', padding: 13, borderRadius: 13, gap: 10 },
  code: { paddingVertical: 7, paddingHorizontal: 11, fontWeight: '600', fontSize: 14, borderRadius: 11, overflow: 'hidden' },
  tab: { flexGrow: 1, flexBasis: 80, padding: 4, minHeight: 48, borderRadius: 11, justifyContent: 'center' },
});
