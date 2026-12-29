import { useMemo, useState } from 'react';
import type { AppState, ISODate, PersonId } from '../engine/types';
import { GLOBAL_NAME, type LogIndex, addableTasks, dayPlan, taskWeight } from '../engine/engine';
import { pullTask, unpullTask } from '../engine/actions';
import { diffDays, formatShort } from '../engine/dates';
import { update } from '../store';
import { useMe } from '../sync/manager';
import { type Modal, Field, Sheet, peopleOf, pts } from './common';

/* Ajouter à la main des tâches à la journée : une liste à chercher, un toucher pour ajouter, un autre pour retirer. */

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function AddSheet({ state, today, idx, open, close }: { state: AppState; today: ISODate; idx: LogIndex; open: (m: Modal) => void; close: () => void }) {
  const people = peopleOf(state);
  const me = useMe();
  const [who, setWho] = useState<PersonId | null>(me ?? null);
  const [query, setQuery] = useState('');
  const list = useMemo(() => addableTasks(state, dayPlan(state, today, idx), today, idx), [state, today, idx]);
  const roomOf = (id: string | null) => (id ? state.rooms.find((r) => r.id === id)?.name ?? 'Pièce supprimée' : GLOBAL_NAME);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const shown = list.filter(({ task: t }) => {
    const text = plain(`${t.name} ${roomOf(t.roomId)} ${t.group}`);
    return words.every((w) => text.includes(w));
  });
  const when = (due: ISODate | null) => {
    if (!due) return 'Sans date';
    const n = diffDays(due, today);
    return n <= 0 ? 'En attente' : n === 1 ? 'Prévue demain' : n < 14 ? `Prévue dans ${n} jours` : `Prévue le ${formatShort(due)}`;
  };
  const added = list.filter((x) => x.row).length;

  return (
    <Sheet title="Ajouter à aujourd'hui" onClose={close}>
      {people.length > 1 ? (
        <Field label="Pour qui ?">
          <div className="choice" role="group" aria-label="Pour qui ?">
            {people.map((p) => (
              <button key={p.id} type="button" className={'pill' + (who === p.id ? ' on' : '')} aria-pressed={who === p.id} onClick={() => setWho(p.id)}>{p.name}</button>
            ))}
          </div>
        </Field>
      ) : null}
      <input className="input" type="search" aria-label="Chercher une tâche" placeholder="Chercher : nom, pièce ou groupe" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="col tight addlist">
        {shown.map(({ task: t, due, row }) => (
          <button
            key={t.id}
            type="button"
            className={'addrow' + (row ? ' on' : '')}
            aria-pressed={!!row}
            aria-label={`${row ? 'Retirer d’aujourd’hui' : 'Ajouter à aujourd’hui'} : ${t.name} (${roomOf(t.roomId)})`}
            onClick={() => update((s) => (row ? unpullTask(s, t.id, Date.now()) : pullTask(s, t.id, today, who, Date.now())))}
          >
            <span className="col tight grow">
              <span>{t.name}</span>
              <span className="sub">{roomOf(t.roomId)} · {row ? `Ajoutée pour ${state.people.find((p) => p.id === row.assigned)?.name ?? ''}` : when(due)}</span>
            </span>
            <span className="sub">{pts(taskWeight(t))} pts</span>
            <span className="addmark" aria-hidden="true">{row ? '✓' : '+'}</span>
          </button>
        ))}
        {!shown.length ? <span className="hint">{list.length ? 'Aucune tâche ne correspond.' : 'Toutes les tâches sont déjà dans la journée.'}</span> : null}
      </div>
      <span className="hint">Ces tâches comptent en plus de l'objectif du jour. Il manque une tâche ? <button type="button" className="linkbtn" onClick={() => open({ kind: 'oneoff' })}>Créer une ponctuelle</button></span>
      <button type="button" className="btn primary" onClick={close}>{added ? `C'est bon (${added} ajoutée${added > 1 ? 's' : ''})` : 'Fermer'}</button>
    </Sheet>
  );
}
