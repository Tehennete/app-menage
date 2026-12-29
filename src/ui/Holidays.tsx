import { useEffect, useMemo, useState } from 'react';
import type { AppState, ISODate } from '../engine/types';
import { type LogIndex, holidayMode } from '../engine/engine';
import { type HolidayPatch, holidayOn, setHoliday, setOnVisitList, visitTasks, visitText, whenText } from '../engine/holidays';
import { awayModeOf } from '../engine/awayMode';
import { formatShort } from '../engine/dates';
import { update } from '../store';
import { AnimalAvatar, Field, Sheet } from './common';
import { Icon } from './sprites';

/* Préparer les vacances de tout le foyer : qui reste, qui passe, et la liste à envoyer. Tout est facultatif. */

const VISITS = [
  { v: null, label: 'Personne' },
  { v: 'passe', label: "Quelqu'un passe" },
  { v: 'dort', label: "Quelqu'un dort là" },
] as const;

export function HolidaySheet({ state, today, idx, date, close }: { state: AppState; today: ISODate; idx: LogIndex; date: ISODate; close: () => void }) {
  const h = holidayOn(state, date);
  const [sent, setSent] = useState('');
  const [preview, setPreview] = useState(false);
  const [note, setNote] = useState(h?.note ?? '');
  const list = useMemo(() => (h?.visit ? visitTasks(state, h, today, idx) : []), [state, h, today, idx]);
  useEffect(() => {
    if (!h) close();
  }, [h, close]);
  if (!h) return null;

  const set = (patch: HolidayPatch) => update((s) => setHoliday(s, date, patch));
  const saveNote = () => {
    if (note.trim() !== h.note.trim()) set({ note: note.trim() });
  };
  // Sans fiche d'animal, une seule case suffit, si des tâches en parlent
  const loosePets = !state.animals.length && state.tasks.some((t) => awayModeOf(t) === 'pets-do');
  const toggle = (id: string) => set({ stay: h.stay.includes(id) ? h.stay.filter((x) => x !== id) : [...h.stay, id] });
  const cyclic = state.tasks.filter((t) => t.cycle.kind === 'interval' || t.cycle.kind === 'weekdays');
  const paused = cyclic.filter((t) => holidayMode(t, h) === 'pause').length;
  const grows = cyclic.filter((t) => holidayMode(t, h) === 'grow').length;
  const others = cyclic.filter((t) => holidayMode(t, h) !== 'do');
  const roomOf = (id: string | null) => state.rooms.find((r) => r.id === id)?.name;

  const text = () => visitText(state, { ...h, note }, today);
  const send = async () => {
    saveNote();
    try {
      if (navigator.share) {
        await navigator.share({ title: `${state.home.name}, pendant nos vacances`, text: text() });
        return;
      }
      await navigator.clipboard.writeText(text());
      setSent('Liste copiée : collez-la dans une conversation.');
    } catch {
      setSent('');
    }
  };

  return (
    <Sheet title="Nos vacances" onClose={() => { saveNote(); close(); }}>
      <span className="sub">{h.from === h.to ? `Le ${formatShort(h.from)}` : `Du ${formatShort(h.from)} au ${formatShort(h.to)}`}. Rien d'obligatoire ici : sans réponse, tout est en pause.</span>

      {state.animals.length || loosePets ? (
        <Field label="Qui reste à la maison ?" hint={h.stay.length ? (h.visit ? undefined : 'Seuls à la maison : rien ne vous est demandé, la litière et le balai seront à faire au retour.') : 'Touchez les animaux qui restent. Les autres partent avec vous.'}>
          <div className="choice" role="group" aria-label="Animaux qui restent">
            {state.animals.length ? state.animals.map((a) => {
              const on = h.stay.includes(a.id);
              return (
                <button key={a.id} type="button" className={'pill with-icon' + (on ? ' on' : '')} aria-pressed={on} onClick={() => toggle(a.id)}>
                  <AnimalAvatar animal={a} size={22} />{a.name}
                </button>
              );
            }) : (
              <button type="button" className={'pill' + (h.stay.includes('*') ? ' on' : '')} aria-pressed={h.stay.includes('*')} onClick={() => toggle('*')}>Des animaux restent</button>
            )}
          </div>
        </Field>
      ) : null}

      <Field label="Quelqu'un vient ?">
        <div className="choice" role="group" aria-label="Quelqu'un vient ?">
          {VISITS.map((o) => (
            <button key={o.label} type="button" className={'pill' + (h.visit === o.v ? ' on' : '')} aria-pressed={h.visit === o.v} onClick={() => set({ visit: o.v })}>{o.label}</button>
          ))}
        </div>
      </Field>

      {h.visit ? (
        <section className="card col visitlist">
          <h3 className="light">Sa liste</h3>
          {list.length ? list.map((v) => (
            <div className="spread" key={v.task.id}>
              <span className="col tight grow">
                <span>{v.task.name}{roomOf(v.task.roomId) ? <span className="muted"> ({roomOf(v.task.roomId)})</span> : null}</span>
                <span className="sub">{whenText(v)}</span>
              </span>
              <button type="button" className="sq small" aria-label={'Retirer de la liste : ' + v.task.name} onClick={() => update((s) => setOnVisitList(s, h, v.task.id, false, Date.now()))}><Icon name="close" size={12} /></button>
            </div>
          )) : <span className="sub">Rien à faire ces jours-là{state.animals.length && !h.stay.length ? ' : aucun animal ne reste' : ''}. Ajoutez une tâche si besoin.</span>}
          <select className="input small" aria-label="Ajouter une tâche à la liste" value="" onChange={(e) => {
            const id = e.target.value;
            if (id) update((s) => setOnVisitList(s, h, id, true, Date.now()));
          }}>
            <option value="">+ Ajouter une tâche</option>
            {others.map((t) => <option key={t.id} value={t.id}>{t.name}{roomOf(t.roomId) ? ` (${roomOf(t.roomId)})` : ''}</option>)}
          </select>
          <textarea className="input" rows={2} aria-label="Un mot pour cette personne" placeholder="Un mot en plus : où sont les croquettes, combien par gamelle…" value={note} onChange={(e) => setNote(e.target.value)} onBlur={saveNote} />
          <button type="button" className="btn primary" onClick={() => void send()}>Envoyer la liste</button>
          <button type="button" className="linkbtn" aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? 'Masquer le message' : 'Voir le message'}</button>
          {preview ? <pre className="visittext">{text()}</pre> : null}
          {sent ? <span className="hint" role="status">{sent}</span> : null}
        </section>
      ) : null}

      <span className="hint">
        En pause : {paused} tâche{paused > 1 ? 's' : ''} (la vaisselle, le lit…). À reprendre au retour, sans retard : {grows}. Pour changer une tâche : « Plus d'options » dans sa fiche.
      </span>
      <button type="button" className="btn" onClick={() => { saveNote(); close(); }}>C'est bon</button>
    </Sheet>
  );
}
