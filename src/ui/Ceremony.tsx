import { useEffect, useMemo, useState } from 'react';
import type { AppState, ISODate } from '../engine/types';
import { type PeriodResult, keptPct, medals } from '../engine/engine';
import { diffDays, formatShort } from '../engine/dates';
import { useStoreInfo } from '../store';
import { Avatar, namesOf, personOf } from './common';
import { Medal } from './sprites';
import { playSound } from './sounds';
import { Rain } from './Today';

/*
 * Remise des médailles : quand une semaine, un mois ou une année se termine,
 * chaque appareil montre une fois la médaille gagnée, avec une petite fête.
 */

const keyOf = (r: PeriodResult) => `${r.kind}:${r.to}`;
const storeKey = (scope: string) => 'menage.medals-seen.' + scope;
/** Au-delà, une médaille ancienne n'a plus besoin de cérémonie. */
const FRESH_DAYS: Record<PeriodResult['kind'], number> = { week: 10, month: 20, year: 40 };
/** On ne retient les médailles vues que sur cette fenêtre (au-delà, plus de fête de toute façon). */
const KEEP_DAYS = 60;
const recentKeys = (past: PeriodResult[], today: ISODate, keys: string[]) => {
  const fresh = new Set(past.filter((r) => diffDays(today, r.to) <= KEEP_DAYS).map(keyOf));
  return keys.filter((k) => fresh.has(k));
};

function loadSeen(scope: string): string[] | null {
  try {
    const raw = localStorage.getItem(storeKey(scope));
    return raw ? (JSON.parse(raw) as string[]) : null;
  } catch {
    return [];
  }
}
function saveSeen(scope: string, keys: string[]) {
  try {
    // Seules les médailles encore assez récentes pour une fête ont besoin d'être retenues
    localStorage.setItem(storeKey(scope), JSON.stringify(keys));
  } catch {
    /* rien */
  }
}

const periodText = (r: PeriodResult): string => {
  if (r.kind === 'week') return `de la semaine du ${formatShort(r.from)} au ${formatShort(r.to)}`;
  if (r.kind === 'month') return `du mois de ${new Date(r.from + 'T12:00:00').toLocaleDateString('fr-FR', { month: 'long' })}`;
  return `de l'année ${r.from.slice(0, 4)}`;
};

export function MedalCeremony({ state, today }: { state: AppState; today: ISODate }) {
  const { scope } = useStoreInfo();
  // Seules les périodes finies récemment peuvent avoir une fête (plus léger que tout recalculer)
  const past = useMemo(() => medals(state, today, KEEP_DAYS).past, [state, today]);
  const [seen, setSeen] = useState<string[] | null>(() => loadSeen(scope));

  // Première fois sur cet appareil : seules les médailles toutes récentes ont droit à la fête
  useEffect(() => {
    if (seen !== null) return;
    const old = past.filter((r) => diffDays(today, r.to) > 7).map(keyOf);
    saveSeen(scope, recentKeys(past, today, old));
    setSeen(old);
  }, [seen, past, scope, today]);

  const queue = seen ? past.filter((r) => !seen.includes(keyOf(r)) && diffDays(today, r.to) <= FRESH_DAYS[r.kind]) : [];
  // La plus prestigieuse d'abord : année, mois, puis semaine
  const order = { year: 0, month: 1, week: 2 };
  const current = [...queue].sort((a, b) => order[a.kind] - order[b.kind] || (a.to < b.to ? -1 : 1))[0];

  useEffect(() => {
    if (!current) return;
    const t = setTimeout(() => playSound('clochette', false), 700);
    return () => clearTimeout(t);
  }, [current ? keyOf(current) : '']); // eslint-disable-line react-hooks/exhaustive-deps

  if (!seen || !current) return null;
  const done = () => {
    // Les médailles devenues trop anciennes sont rangées sans cérémonie
    const stale = past.filter((r) => diffDays(today, r.to) > FRESH_DAYS[r.kind]).map(keyOf);
    const next = [...new Set([...seen, ...stale, keyOf(current)])];
    saveSeen(scope, recentKeys(past, today, next));
    setSeen(next);
  };
  const solo = state.people.filter((p) => !p.left).length === 1;
  const winners = current.leaders;
  const pct = keptPct(current.stats[winners[0]]);
  const title = `Médaille ${periodText(current)}`;
  const who = solo ? 'Vous' : winners.length > 1 ? namesOf(state, winners) : personOf(state, winners[0]).name;
  const verb = solo ? 'avez' : winners.length > 1 ? 'ont' : 'a';
  const share = pct === null ? '' : pct > 100 ? `${verb} fait plus que prévu (${pct} %)` : `${verb} tenu ${pct} % de ce qui était prévu`;
  const text = (winners.length > 1 && !solo ? 'Égalité ! ' : '') + (share ? `${who} ${share}.` : `${who} ${verb} fait le plus.`);

  return (
    <div className="ceremony" role="dialog" aria-modal="true" aria-label={title} onClick={done}>
      <Rain />
      <div className="ceremony-card" key={keyOf(current)} onClick={(e) => e.stopPropagation()}>
        <div className="ceremony-stage">
          <span className="rays" aria-hidden="true" />
          <span className="medal-drop"><Medal size={96} label="Médaille" /></span>
        </div>
        <div className="ceremony-winners">
          {winners.map((id, i) => (
            <span key={id} className="hop-loop" style={{ animationDelay: `${0.9 + i * 0.15}s` }}>
              <Avatar person={personOf(state, id)} size={56} mood="ok" label={personOf(state, id).name} />
            </span>
          ))}
        </div>
        <h2 className="px ceremony-title">{title}</h2>
        <p className="sub center">{text}</p>
        <button type="button" className="btn primary" onClick={done}>Bravo !</button>
      </div>
    </div>
  );
}
