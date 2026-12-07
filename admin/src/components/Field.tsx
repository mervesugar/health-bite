// admin/src/components/Field.tsx — FR-4.13.1, UI-3.1.11
/** Form alanı: etiket + denetim + alanın hemen altında hata metni (FR-4.13.1). */
import type { ReactNode } from 'react';

interface Props {
  id: string;
  label: string;
  error?: string | null;
  hint?: string;
  children: ReactNode;
}

export function Field({ id, label, error, hint, children }: Props) {
  return (
    <div className={`field${error ? ' field--error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && !error ? <p className="field__hint">{hint}</p> : null}
      {error ? (
        <p className="field__error" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
