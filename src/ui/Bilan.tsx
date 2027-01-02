import { useEffect, useMemo, useState } from 'react';
import type { AppState, ISODate, LogEntry } from '../engine/types';
import { type PeriodKind, PERIODS, SOLO_TARGET, keptPct, medals } from '../engine/engine';
import { entriesOf, removeEntry, restoreEntries } from '../engine/actions';
import { formatRelative } from '../engine/dates';
import { update } from '../store';
import { Cats, peopleOf, personOf, pts } from './common';
import { ThanksButton } from './Today';
import { useMe } from '../sync/manager';
import { Stats } from './Stats';
import { Icon, Medal, furColor } from './sprites';

const LABEL: Record<PeriodKind, string> = { week: 'Semaine', month: 'Mois', year: 'Année' };

/** Le bilan du ménage : médailles, historique et statistiques (dans l'onglet Bilan). */
export function Bilan({ state, today }: { state: AppState; today: ISODate }) {
  const m = useMemo(() => medals(state, today), [state, today]);
  const [period, setPeriod] = useState<PeriodKind>('week');
  const [shown, setShown] = useState(15);
  // Retrait d'une ligne de l'historique : « Annuler » pendant quelques secondes
  const [undo, setUndo] = useState<{ name: string; entries: LogEntry[] } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 8000);
    return () => clearTimeout(t);
  }, [undo]);
  const cur = m.current[period].stats;
  const people = peopleOf(state);
  const solo = people.length === 1;
  const done = (id: string) => cur[id]?.done ?? 0;
  const totalDone = people.reduce((a, p) => a + done(p.id), 0);
  const pct = (id: string) => (totalDone ? Math.round((done(id) / totalDone) * 100) : 0);
  const history = useMemo(() => state.log.filter((e) => !e.coveredBy && !e.skip).sort((a, b) => b.at - a.at), [state.log]);
  const won = people.some((p) => (m.tally[p.id] ?? 0) > 0);
  const me = useMe();
  const [view, setView] = useState<'medals' | 'stats'>('medals');

  return (
    <div className="col">

      <div className="grid2" role="tablist" aria-label="Rubriques du bilan">
        <button type="button" role="tab" className={'pill tab' + (view === 'medals' ? ' on' : '')} aria-selected={view === 'medals'} onClick={() => setView('medals')}>Médailles</button>
        <button type="button" role="tab" className={'pill tab' + (view === 'stats' ? ' on' : '')} aria-selected={view === 'stats'} onClick={() => setView('stats')}>Statistiques</button>
      </div>

      {view === 'stats' ? (
        <Stats state={state} today={today} />
      ) : (
        <>

      <div className="grid3">
        {PERIODS.map((k) => (
          <button type="button" key={k} className={'pill tab' + (k === period ? ' on' : '')} aria-pressed={k === period} onClick={() => setPeriod(k)}>
            {LABEL[k]}
          </button>
        ))}
      </div>

      <div className="grid3">
        {PERIODS.map((k) => {
          const r = m.current[k];
          const best = r.leaders.length ? keptPct(r.stats[r.leaders[0]]) : null;
          const mine = solo ? keptPct(r.stats[people[0].id] ?? { done: 0, planned: 0, kept: null }) : null;
          const scores = solo
            ? mine === null ? 'Rien de prévu' : `${mine} % tenu`
            : r.leaders.length && best !== null ? `${best} % tenu` : 'Pas encore de points';
          return (
            <div key={k} className={'card medalcard' + (k === period ? ' sel' : '')}>
              <span className="px muted">{LABEL[k]}</span>
              <Medal size={44} label="Médaille" />
              {r.leaders.length ? (
                <span className="px with-icon">
                  <Cats state={state} ids={r.leaders} size={18} />
                  {solo ? 'Gagnée' : r.leaders.length === 1 ? personOf(state, r.leaders[0]).name : 'Égalité'}
                </span>
              ) : (
                <span className="px muted">{solo ? 'À gagner' : 'En attente'}</span>
              )}
              <span className="sub center">{scores}</span>
            </div>
          );
        })}
      </div>
      <p className="sub">
        {solo
          ? `Période en cours. La médaille se gagne en tenant au moins ${Math.round(SOLO_TARGET * 100)} % de ce que vous aviez prévu.`
          : "En tête sur la période en cours. La médaille va à celui qui a tenu la plus grande part de ce qu'il avait prévu, et à chacun en cas d'égalité."}
      </p>

      {won ? (
        <div className="tally">
          <Icon name="paw" size={22} />
          <span>Médailles gagnées : {solo ? m.tally[people[0].id] ?? 0 : people.map((p) => `${p.name} ${m.tally[p.id] ?? 0}`).join(', ')}</span>
        </div>
      ) : null}

      <section className="card col">
        <span className="sub">{solo ? 'Points réalisés' : 'Équilibre des points réalisés'} ({LABEL[period].toLowerCase()})</span>
        {!solo ? (
          <div className="bar split" style={{ height: 14 }}>
            {people.map((p) => <div key={p.id} style={{ width: pct(p.id) + '%', background: furColor(p.fur) }} />)}
          </div>
        ) : null}
        <div className="legend px">
          {people.map((p) => (
            <span key={p.id} style={{ color: furColor(p.fur) }}>
              {p.name} {pts(done(p.id))}{solo ? ' pts' : ` (${pct(p.id)} %)`}
            </span>
          ))}
        </div>
        <span className="sub">
          Prévu sur la période : {people.map((p) => `${solo ? '' : p.name + ' '}${pts(cur[p.id]?.planned ?? 0)} pts`).join(', ')}.
        </span>
      </section>

      <section className="col">
        <h2 className="paw-title">Historique</h2>
        {history.length === 0 ? <p className="note">Rien pour l'instant. Les tâches cochées apparaîtront ici.</p> : null}
        {history.slice(0, shown).map((e) => (
          <div className="histrow" key={e.id}>
            <Cats state={state} ids={e.by} size={e.by.length > 1 ? 18 : 24} />
            <div className="col tight grow">
              <span>{e.name}</span>
              <span className="sub">
                {formatRelative(e.date, today)}
                {e.oneOff ? ' · tâche ponctuelle' : ''}
                {e.imported ? ' · ancienne app' : ''}
                {e.by.length > 1 ? ` · fait à ${['deux', 'trois', 'quatre', 'cinq', 'six'][e.by.length - 2] ?? e.by.length}` : ''}
                {e.minutes ? (e.oneOff ? ` · ${e.minutes} min` : ` · chrono ${e.minutes} min`) : ''}
              </span>
            </div>
            <ThanksButton state={state} entry={e} me={me} />
            <span className="px accent">+{pts(e.points)}</span>
            <button type="button" className="sq small" aria-label={'Retirer de l\'historique : ' + e.name} onClick={() => { setUndo({ name: e.name, entries: entriesOf(state, e.id) }); update((s) => removeEntry(s, e.id)); }}>
              <Icon name="close" size={12} />
            </button>
          </div>
        ))}
        {undo ? (
          <div className="undobar" role="status">
            <span className="grow">« {undo.name} » retiré de l'historique.</span>
            <button type="button" className="btn small" onClick={() => { update((s) => restoreEntries(s, undo.entries)); setUndo(null); }}>Annuler</button>
          </div>
        ) : null}
        {history.length > shown ? (
          <button type="button" className="btn" onClick={() => setShown(shown + 30)}>Voir plus</button>
        ) : null}
      </section>
        </>
      )}
    </div>
  );
}
