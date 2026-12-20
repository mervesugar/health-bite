// mobile/src/__tests__/passwordReset.test.tsx — FR-4.1.6, NFR-5.3.1, NFR-5.3.2
import '../i18n';

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ApiError } from '../api/client';
import { authApi } from '../api/endpoints';
import { readNativePasswordResetLink, readPasswordResetToken } from '../navigation/passwordResetLink';
import { ResetPasswordScreen } from '../screens/ResetPasswordScreen';

const token = 'A'.repeat(43);
const password = 'Sentetik123';
const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

function makeScreen(input: string | null) {
  const onClose = jest.fn();
  const onRequestReset = jest.fn();
  const onPasswordChanged = jest.fn().mockResolvedValue(undefined);
  return {
    view: <SafeAreaProvider initialMetrics={metrics}>
      <ResetPasswordScreen token={input} onClose={onClose} onRequestReset={onRequestReset} onPasswordChanged={onPasswordChanged} />
    </SafeAreaProvider>,
    onClose, onRequestReset, onPasswordChanged,
  };
}

async function fillMatchingPassword(): Promise<void> {
  await fireEvent.changeText(screen.getByLabelText('Yeni şifre'), password);
  await fireEvent.changeText(screen.getByLabelText('Yeni şifreyi tekrar girin'), password);
}

afterEach(() => jest.restoreAllMocks());

describe('şifre sıfırlama bağlantısı', () => {
  it('resmî web ve yerel uygulama yollarını tanır', () => {
    expect(readPasswordResetToken('/parola-sifirla', '?token=' + token)).toEqual({ token });
    expect(readNativePasswordResetLink('healthbite:///parola-sifirla?token=' + token)).toEqual({ token });
    expect(readNativePasswordResetLink('healthbite://parola-sifirla?token=' + token)).toEqual({ token });
  });

  it('bağlantının yalnızca doğru yolunu, tek düzgün token ile kabul eder', () => {
    expect(readPasswordResetToken('/', '?token=' + token)).toBeNull();
    expect(readNativePasswordResetLink('https://other.invalid/parola-sifirla?token=' + token)).toBeNull();
    expect(readPasswordResetToken('/parola-sifirla', '?token=%')).toEqual({ token: null });
    expect(readPasswordResetToken('/parola-sifirla', '?token=' + token + '&token=' + token)).toEqual({ token: null });
    expect(readPasswordResetToken('/parola-sifirla', '')).toEqual({ token: null });
  });
});

describe('Yeni şifre ekranı', () => {
  it('eşleşmeyen şifreyi göndermez, başarıdan sonra yerel oturumu kapatıp girişe yöneltir', async () => {
    const confirm = jest.spyOn(authApi, 'confirmReset').mockResolvedValue({ message: 'Şifreniz güncellendi.' });
    const { view, onClose, onPasswordChanged } = makeScreen(token);
    await render(view);
    await fireEvent.changeText(screen.getByLabelText('Yeni şifre'), password);
    await fireEvent.changeText(screen.getByLabelText('Yeni şifreyi tekrar girin'), 'Farkli123');
    expect(screen.getByText('Şifreler eşleşmiyor.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Yeni şifreyi kaydet' }));
    expect(confirm).not.toHaveBeenCalled();
    await fillMatchingPassword();
    await fireEvent.press(screen.getByRole('button', { name: 'Yeni şifreyi kaydet' }));
    await waitFor(() => expect(screen.getByText('Şifreniz güncellendi.')).toBeTruthy());
    expect(confirm).toHaveBeenCalledWith(token, password);
    expect(onPasswordChanged).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Giriş yap' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('süresi dolmuş bağlantı için yeni bağlantı istemeyi gösterir', async () => {
    jest.spyOn(authApi, 'confirmReset').mockRejectedValue(new ApiError(400, {
      code: 'INVALID_RESET_TOKEN', message: 'Geçersiz bağlantı', field: null,
    }));
    const { view, onRequestReset, onPasswordChanged } = makeScreen(token);
    await render(view);
    await fillMatchingPassword();
    await fireEvent.press(screen.getByRole('button', { name: 'Yeni şifreyi kaydet' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Yeni bağlantı iste' })).toBeTruthy());
    await fireEvent.press(screen.getByRole('button', { name: 'Yeni bağlantı iste' }));
    expect(onRequestReset).toHaveBeenCalledTimes(1);
    expect(onPasswordChanged).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Yeni şifre')).toBeNull();
  });
});
