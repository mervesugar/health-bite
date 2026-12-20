// mobile/src/components/ProfilePicker.tsx — FR-4.3.6, FR-4.8.1
import { Text } from '../theme/Theme';
import React from 'react';
import { View, Pressable } from 'react-native';
import { ChevronDown, ChevronUp, Users } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useProfiles } from '../auth/ProfilesContext';
import { useTheme } from '../theme/Theme';
import { ProfilCipi } from './ProfilCipi';

export function ProfilePicker({
  disabled = false,
  selectionLabel,
}: {
  disabled?: boolean;
  selectionLabel?: string;
}) {
  const { profiles, selectedIds, setSelectedIds } = useProfiles();
  const [expanded, setExpanded] = React.useState(false);
  const { palette: p } = useTheme();
  const { t } = useTranslation();
  if (profiles.length < 2) return null;
  const selected = profiles.filter((x) => selectedIds.includes(x.id));
  const Icon = expanded ? ChevronUp : ChevronDown;
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 }}
      >
        <Users size={19} color={p.textMuted} />
        <Text style={{ fontSize: 14, flex: 1, fontWeight: '600' }}>
          {selectionLabel ??
            (selected.length === 1 && selected[0].is_owner
              ? t('home.allProfiles')
              : selected.map((x) => x.name).join(', '))}
        </Text>
        <Icon color={p.textMuted} size={20} />
      </Pressable>
      {expanded && (
        <View
          pointerEvents={disabled ? 'none' : 'auto'}
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
        >
          {profiles.map((x) => (
            <ProfilCipi
              key={x.id}
              label={x.is_owner ? t('profile.me') : x.name}
              selected={selectedIds.includes(x.id)}
              onPress={() => {
                const ids = selectedIds.includes(x.id)
                  ? selectedIds.filter((id) => id !== x.id)
                  : [...selectedIds, x.id];
                if (ids.length && !disabled) setSelectedIds(ids);
              }}
            />
          ))}
        </View>
      )}
    </View>
  );
}
