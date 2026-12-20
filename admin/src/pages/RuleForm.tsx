// admin/src/pages/RuleForm.tsx — FR-4.11.7, FR-4.11.8, BR-5.5.6, LR-6.2.6
/**
 * Kural ekleme ya da yeni sürüm. Kaynak boşsa kaydedilmez (FR-4.11.8). İlaç–gıda kuralı
 * yalnızca "Dikkat" olabilir ve kaynağı TİTCK olmalıdır; sunucu da aynı denetimi yapar.
 */
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { ResultLevel, Rule, RuleInput, RuleKind } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { ErrorBanner } from '../components/ErrorBanner';
import { Field } from '../components/Field';
import { NO_ERRORS, toFormErrors } from '../utils/fieldErrors';
import type { FormErrors } from '../utils/fieldErrors';

interface Props {
  rule: Rule | null;
  onSaved(rule: Rule): void;
  onCancel(): void;
}

const KINDS: RuleKind[] = ['ALERJI', 'KRONIK_HASTALIK', 'ILAC'];
const LEVELS: ResultLevel[] = ['UYGUN_DEGIL', 'DIKKAT', 'UYGUN'];

export function validateRule(form: RuleInput): Record<string, string> {
  const fields: Record<string, string> = {};
  (['condition', 'matched_ingredient', 'description', 'source'] as const).forEach((key) => {
    if (!form[key].trim()) {
      fields[key] = key === 'source' ? 'errors.rule_source_required' : 'errors.required';
    }
  });
  if (form.kind === 'ILAC') {
    if (form.result_level !== 'DIKKAT') {
      fields.result_level = 'errors.rule_drug_level';
    }
    const normalized = form.source.toLocaleLowerCase('tr-TR').replace(/\s/g, '');
    if (form.source.trim() && !normalized.includes('titck')) {
      fields.source = 'errors.rule_drug_source';
    }
  }
  return fields;
}

export function RuleForm({ rule, onSaved, onCancel }: Props) {
  const { t } = useTranslation();
  const { api } = useAuth();
  const [form, setForm] = useState<RuleInput>({
    kind: rule?.kind ?? 'ALERJI',
    condition: rule?.condition ?? '',
    matched_ingredient: rule?.matched_ingredient ?? '',
    result_level: rule?.result_level ?? 'UYGUN_DEGIL',
    description: rule?.description ?? '',
    source: rule?.source ?? '',
  });
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  const [busy, setBusy] = useState(false);

  const [sample, setSample] = useState('');
  const [preview, setPreview] = useState('');
  const [snapshot, setSnapshot] = useState('');
  const fingerprint = JSON.stringify([form, sample]);
  async function check() {
    const fields = validateRule(form);
    if (Object.keys(fields).length) {
      setErrors({
        fields: Object.fromEntries(Object.entries(fields).map(([key, val]) => [key, t(val)])),
        general: null,
      });
      return;
    }
    setBusy(true);
    setPreview('');
    setErrors(NO_ERRORS);
    try {
      const response = await api.post<{ ingredient: string | null; level: ResultLevel | null }>(
        '/admin/rules/preview',
        { ...form, sample },
      );
      setSnapshot(fingerprint);
      setPreview(
        response.level
          ? t('rules.match', { term: response.ingredient, level: t(`status.${response.level}`) })
          : t('rules.noMatch'),
      );
    } catch (e) {
      setErrors(toFormErrors(e));
    } finally {
      setBusy(false);
    }
  }

  const set = <K extends keyof RuleInput>(key: K, value: RuleInput[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const local = validateRule(form);
    if (Object.keys(local).length) {
      setErrors({
        fields: Object.fromEntries(Object.entries(local).map(([k, v]) => [k, t(v)])),
        general: null,
      });
      return;
    }
    setBusy(true);
    try {
      const saved = rule
        ? await api.put<Rule>(`/admin/rules/${rule.id}`, form)
        : await api.post<Rule>('/admin/rules', form);
      setErrors(NO_ERRORS);
      onSaved(saved);
    } catch (err) {
      setErrors(toFormErrors(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card form" onSubmit={onSubmit} noValidate>
      <h2>
        {rule
          ? t('rules.new_version_title', { key: rule.rule_key, version: rule.version + 1 })
          : t('rules.new_title')}
      </h2>
      <p className="muted">{t('rules.pending_note')}</p>
      <ErrorBanner message={errors.general} />
      <div className="form__grid">
        <Field id="kind" label={t('rules.kind')} error={errors.fields.kind}>
          <select
            id="kind"
            value={form.kind}
            disabled={Boolean(rule)}
            onChange={(e) => set('kind', e.target.value as RuleKind)}
          >
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`kind.${k}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field
          id="result_level"
          label={t('rules.result_level')}
          error={errors.fields.result_level}
          hint={form.kind === 'ILAC' ? t('rules.drug_hint') : undefined}
        >
          <select
            id="result_level"
            value={form.result_level}
            aria-invalid={Boolean(errors.fields.result_level)}
            onChange={(e) => set('result_level', e.target.value as ResultLevel)}
          >
            {LEVELS.map((l) => (
              <option key={l} value={l}>
                {t(`status.${l}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field id="condition" label={t('rules.condition')} error={errors.fields.condition}>
          <input
            id="condition"
            value={form.condition}
            aria-invalid={Boolean(errors.fields.condition)}
            onChange={(e) => set('condition', e.target.value)}
          />
        </Field>
      </div>
      <Field
        id="matched_ingredient"
        label={t('rules.matched_ingredient')}
        error={errors.fields.matched_ingredient}
        hint={t('rules.matched_hint')}
      >
        <textarea
          id="matched_ingredient"
          rows={2}
          value={form.matched_ingredient}
          aria-invalid={Boolean(errors.fields.matched_ingredient)}
          onChange={(e) => set('matched_ingredient', e.target.value)}
        />
      </Field>
      <Field id="description" label={t('rules.description')} error={errors.fields.description}>
        <textarea
          id="description"
          rows={2}
          value={form.description}
          aria-invalid={Boolean(errors.fields.description)}
          onChange={(e) => set('description', e.target.value)}
        />
      </Field>
      <Field id="source" label={t('rules.source')} error={errors.fields.source} hint={t('rules.source_hint')}>
        <input
          id="source"
          value={form.source}
          aria-invalid={Boolean(errors.fields.source)}
          onChange={(e) => set('source', e.target.value)}
        />
      </Field>
      <Field id="sample" label={t('rules.sample')} hint={t('rules.sampleHint')}>
        <textarea
          id="sample"
          rows={2}
          value={sample}
          maxLength={4000}
          onChange={(e) => setSample(e.target.value)}
        />
      </Field>
      <button
        type="button"
        className="btn btn--ghost"
        disabled={busy || !sample.trim()}
        onClick={() => void check()}
      >
        {t('rules.check')}
      </button>
      {preview && snapshot === fingerprint ? <p role="status">{preview}</p> : null}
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
