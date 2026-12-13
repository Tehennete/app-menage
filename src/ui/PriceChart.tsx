import { useMemo, useState } from 'react';
import type { AppState, CatItem } from '../engine/types';
import { basisOf, priceSeries, usualPrice } from '../engine/prices';
import { formatMoney } from '../engine/finance';
import { formatShort } from '../engine/dates';

/*
 * La courbe des prix d'un article : un point par prix noté, coloré selon le magasin
 * (les trois magasins les plus fréquents, les autres en gris), et le prix habituel en pointillés.
 * Couleurs vérifiées pour rester distinctes, daltonisme compris, sur le fond sombre de l'app.
 */
const STORE_COLORS = ['#338ced', '#e76624', '#00a888'];
const OTHER = '#9891b6';
const W = 300;
const H = 124;
const PAD = { l: 44, r: 10, t: 10, b: 22 };

const isoOf = (at: number) => new Date(at).toISOString().slice(0, 10);

export function PriceChart({ state, item }: { state: AppState; item: CatItem }) {
  const home = state.finance.currency;
  const points = useMemo(() => priceSeries(state, item), [state, item]);
  const usual = usualPrice(item);
  const [sel, setSel] = useState<number | null>(null);
  if (points.length < 2) return null;

  // Les magasins, du plus fréquent au moins fréquent ; au-delà de trois : « Autres »
  const counts = new Map<string, number>();
  for (const p of points) if (p.store) counts.set(p.store, (counts.get(p.store) ?? 0) + 1);
  const stores = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s);
  const colorOf = (store: string | null) => {
    const i = store ? stores.indexOf(store) : -1;
    return i >= 0 && i < STORE_COLORS.length ? STORE_COLORS[i] : OTHER;
  };
  const legend = [
    ...stores.slice(0, STORE_COLORS.length).map((s, i) => ({ label: s, color: STORE_COLORS[i] })),
    ...(points.some((p) => !p.store || stores.indexOf(p.store) >= STORE_COLORS.length)
      ? [{ label: stores.length > STORE_COLORS.length ? 'Autres magasins' : 'Sans magasin', color: OTHER }]
      : []),
  ];

  const vs = points.map((p) => p.v);
  let lo = Math.min(...vs, usual ?? Infinity);
  let hi = Math.max(...vs, usual ?? -Infinity);
  if (hi - lo < 10) { lo -= 5; hi += 5; }
  const span = hi - lo;
  lo = Math.max(0, lo - span * 0.12);
  hi += span * 0.12;
  const t0 = points[0].at;
  const t1 = points[points.length - 1].at;
  const x = (at: number) => PAD.l + (t1 === t0 ? (W - PAD.l - PAD.r) / 2 : ((at - t0) / (t1 - t0)) * (W - PAD.l - PAD.r));
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const ticks = [lo + (hi - lo) * 0.15, (lo + hi) / 2, hi - (hi - lo) * 0.15];
  const b = basisOf(item);
  const unit = b === 'kg' ? '/kg' : b === 'l' ? '/L' : '';
  const money = (v: number) => formatMoney(Math.round(v), home);
  const shown = sel !== null ? points[sel] : points[points.length - 1];

  return (
    <div className="pricechart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Évolution du prix de ${item.name} : ${points.length} prix, de ${money(Math.min(...vs))} à ${money(Math.max(...vs))}${unit}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className="pc-grid" />
            <text x={PAD.l - 6} y={y(t) + 3} className="pc-axis" textAnchor="end">{money(t)}</text>
          </g>
        ))}
        <text x={PAD.l} y={H - 6} className="pc-axis">{formatShort(isoOf(t0))}</text>
        <text x={W - PAD.r} y={H - 6} className="pc-axis" textAnchor="end">{formatShort(isoOf(t1))}</text>
        {usual ? (
          <g>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(usual)} y2={y(usual)} className="pc-usual" />
          </g>
        ) : null}
        <polyline points={points.map((p) => `${x(p.at)},${y(p.v)}`).join(' ')} className="pc-line" />
        {points.map((p, i) => (
          <g key={p.at + '-' + i} className="pc-dot" onClick={() => setSel(sel === i ? null : i)}>
            <circle cx={x(p.at)} cy={y(p.v)} r={12} fill="transparent" />
            <circle cx={x(p.at)} cy={y(p.v)} r={i === sel ? 5.5 : 4} fill={colorOf(p.store)} stroke="#2b2740" strokeWidth={2} />
            <title>{`${money(p.v)}${unit} · ${formatShort(isoOf(p.at))}${p.store ? ' · ' + p.store : ''}`}</title>
          </g>
        ))}
      </svg>
      <span className="sub pc-detail" aria-live="polite">
        {sel === null ? 'Dernier prix : ' : ''}
        <b>{money(shown.v)}{unit}</b> · {formatShort(isoOf(shown.at))}{shown.store ? ` · ${shown.store}` : ''}
      </span>
      <div className="pc-legend">
        {legend.length > 1
          ? legend.map((l) => (
              <span key={l.label} className="pc-key"><span className="pc-swatch" style={{ background: l.color }} />{l.label}</span>
            ))
          : null}
        {usual ? <span className="pc-key"><span className="pc-swatch dashed" />Prix habituel</span> : null}
      </div>
    </div>
  );
}
