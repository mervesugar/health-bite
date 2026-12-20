// mobile/src/auth/ProfilesContext.tsx — FR-4.1.7, FR-4.1.12, FR-4.5.1
/** Hesaptaki profiller ve değerlendirmeye katılacak seçili üyeler (seçim yoksa tüm profiller). */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { profilesApi } from '../api/endpoints';
import type { Profile } from '../api/types';

interface ProfilesValue {
  profiles: Profile[];
  loaded: boolean;
  error: unknown;
  selectedIds: number[];
  setSelectedIds: (ids: number[]) => void;
  refresh: () => Promise<void>;
}

const ProfilesContext = createContext<ProfilesValue | null>(null);

export function ProfilesProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [selection, setSelectedIds] = useState<number[]>([]);
  const selectedIds = useMemo(
    () => (selection.length ? selection : profiles.map((p) => p.id)),
    [selection, profiles],
  );

  const refresh = useCallback(async () => {
    try {
      const page = await profilesApi.list();
      setProfiles(page.items);
      setSelectedIds((ids) => ids.filter((id) => page.items.some((p) => p.id === id)));
      setError(null);
    } catch (e) {
      setError(e);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo(
    () => ({ profiles, loaded, error, selectedIds, setSelectedIds, refresh }),
    [profiles, loaded, error, selectedIds, refresh],
  );
  return <ProfilesContext.Provider value={value}>{children}</ProfilesContext.Provider>;
}

export function useProfiles(): ProfilesValue {
  const value = useContext(ProfilesContext);
  if (!value) {
    throw new Error('useProfiles ProfilesProvider içinde kullanılmalı');
  }
  return value;
}

/** Profil görünen adı: "Fatma (Annem)" / "Zeynep (Ben)". */
export function profileLabel(profile: Profile, selfLabel: string): string {
  const relation = profile.is_owner ? selfLabel : profile.relation;
  return relation ? `${profile.name} (${relation})` : profile.name;
}
