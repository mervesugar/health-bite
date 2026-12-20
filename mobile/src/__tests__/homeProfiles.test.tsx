// mobile/src/__tests__/homeProfiles.test.tsx — FR-4.5.1, FR-4.1.13
import '../i18n';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ProfilesProvider } from '../auth/ProfilesContext';
import { HomeProfiles } from '../components/HomeProfiles';
import { profilesApi } from '../api/endpoints';

jest.mock('../api/endpoints', () => ({ profilesApi: { list: jest.fn() } }));
const members = [
  { id: 1, name: 'Merve', is_owner: true },
  { id: 2, name: 'Fatma', relation: 'Annem' },
  { id: 3, name: 'Ece' },
];
async function show(full = false) {
  const manage = jest.fn();
  const items = full ? [...members, ...[4, 5, 6].map((id) => ({ id, name: 'Üye ' + id }))] : members;
  (profilesApi.list as jest.Mock).mockResolvedValueOnce({ items });
  await render(
    <ProfilesProvider>
      <HomeProfiles add={jest.fn()} manage={manage} openOwner={jest.fn()} />
    </ProfilesProvider>,
  );
  await screen.findByText('Annem');
  return manage;
}
it('ilk seçim tüm profillerdir, kişi seçimi ve tümüne dönüş çalışır', async () => {
  await show();
  expect(screen.getByLabelText('Ben · Merve')).toHaveProp('accessibilityState', { selected: true });
  expect(screen.getByLabelText('Annem · Fatma')).toHaveProp('accessibilityState', { selected: true });
  await fireEvent.press(screen.getByText('Ece'));
  expect(screen.getByLabelText('Ben · Merve')).toHaveProp('accessibilityState', { selected: false });
  expect(screen.getByLabelText('Ece')).toHaveProp('accessibilityState', { selected: true });
  await fireEvent.press(screen.getByText('Tümü'));
  expect(screen.getByLabelText('Ben · Merve')).toHaveProp('accessibilityState', { selected: true });
});
it('altı profilde ekleme gizlenir, uzun basma yönetime gider', async () => {
  const manage = await show(true);
  expect(screen.queryByText('Profil ekle')).toBeNull();
  await fireEvent(screen.getByText('Ece'), 'longPress');
  expect(manage).toHaveBeenCalledTimes(1);
});
