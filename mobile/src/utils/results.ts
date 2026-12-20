// mobile/src/utils/results.ts — BR-5.5.8, FR-4.5.6
/** Çoklu üye sonucunun özet metni: "Ece için uygun değil", "Herkes için uygun". */
import { t } from '../i18n';
import type { ResultLevel } from '../theme/tokens';

const ORDER: Record<ResultLevel, number> = { UYGUN: 0, DIKKAT: 1, UYGUN_DEGIL: 2 };

export function worstResult(results: (ResultLevel | null | undefined)[]): ResultLevel | null {
  let worst: ResultLevel | null = null;
  for (const r of results) {
    if (r && (worst === null || ORDER[r] > ORDER[worst])) {
      worst = r;
    }
  }
  return worst;
}

export function summarize(items: { profile_name: string; result: ResultLevel | null }[]): string {
  const rated = items.filter((i) => i.result !== null);
  const worst = worstResult(rated.map((i) => i.result));
  if (!worst) {
    return t('results.noResult');
  }
  const label = t(`result.${worst}`).toLocaleLowerCase('tr-TR');
  if (rated.length === 1 || rated.length < items.length) {
    return t('results.forNames', { names: rated.filter(i=>i.result===worst).map(i=>i.profile_name).join(', '), result: label });
  }
  if (rated.every((i) => i.result === worst)) {
    return t('results.everyone', { result: label });
  }
  const names = rated.filter((i) => i.result === worst).map((i) => i.profile_name);
  return t('results.forNames', { names: names.join(', '), result: label });
}
