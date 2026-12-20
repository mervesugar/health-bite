// mobile/src/components/LocalLibrary.tsx — FR-4.4.9, UI-3.1.15
import React from 'react';
import { Image, Pressable, View } from 'react-native';
import { Camera, Package, Trash2, UserRound } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useProfiles } from '../auth/ProfilesContext';
import { Text, useTheme } from '../theme/Theme';
import { discardTemp } from '../utils/image';
import { HataBandi } from './HataBandi';

type Entry = { favorites: number[]; photos: Record<string, string> };
type Shelf = Entry & {
  ready: boolean;
  save: (key: string, value: string | null) => Promise<void>;
  favorite: (id: number) => Promise<void>;
};
const empty: Entry = { favorites: [], photos: {} };
const Library = React.createContext<Shelf>({
  ...empty,
  ready: false,
  save: async () => {},
  favorite: async () => {},
});
export const useLibrary = () => React.useContext(Library);
function storage(): typeof import('@react-native-async-storage/async-storage').default {
  const module = require('@react-native-async-storage/async-storage');
  return module.default ?? module;
}
const prefix = (id: number) => 'hb.local.v1.' + id + '.';
export async function purgeLibrary(owner?: number, profile?: number) {
  if (!owner) return;
  const start = prefix(owner);
  const keys = profile
    ? [start + 'profile.' + profile]
    : (await storage().getAllKeys()).filter((k) => k.startsWith(start));
  if (keys.length) await storage().multiRemove(keys);
}

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const { profiles } = useProfiles();
  const owner = profiles.find((p) => p.is_owner)?.id;
  const [data, setData] = React.useState<Entry>(empty);
  const [ready, setReady] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [attempt, retry] = React.useReducer((x) => x + 1, 0);
  const { t } = useTranslation();
  const queue = React.useRef(Promise.resolve());
  const current = React.useRef(empty);
  React.useEffect(() => {
    let active = true;
    setReady(false);
    setData(empty);
    current.current = empty;
    if (!owner) return;
    const start = prefix(owner);
    async function load() {
      const keys = (await storage().getAllKeys()).filter((k) => k.startsWith(start));
      const rows = keys.length ? await storage().multiGet(keys) : [];
      if (!active) return;
      const next: Entry = { favorites: [], photos: {} };
      for (const [key, value] of rows) {
        if (!value) continue;
        const name = key.slice(start.length);
        if (name === 'favorites') next.favorites = JSON.parse(value);
        else next.photos[name] = value;
      }
      current.current = next;
      setData(next);
      setReady(true);
    }
    void load().catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [owner, attempt]);
  function update(key: string, change: (state: Entry) => Entry) {
    if (!ready || !owner) return Promise.resolve();
    const task = queue.current.then(async () => {
      const next = change(current.current);
      const value = key === 'favorites' ? JSON.stringify(next.favorites) : next.photos[key];
      if (value) await storage().setItem(prefix(owner) + key, value);
      else await storage().removeItem(prefix(owner) + key);
      current.current = next;
      setData(next);
    });
    queue.current = task.catch(() => {
      setFailed(true);
    });
    return queue.current;
  }
  return (
    <Library.Provider
      value={{
        ...data,
        ready,
        favorite: (id) =>
          update('favorites', (state) => ({
            ...state,
            favorites: state.favorites.includes(id)
              ? state.favorites.filter((n) => n !== id)
              : [id, ...state.favorites],
          })),
        save: (key, value) =>
          update(key, (state) => {
            const photos = { ...state.photos };
            if (value) photos[key] = value;
            else delete photos[key];
            return { ...state, photos };
          }),
      }}
    >
      {failed && (
        <HataBandi
          message={t('library.storage')}
          onRetry={() => {
            setFailed(false);
            retry();
          }}
        />
      )}
      {children}
    </Library.Provider>
  );
}

export function PhotoEditor({
  photoKey,
  name,
  size = 56,
  profileIcon = false,
}: {
  photoKey: string;
  name: string;
  size?: number;
  profileIcon?: boolean;
}) {
  const { photos, save, ready } = useLibrary();
  const { palette: p } = useTheme();
  const { t } = useTranslation();
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const uri = photos[photoKey];
  const person = photoKey.startsWith('profile.');
  const radius = person ? size / 2 : 14;
  async function choose() {
    setBusy(true);
    setFailed(false);
    try {
      const picker = await import('expo-image-picker');
      const result = await picker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.95,
      });
      if (result.canceled) return;
      const { uri, width, height } = result.assets[0];
      const edge = Math.min(width, height);
      const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
      const source = ImageManipulator.manipulate(uri);
      source.crop({
        originX: Math.floor((width - edge) / 2),
        originY: Math.floor((height - edge) / 2),
        width: edge,
        height: edge,
      });
      source.resize({ width: 240 });
      const image = await source.renderAsync();
      const output = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.82, base64: true });
      if (output.uri !== uri) await discardTemp(output.uri);
      if (!output.base64) throw Error();
      await save(photoKey, 'data:image/jpeg;base64,' + output.base64);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ alignItems: 'center' }}>
      <Pressable
        disabled={!ready || busy}
        onPress={() => void choose()}
        accessibilityRole="button"
        accessibilityLabel={t('library.photo', { name })}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: profileIcon ? p.surface : p.iconTile,
        }}
      >
        {uri ? (
          <Image source={{ uri }} style={{ width: size, height: size, borderRadius: radius }} />
        ) : profileIcon ? (
          <UserRound testID="profile-avatar" size={size * 0.55} strokeWidth={1.65} color={p.primary} />
        ) : person ? (
          <Text style={{ fontWeight: '700', fontSize: 21 }}>
            {name.slice(0, 1).toLocaleUpperCase('tr-TR')}
          </Text>
        ) : (
          <Package color={p.textMuted} size={30} />
        )}
        <View
          style={{
            position: 'absolute',
            bottom: -2,
            right: -2,
            backgroundColor: p.primary,
            borderRadius: 14,
            padding: 5,
          }}
        >
          <Camera size={14} color={p.onPrimary} />
        </View>
      </Pressable>
      {uri && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('library.remove', { name })}
          onPress={() => void save(photoKey, null)}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
        >
          <Trash2 size={17} color={p.danger} />
        </Pressable>
      )}
      {failed && <Text style={{ maxWidth: 92, color: p.danger }}>{t('library.photoError')}</Text>}
    </View>
  );
}
