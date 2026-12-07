// admin/src/__tests__/panel.test.tsx — UI-3.1.4, FR-4.11.9, FR-4.13.1, FR-4.13.4, NFR-5.3.5
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import App from '../App';
import { t } from '../i18n';
import { ADMIN_LOGIN, createFakeFetch, EMPTY_PAGE, withDefaults } from './fakeApi';

async function submitLogin(fetcher: typeof fetch) {
  const user = userEvent.setup();
  render(<App fetcher={fetcher} />);
  await user.type(screen.getByLabelText(t('login.email')), 'yonetici@example.com');
  await user.type(screen.getByLabelText(t('login.password')), 'Parola123!');
  await user.click(screen.getByRole('button', { name: t('login.submit') }));
  return user;
}

async function signIn(fetcher: typeof fetch) {
  const user = await submitLogin(fetcher);
  await screen.findByRole('navigation', { name: t('menu.label') });
  return user;
}

const RULE = {
  id: 7,
  rule_key: 'alerji-susam',
  kind: 'ALERJI',
  condition: 'Susam alerjisi',
  matched_ingredient: 'susam, tahin',
  result_level: 'UYGUN_DEGIL',
  description: 'Susam içerir.',
  source: 'Türk Gıda Kodeksi Etiketleme Yönetmeliği',
  version: 1,
  status: 'ONAY_BEKLIYOR',
  active: false,
  created_by: 1,
  approved_by: null,
  approved_at: null,
  created_at: '2026-12-01T09:00:00Z',
  created_by_me: true,
};

describe('giriş ve menü', () => {
  it('sol menüde beş bölüm sabit durur ve sayfa değiştirir (UI-3.1.4)', async () => {
    const fake = withDefaults(createFakeFetch());
    const user = await signIn(fake.fetcher);
    const nav = screen.getByRole('navigation', { name: t('menu.label') });
    const items = within(nav).getAllByRole('button').map((b) => b.textContent);
    expect(items).toEqual([
      t('menu.approval'), t('menu.products'), t('menu.rules'), t('menu.announcements'), t('menu.audit'),
    ]);
    expect(within(nav).getByRole('button', { name: t('menu.approval') }))
      .toHaveAttribute('aria-current', 'page');
    await user.click(within(nav).getByRole('button', { name: t('menu.rules') }));
    expect(await screen.findByRole('heading', { name: t('menu.rules') })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: t('menu.rules') }))
      .toHaveAttribute('aria-current', 'page');
  });

  it('kullanıcı rolüyle panele girilemez (NFR-5.3.5)', async () => {
    const fake = createFakeFetch();
    fake.on('POST', '/auth/login', {
      status: 200,
      body: { ...ADMIN_LOGIN, user: { id: 2, email: 'k@example.com', role: 'KULLANICI' } },
    });
    const user = userEvent.setup();
    render(<App fetcher={fake.fetcher} />);
    await user.type(screen.getByLabelText(t('login.email')), 'k@example.com');
    await user.type(screen.getByLabelText(t('login.password')), 'Parola123!');
    await user.click(screen.getByRole('button', { name: t('login.submit') }));
    expect(await screen.findByText(t('login.admin_only'))).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: t('menu.label') })).toBeNull();
  });

  it('boş alanlar alan altında hata gösterir (FR-4.13.1)', async () => {
    const user = userEvent.setup();
    render(<App fetcher={createFakeFetch().fetcher} />);
    await user.click(screen.getByRole('button', { name: t('login.submit') }));
    expect(screen.getAllByText(t('errors.required'))).toHaveLength(2);
    expect(screen.getByLabelText(t('login.email'))).toHaveAttribute('aria-invalid', 'true');
  });

  it('401 sonrası yenileme jetonu denenir, başarısızsa giriş ekranına döner (FR-4.13.4)', async () => {
    const fake = withDefaults(createFakeFetch());
    let calls = 0;
    fake.on('GET', '/admin/approval-queue', (init) => {
      calls += 1;
      const auth = (init.headers as Record<string, string>).Authorization;
      return auth === 'Bearer access-2'
        ? { status: 200, body: EMPTY_PAGE }
        : { status: 401, body: { code: 'UNAUTHORIZED', message: 'x', field: null } };
    });
    fake.on('POST', '/auth/refresh', {
      status: 200,
      body: { ...ADMIN_LOGIN, access_token: 'access-2', refresh_token: 'refresh-2' },
    });
    await signIn(fake.fetcher);
    expect(await screen.findByText(t('approval.empty'))).toBeInTheDocument();
    expect(calls).toBe(2);
    expect(fake.calls.find((c) => c.path === '/auth/refresh')?.body)
      .toEqual({ refresh_token: 'refresh-1' });

    const expired = withDefaults(createFakeFetch());
    expired.on('GET', '/admin/approval-queue', { status: 401, body: { code: 'UNAUTHORIZED', message: 'x', field: null } });
    expired.on('GET', '/admin/system/status', { status: 401, body: { code: 'UNAUTHORIZED', message: 'x', field: null } });
    expired.on('POST', '/auth/refresh', { status: 401, body: { code: 'UNAUTHORIZED', message: 'x', field: null } });
    cleanup();
    await submitLogin(expired.fetcher);
    expect(await screen.findByText(t('errors.session_expired'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t('login.submit') })).toBeInTheDocument();
  });

  it('jetonlar tarayıcı depolamasına yazılmaz', async () => {
    const fake = withDefaults(createFakeFetch());
    await signIn(fake.fetcher);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(fake.calls.filter((c) => c.path.startsWith('/admin')).every((c) => c.auth === 'Bearer access-1'))
      .toBe(true);
  });
});

describe('kurallar', () => {
  it('kendi eklediği kuralın Onayla düğmesi devre dışıdır (FR-4.11.9)', async () => {
    const fake = withDefaults(createFakeFetch());
    fake.on('GET', '/admin/rules', {
      status: 200,
      body: { ...EMPTY_PAGE, total: 2, total_pages: 1,
        items: [RULE, { ...RULE, id: 8, rule_key: 'alerji-sut', created_by: 3, created_by_me: false }] },
    });
    fake.on('POST', '/admin/rules/8/approve', { status: 200, body: { ...RULE, id: 8, status: 'AKTIF' } });
    const user = await signIn(fake.fetcher);
    await user.click(screen.getByRole('button', { name: t('menu.rules') }));
    const own = (await screen.findByText('alerji-susam')).closest('tr') as HTMLElement;
    const ownButton = within(own).getByRole('button', { name: t('rules.approve') });
    expect(ownButton).toBeDisabled();
    expect(within(own).getByText(t('rules.self_approval'))).toBeInTheDocument();
    await user.click(ownButton);
    expect(fake.calls.some((c) => c.path === '/admin/rules/7/approve')).toBe(false);

    const other = screen.getByText('alerji-sut').closest('tr') as HTMLElement;
    await user.click(within(other).getByRole('button', { name: t('rules.approve') }));
    await waitFor(() => expect(fake.calls.some((c) => c.path === '/admin/rules/8/approve')).toBe(true));
  });

  it('sunucu 403 SELF_APPROVAL_FORBIDDEN dönerse mesaj gösterilir', async () => {
    const fake = withDefaults(createFakeFetch());
    fake.on('GET', '/admin/rules', {
      status: 200,
      body: { ...EMPTY_PAGE, total: 1, total_pages: 1, items: [{ ...RULE, created_by_me: false }] },
    });
    fake.on('POST', '/admin/rules/7/approve', {
      status: 403,
      body: { code: 'SELF_APPROVAL_FORBIDDEN', message: 'Kendi kuralınızı onaylayamazsınız.', field: null },
    });
    const user = await signIn(fake.fetcher);
    await user.click(screen.getByRole('button', { name: t('menu.rules') }));
    await user.click(await screen.findByRole('button', { name: t('rules.approve') }));
    expect(await screen.findByText('Kendi kuralınızı onaylayamazsınız.')).toBeInTheDocument();
  });

  it('ilaç kuralında Dikkat dışı düzey ve TİTCK dışı kaynak alan altında reddedilir', async () => {
    const fake = withDefaults(createFakeFetch());
    const user = await signIn(fake.fetcher);
    await user.click(screen.getByRole('button', { name: t('menu.rules') }));
    await user.click(await screen.findByRole('button', { name: t('rules.new') }));
    await user.click(screen.getByRole('button', { name: t('common.save') }));
    expect(screen.getByText(t('errors.rule_source_required'))).toBeInTheDocument();
    expect(screen.getAllByText(t('errors.required'))).toHaveLength(3);

    await user.selectOptions(screen.getByLabelText(t('rules.kind')), 'ILAC');
    await user.type(screen.getByLabelText(t('rules.condition')), 'Varfarin');
    await user.type(screen.getByLabelText(t('rules.matched_ingredient')), 'ıspanak');
    await user.type(screen.getByLabelText(t('rules.description')), 'K vitamini');
    await user.type(screen.getByLabelText(t('rules.source')), 'Bir blog');
    await user.click(screen.getByRole('button', { name: t('common.save') }));
    expect(screen.getByText(t('errors.rule_drug_level'))).toBeInTheDocument();
    expect(screen.getByText(t('errors.rule_drug_source'))).toBeInTheDocument();
    expect(fake.calls.some((c) => c.method === 'POST' && c.path === '/admin/rules')).toBe(false);
  });

  it('sunucunun alan hatası ilgili alanın altında gösterilir', async () => {
    const fake = withDefaults(createFakeFetch());
    fake.on('POST', '/admin/rules', {
      status: 422,
      body: { code: 'VALIDATION_ERROR', message: 'Koşul çok uzun.', field: 'condition' },
    });
    const user = await signIn(fake.fetcher);
    await user.click(screen.getByRole('button', { name: t('menu.rules') }));
    await user.click(await screen.findByRole('button', { name: t('rules.new') }));
    await user.type(screen.getByLabelText(t('rules.condition')), 'Susam alerjisi');
    await user.type(screen.getByLabelText(t('rules.matched_ingredient')), 'susam');
    await user.type(screen.getByLabelText(t('rules.description')), 'Susam içerir');
    await user.type(screen.getByLabelText(t('rules.source')), 'Türk Gıda Kodeksi');
    await user.click(screen.getByRole('button', { name: t('common.save') }));
    const error = await screen.findByText('Koşul çok uzun.');
    expect(error).toHaveAttribute('id', 'condition-error');
  });
});

describe('ürünler ve onay kuyruğu', () => {
  it('barkod çakışmasında alan altı hata ve mevcut ürün bağlantısı (FR-4.11.3)', async () => {
    const fake = withDefaults(createFakeFetch());
    const existing = {
      id: 3, barcode: '8690000000001', name: 'Tam Buğday Unu', brand: 'Örnek', ingredients_text: 'buğday',
      allergens: [], traces: [], category: null, nutri_score: null, source: 'YONETICI', source_note: null,
      verification_status: 'DOGRULANMIS', unverified_label: null, rejection_reason: null,
      created_at: '2026-12-01T09:00:00Z', updated_at: '2026-12-01T09:00:00Z',
    };
    fake.on('POST', '/admin/products', {
      status: 409,
      body: { code: 'BARCODE_EXISTS', message: 'Bu barkod zaten kayıtlı.', field: 'barcode',
        existing_product: existing },
    });
    const user = await signIn(fake.fetcher);
    await user.click(screen.getByRole('button', { name: t('menu.products') }));
    await user.click(await screen.findByRole('button', { name: t('products.new') }));
    await user.type(screen.getByLabelText(t('products.barcode')), '8690000000001');
    await user.type(screen.getByLabelText(t('products.name')), 'Un');
    await user.click(screen.getByRole('button', { name: t('common.save') }));
    expect(await screen.findByText('Bu barkod zaten kayıtlı.')).toHaveAttribute('id', 'barcode-error');
    await user.click(screen.getByRole('button', { name: t('products.open_existing') }));
    expect(screen.getByLabelText(t('products.name'))).toHaveValue('Tam Buğday Unu');
  });

  it('ret gerekçesi boşsa istek gönderilmez (FR-4.11.6)', async () => {
    const fake = withDefaults(createFakeFetch());
    fake.on('GET', '/admin/approval-queue', {
      status: 200,
      body: { ...EMPTY_PAGE, total: 1, total_pages: 1, items: [{
        id: 9, barcode: null, name: 'Ev Yapımı Reçel', brand: null, ingredients_text: 'çilek, şeker',
        allergens: [], traces: [], category: null, nutri_score: null, source: 'KULLANICI', source_note: null,
        verification_status: 'DOGRULANMAMIS', unverified_label: 'Doğrulanmamış', rejection_reason: null,
        created_at: '2026-12-02T08:30:00Z', updated_at: '2026-12-02T08:30:00Z',
      }] },
    });
    fake.on('POST', '/admin/products/9/reject', { status: 200, body: {} });
    const user = await signIn(fake.fetcher);
    await user.click(await screen.findByRole('button', { name: t('approval.reject') }));
    const form = screen.getByRole('heading', { name: t('approval.reject_title', { name: 'Ev Yapımı Reçel' }) })
      .closest('form') as HTMLElement;
    await user.click(within(form).getByRole('button', { name: t('approval.reject') }));
    expect(screen.getByText(t('approval.reason_required'))).toBeInTheDocument();
    expect(fake.calls.some((c) => c.path === '/admin/products/9/reject')).toBe(false);
    await user.type(screen.getByLabelText(t('approval.reason')), 'İçerik bilgisi eksik');
    await user.click(within(form).getByRole('button', { name: t('approval.reject') }));
    await waitFor(() => expect(fake.calls.find((c) => c.path === '/admin/products/9/reject')?.body)
      .toEqual({ reason: 'İçerik bilgisi eksik' }));
    expect(screen.getByText('02.12.2026 11:30')).toBeInTheDocument();
  });
});
