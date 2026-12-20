// mobile/src/__tests__/planFlow.test.tsx — FR-4.8.1, FR-4.8.6, FR-4.8.9
import '../i18n';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { plansApi } from '../api/endpoints';
import { PlanScreen } from '../screens/PlanScreen';
import type { Plan } from '../api/types';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (fn: () => void) => require('react').useEffect(fn, [fn]),
}));
jest.mock('../api/endpoints', () => ({ plansApi: { latest: jest.fn(), create: jest.fn() } }));
jest.mock('../auth/ProfilesContext', () => ({
  useProfiles: () => ({ profiles: [{ id: 31, is_owner: true }], selectedIds: [31] }),
}));

const data: Plan = {
  id: 1,
  created_at: '2026-12-19',
  profile_ids: [31],
  no_receipt_data: false,
  draft_note: '',
  medical_disclaimer: '',
  days: [
    {
      day_index: 0,
      date: '2026-12-19',
      meals: [
        {
          id: 1,
          slot: 'OGLE',
          recipe_name: 'Sebze çorbası',
          ingredients: [],
          steps: [],
          profiles: [],
          result: 'UYGUN',
          not_found: false,
        },
      ],
    },
  ],
};
const navigate = jest.fn();
async function show(plan: Plan | null) {
  jest.mocked(plansApi.latest).mockResolvedValueOnce(plan);
  const props = { navigation: { navigate } } as unknown as React.ComponentProps<typeof PlanScreen>;
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { width: 390, height: 844, x: 0, y: 0 },
        insets: { left: 0, right: 0, top: 0, bottom: 0 },
      }}
    >
      <PlanScreen {...props} />
    </SafeAreaProvider>,
  );
}
it('farklı profillerle hazırlanan planın tariflerini göstermez', async () => {
  await show({ ...data, profile_ids: [31, 32] });
  expect(await screen.findByText(/Son plan farklı/)).toBeTruthy();
  expect(screen.queryByText('Sebze çorbası')).toBeNull();
});
it('kişisel planı oluşturur ve tarife geçer', async () => {
  jest.mocked(plansApi.create).mockResolvedValueOnce(data);
  await show(null);
  await screen.findByText('Bu hafta ne pişirsem?');
  await fireEvent.press(screen.getByText('Plan oluştur'));
  await fireEvent.press(await screen.findByText('Sebze çorbası'));
  expect(plansApi.create).toHaveBeenCalledWith([31], false);
  expect(screen.getByText('Bu plan bir taslaktır.')).toBeTruthy();
  expect(navigate).toHaveBeenCalledWith('RecipeDetail', { meal: data.days[0].meals[0] });
});
