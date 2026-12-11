/*
 * Taux de change, pour les dépenses dans une autre devise (service gratuit Frankfurter, données BCE).
 * Hors connexion ou en cas d'échec, on saisit le taux à la main.
 */
const API = 'https://api.frankfurter.dev';

const pick = (data: unknown, quote: string): number | null => {
  const d = data as { rate?: number; rates?: Record<string, number> | { quote: string; rate: number }[] } | null;
  if (typeof d?.rate === 'number') return d.rate;
  if (Array.isArray(d?.rates)) return d.rates.find((r) => r.quote?.toUpperCase() === quote)?.rate ?? null;
  const r = (d?.rates as Record<string, number> | undefined)?.[quote];
  return typeof r === 'number' ? r : null;
};

/** 1 `from` vaut combien de `to`, au jour donné (ou au dernier jour connu). */
export async function fetchRate(from: string, to: string, date: string, today: string): Promise<number> {
  if (from === to) return 1;
  const past = date < today;
  const urls = [
    `${API}/v2/rate/${from.toLowerCase()}/${to.toLowerCase()}${past ? `?date=${date}` : ''}`,
    `${API}/v1/${past ? date : 'latest'}?base=${from}&symbols=${to}`,
  ];
  for (const url of urls) {
    try {
      const r = await fetch(url);
      if (!r.ok) continue;
      const rate = pick(await r.json(), to.toUpperCase());
      if (rate && rate > 0) return rate;
    } catch {
      /* on essaie l'adresse suivante */
    }
  }
  throw new Error('Taux introuvable');
}
