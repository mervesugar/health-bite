// mobile/src/components/DateField.tsx — FR-4.10.4
import React from 'react';
import { View, Pressable } from 'react-native';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Text, useTheme } from '../theme/Theme';
import { formatDate, parseTurkishDate } from '../utils/format';
import { Alan } from './Alan';

export function DateField({
  label,
  value,
  onChangeText,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
}) {
  const { t } = useTranslation();
  const { palette: p } = useTheme();
  const [month, setMonth] = React.useState<Date | null>(null);
  const tap = { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' } as const;
  const year = month?.getUTCFullYear() ?? 0,
    m = month?.getUTCMonth() ?? 0;
  const first = (new Date(Date.UTC(year, m, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
  const weekdays = t('common.daysShort', { returnObjects: true }) as string[];
  const change = (delta: number) => setMonth(new Date(Date.UTC(year, m + delta, 1)));
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Alan
            label={label}
            value={value}
            placeholder={t('profile.birthPlaceholder')}
            onChangeText={onChangeText}
          />
        </View>
        <Pressable
          style={tap}
          accessibilityLabel={label + ' · ' + t('announcements.calendar')}
          accessibilityRole="button"
          accessibilityState={{ expanded: !!month }}
          onPress={() => setMonth(month ? null : new Date(parseTurkishDate(value) ?? Date.now() + 10800000))}
        >
          <CalendarDays size={22} color={p.primary} />
        </Pressable>
      </View>
      {month && (
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable
              style={tap}
              accessibilityRole="button"
              accessibilityLabel={t('common.previous')}
              onPress={() => change(-1)}
            >
              <ChevronLeft color={p.primary} />
            </Pressable>
            <Text>
              {month.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric', timeZone: 'UTC' })}
            </Text>
            <Pressable
              style={tap}
              accessibilityRole="button"
              accessibilityLabel={t('common.next')}
              onPress={() => change(1)}
            >
              <ChevronRight color={p.primary} />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row' }}>
            {weekdays.map((d) => (
              <Text style={{ flex: 1, textAlign: 'center', fontSize: 12 }} key={d}>
                {d}
              </Text>
            ))}
          </View>
          {Array.from({ length: Math.ceil((count + first) / 7) }, (_, week) => (
            <View key={week} style={{ flexDirection: 'row' }}>
              {Array.from({ length: 7 }, (_, col) => {
                const day = week * 7 + col - first + 1;
                if (day < 1 || day > count) return <View key={col} style={{ flex: 1 }} />;
                const date = formatDate(new Date(Date.UTC(year, m, day, 12)));
                return (
                  <Pressable
                    key={col}
                    accessibilityRole="button"
                    accessibilityLabel={date}
                    accessibilityState={{ selected: value === date }}
                    style={{
                      ...tap,
                      minWidth: 0,
                      flex: 1,
                      borderRadius: 10,
                      backgroundColor: value === date ? p.peach : p.surface,
                    }}
                    onPress={() => {
                      onChangeText(date);
                      setMonth(null);
                    }}
                  >
                    <Text>{day}</Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
