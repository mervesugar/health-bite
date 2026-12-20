// admin/src/pages/ProductForm.tsx — FR-4.11.2, FR-4.11.3, FR-4.13.1
/**
 * Ürün ekleme/düzeltme formu. Barkod çakışmasında (409 BARCODE_EXISTS) hata barkod alanının
 * altında gösterilir ve mevcut ürün bağlantısı sunulur (FR-4.11.3).
 */
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiError } from '../api/client';
import type { AdminProduct, ProductInput } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { ErrorBanner } from '../components/ErrorBanner';
import { Field } from '../components/Field';
import { ALLERGEN_KEYS } from '../utils/allergens';
import { NO_ERRORS, toFormErrors } from '../utils/fieldErrors';
import type { FormErrors } from '../utils/fieldErrors';

interface Props {
  product: AdminProduct | null;
  onSaved(product: AdminProduct): void;
  onCancel(): void;
  onOpenExisting(product: AdminProduct): void;
}

const NUTRI = ['', 'A', 'B', 'C', 'D', 'E'];

function initial(product: AdminProduct | null): ProductInput {
  return {
    barcode: product?.barcode ?? '',
    name: product?.name ?? '',
    brand: product?.brand ?? '',
    ingredients_text: product?.ingredients_text ?? '',
    allergens_confirmed: product?.allergens_confirmed ?? false,
    allergens: product?.allergens.map((a) => a.key) ?? [],
    traces: product?.traces.map((a) => a.key) ?? [],
    category: product?.category ?? '',
    nutri_score: product?.nutri_score ?? '',
  };
}

const blankToNull = (value: string | null): string | null => (value && value.trim() ? value.trim() : null);

export function ProductForm({ product, onSaved, onCancel, onOpenExisting }: Props) {
  const { t } = useTranslation();
  const { api } = useAuth();
  const [form, setForm] = useState<ProductInput>(() => initial(product));
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [existing, setExisting] = useState<AdminProduct | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof ProductInput>(key: K, value: ProductInput[K]) =>
    setForm((prev) => ({
      ...prev,
      [key]: value,
      ...(key === 'ingredients_text' || key === 'barcode' ? { allergens_confirmed: false } : {}),
    }));

  const toggle = (key: 'allergens' | 'traces', value: string) =>
    setForm((prev) => ({
      ...prev,
      ...(key === 'allergens' ? { allergens_confirmed: false } : {}),
      [key]: prev[key].includes(value) ? prev[key].filter((v) => v !== value) : [...prev[key], value],
    }));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setExisting(null);
    if (!form.name.trim()) {
      setErrors({ fields: { name: t('errors.required') }, general: null });
      return;
    }
    const payload: ProductInput = {
      barcode: blankToNull(form.barcode),
      name: form.name.trim(),
      brand: blankToNull(form.brand),
      ingredients_text: blankToNull(form.ingredients_text),
      allergens_confirmed: !form.allergens.length && !!form.allergens_confirmed,
      allergens: form.allergens,
      traces: form.traces,
      category: blankToNull(form.category),
      nutri_score: blankToNull(form.nutri_score),
    };
    setBusy(true);
    try {
      const saved = product
        ? await api.patch<AdminProduct>(`/admin/products/${product.id}`, payload)
        : await api.post<AdminProduct>('/admin/products', payload);
      setErrors(NO_ERRORS);
      onSaved(saved);
    } catch (err) {
      setErrors(toFormErrors(err));
      if (err instanceof ApiError && err.code === 'BARCODE_EXISTS') {
        setExisting((err.body.existing_product as AdminProduct | undefined) ?? null);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card form" onSubmit={onSubmit} noValidate>
      <h2>{product ? t('products.edit_title') : t('products.new_title')}</h2>
      <ErrorBanner message={errors.general} />
      <div className="form__grid">
        <Field
          id="barcode"
          label={t('products.barcode')}
          error={errors.fields.barcode}
          hint={t('products.barcode_hint')}
        >
          <input
            id="barcode"
            inputMode="numeric"
            value={form.barcode ?? ''}
            aria-invalid={Boolean(errors.fields.barcode)}
            onChange={(e) => set('barcode', e.target.value)}
          />
        </Field>
        <Field id="name" label={t('products.name')} error={errors.fields.name}>
          <input
            id="name"
            value={form.name}
            aria-invalid={Boolean(errors.fields.name)}
            onChange={(e) => set('name', e.target.value)}
          />
        </Field>
        <Field id="brand" label={t('products.brand')} error={errors.fields.brand}>
          <input id="brand" value={form.brand ?? ''} onChange={(e) => set('brand', e.target.value)} />
        </Field>
        <Field id="category" label={t('products.category')} error={errors.fields.category}>
          <input
            id="category"
            value={form.category ?? ''}
            onChange={(e) => set('category', e.target.value)}
          />
        </Field>
        <Field id="nutri_score" label={t('products.nutri_score')} error={errors.fields.nutri_score}>
          <select
            id="nutri_score"
            value={form.nutri_score ?? ''}
            onChange={(e) => set('nutri_score', e.target.value)}
          >
            {NUTRI.map((n) => (
              <option key={n} value={n}>
                {n || t('common.none')}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {existing ? (
        <p className="field__error">
          {t('products.existing', { name: existing.name })}{' '}
          <button type="button" className="link" onClick={() => onOpenExisting(existing)}>
            {t('products.open_existing')}
          </button>
        </p>
      ) : null}
      <Field id="ingredients_text" label={t('products.ingredients')} error={errors.fields.ingredients_text}>
        <textarea
          id="ingredients_text"
          rows={4}
          value={form.ingredients_text ?? ''}
          onChange={(e) => set('ingredients_text', e.target.value)}
        />
      </Field>
      {!form.allergens.length && (
        <label className="label-check">
          <input
            type="checkbox"
            checked={!!form.allergens_confirmed}
            onChange={(e) => set('allergens_confirmed', e.target.checked)}
          />
          {t('products.confirmEmpty')}
        </label>
      )}
      {(['allergens', 'traces'] as const).map((group) => (
        <fieldset key={group} className={`checks${errors.fields[group] ? ' field--error' : ''}`}>
          <legend>{t(`products.${group}`)}</legend>
          {ALLERGEN_KEYS.map((key) => (
            <label key={key} className="check">
              <input
                type="checkbox"
                checked={form[group].includes(key)}
                onChange={() => toggle(group, key)}
              />
              {t(`allergens.${key}`)}
            </label>
          ))}
          {errors.fields[group] ? (
            <p className="field__error" role="alert">
              {errors.fields[group]}
            </p>
          ) : null}
        </fieldset>
      ))}
      <div className="form__actions">
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          {t('common.cancel')}
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? t('common.saving') : t('common.save')}
        </button>
      </div>
    </form>
  );
}
