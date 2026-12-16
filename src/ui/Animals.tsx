import { useMemo, useRef, useState } from 'react';
import type { Animal, AppState, Coat, ISODate, LogEntry, Species } from '../engine/types';
import { type CareRow, type LogIndex, ageLabel, careLevel, careOf, taskCycleShort } from '../engine/engine';
import { addAnimal, linkAnimal, removeAnimal, uid, updateAnimal } from '../engine/actions';
import { diffDays, formatRelative, formatShort } from '../engine/dates';
import { update } from '../store';
import { AnimalAvatar, Field, LEVEL_COLOR, type Modal, Sheet, formatTime, namesOf, useLeave } from './common';
import { ACCESSORIES, ACCESSORY_IDS, BlinkCat, COATS, COAT_IDS, Cat, coatLabel, moodOf } from './sprites';
import { CoatMaker } from './CoatMaker';
import { PhotoPicker } from './Sheets';
import { ActivitiesPanel, type Editing, HealthEditor, HealthPanel, OutingsPanel } from './Health';
import { SPECIES, formatWeight, outingsWeek, reminders, speciesLabel, weightTrend } from '../engine/health';

const HINT_WORDS: Record<Species, string> = {
  chat: 'de chats (repas, litière, fontaine)',
  chien: 'de chien (promenade, gamelle)',
  lapin: 'de lapin (clapier, foin)',
  rongeur: 'de hamster ou de cochon d’Inde',
  oiseau: "d'oiseau (volière, graines, mangeoire)",
  tortue: 'de tortue (terrarium)',
};



const hourOf = (at: number): string => {
  const d = new Date(at);
  return `${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`;
};

/** « Aujourd'hui à 8h12, par Jennifer », « Le 12 octobre (ancienne app) ». */
export function lastCareText(state: AppState, e: LogEntry | null, today: ISODate): string {
  if (!e) return 'Jamais faite';
  if (e.imported) return `Le ${formatShort(e.date)} (ancienne app)`;
  const n = diffDays(today, e.date);
  const when = n <= 1 ? `${formatRelative(e.date, today)} à ${hourOf(e.at)}` : n < 7 ? formatRelative(e.date, today) : `Le ${formatShort(e.date)}`;
  return e.by.length ? `${when}, par ${namesOf(state, e.by)}` : when;
}

/** Une phrase courte sur ce qui attend l'animal. */
export function careSummary(rows: CareRow[], today: ISODate): string {
  if (!rows.length) return 'Aucune tâche reliée';
  const active = rows.filter((r) => !r.paused);
  const late = active.find((r) => r.level === 'urgent');
  if (late) return `${late.task.name} : en retard`;
  const now = new Date();
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const next = active.find((r) => r.due && r.due <= today && r.last?.date !== today) ?? active.find((r) => r.due === today && (r.task.time ?? '') >= clock);
  if (next) return next.task.time ? `${next.task.name} à ${formatTime(next.task.time)}` : `${next.task.name} aujourd'hui`;
  return "Rien d'autre aujourd'hui";
}

/* ---------- La bande « Nos animaux » de l'écran Pièces ---------- */

export function AnimalsStrip({ state, today, idx, open }: { state: AppState; today: ISODate; idx: LogIndex; open: (m: Modal) => void }) {
  if (!state.animals.length) {
    return (
      <button type="button" className="linkbtn add-animals" onClick={() => open({ kind: 'animal', id: null })}>
        + Ajouter vos animaux
      </button>
    );
  }
  return (
    <section className="col tight">
      <div className="spread">
        <h2 className="section-title">Nos animaux</h2>
        <button type="button" className="linkbtn" onClick={() => open({ kind: 'animal', id: null })}>+ Ajouter</button>
      </div>
      <div className="animals">
        {state.animals.map((a) => {
          const rows = careOf(state, a.id, today, idx);
          const level = careLevel(rows);
          return (
            <button key={a.id} type="button" className="animalcard" onClick={() => open({ kind: 'animal', id: a.id })}>
              <AnimalAvatar animal={a} size={44} mood={moodOf(level)} blink />
              <span className="col tight grow">
                <span className="px animal-name">{a.name}</span>
                <span className="sub" style={{ color: level === 'urgent' ? LEVEL_COLOR.urgent : undefined }}>{careSummary(rows, today)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* ---------- Fiche d'un animal ---------- */

export function AnimalSheet({ state, today, idx, id, open, close }: {
  state: AppState; today: ISODate; idx: LogIndex; id: string | null; open: (m: Modal) => void; close: () => void;
}) {
  const animal = state.animals.find((a) => a.id === id) ?? null;
  const [editing, setEditing] = useState(!animal);
  if (!animal || editing) {
    return (
      <AnimalEditor
        state={state}
        animal={animal}
        onDone={(newId) => {
          if (newId) open({ kind: 'animal', id: newId });
          setEditing(false);
        }}
        close={close}
      />
    );
  }
  return <AnimalView state={state} today={today} idx={idx} animal={animal} open={open} edit={() => setEditing(true)} close={close} />;
}

function AnimalView({ state, today, idx, animal, open, edit, close }: {
  state: AppState; today: ISODate; idx: LogIndex; animal: Animal; open: (m: Modal) => void; edit: () => void; close: () => void;
}) {
  const rows = useMemo(() => careOf(state, animal.id, today, idx), [state, animal.id, today, idx]);
  const level = careLevel(rows);
  const [linking, setLinking] = useState(false);
  const [tab, setTab] = useState<'soins' | 'activites' | 'sante' | 'sorties'>('soins');
  const [entry, setEntry] = useState<Editing | null>(null);
  const age = animal.born ? ageLabel(animal.born, today) : '';
  const coat = animal.photo ? '' : coatLabel(animal.fur);
  const trend = weightTrend(state, animal.id);
  const next = reminders(state, today, animal.id)[0];
  const week = outingsWeek(state, animal.id, today);
  if (entry) {
    return (
      <Sheet title={animal.name} onClose={close}>
        <HealthEditor state={state} animal={animal} today={today} editing={entry} done={() => setEntry(null)} />
      </Sheet>
    );
  }
  return (
    <Sheet title={animal.name} onClose={close}>
      <div className="animal-hero">
        <AnimalAvatar animal={animal} size={96} mood={moodOf(level)} label={animal.name} blink />
        <div className="col tight">
          <span className="px big">{animal.name}</span>
          <span className="sub">
            {[speciesLabel(animal.species), coat, age].filter(Boolean).join(' · ')}
          </span>
        </div>
      </div>
      {animal.notes ? <p className="card notes">{animal.notes}</p> : null}

      <div className="healthstats">
        <button type="button" className="healthstat" onClick={() => (trend ? setTab('sante') : setEntry({ kind: 'poids', id: null }))}>
          <span className="sub">Poids</span>
          <span className="px">{trend ? formatWeight(trend.last) : 'Peser'}</span>
        </button>
        <button type="button" className="healthstat" onClick={() => setTab('sante')}>
          <span className="sub">Prochain rappel</span>
          <span className="px" style={{ color: next?.level === 'urgent' ? LEVEL_COLOR.urgent : next?.level === 'bientot' ? LEVEL_COLOR.todo : undefined }}>{next ? (next.days <= 0 ? 'À faire' : formatShort(next.due)) : 'Aucun'}</span>
        </button>
        <button type="button" className="healthstat" onClick={() => setTab('sorties')}>
          <span className="sub">Sorties (7 j)</span>
          <span className="px">{week.count}</span>
        </button>
      </div>

      <div className="tabs4" role="tablist" aria-label={'Fiche de ' + animal.name}>
        {([['soins', 'Quotidien'], ['activites', 'Activités'], ['sante', 'Santé'], ['sorties', 'Sorties']] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" className={'pill tab' + (tab === id ? ' on' : '')} aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {tab === 'activites' ? <ActivitiesPanel state={state} animal={animal} today={today} /> : null}
      {tab === 'sante' ? <HealthPanel state={state} animal={animal} today={today} edit={setEntry} /> : null}
      {tab === 'sorties' ? <OutingsPanel state={state} animal={animal} today={today} edit={setEntry} /> : null}

      {tab === 'soins' ? (<>
      {rows.length ? (
        <div className="col tight">
          {rows.map((r) => {
            const color = r.paused ? 'var(--muted)' : r.level ? LEVEL_COLOR[r.level] : 'var(--muted)';
            const doneToday = r.last?.date === today;
            return (
              <button key={r.task.id} type="button" className="carerow" onClick={() => open({ kind: 'task', id: r.task.id })}>
                <span className="col tight grow">
                  <span>{r.task.name}{r.task.time ? <span className="sub"> · {formatTime(r.task.time)}</span> : null}</span>
                  <span className="sub">{lastCareText(state, r.last, today)}</span>
                  <span className="sub">{taskCycleShort(r.task, state.tasks)}</span>
                </span>
                <span className="px care-state" style={{ color }}>
                  {r.paused ? 'En pause' : doneToday ? 'Fait' : r.level === 'urgent' ? 'En retard' : r.level === 'todo' ? 'À faire' : r.due ? 'Le ' + formatShort(r.due) : ''}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="sub">Aucune tâche n'est reliée à {animal.name}. Reliez-lui ses repas, sa litière ou ses promenades.</p>
      )}
      {linking ? (
        <LinkTasks state={state} animal={animal} done={() => setLinking(false)} />
      ) : (
        <button type="button" className="btn small" onClick={() => setLinking(true)}>Choisir ses tâches</button>
      )}
      </>) : null}
      <button type="button" className="btn" onClick={edit}>Modifier la fiche</button>
    </Sheet>
  );
}

/** Liste de cases pour relier les tâches à l'animal ; celles qui parlent d'animaux d'abord. */
function LinkTasks({ state, animal, done }: { state: AppState; animal: Animal; done: () => void }) {
  const [q, setQ] = useState('');
  const room = (rid: string | null) => (rid ? state.rooms.find((r) => r.id === rid)?.name ?? '' : 'Tout le logement');
  const list = state.tasks
    .filter((t) => !q.trim() || t.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(!!b.animals?.includes(animal.id)) - Number(!!a.animals?.includes(animal.id)) || (a.group === 'Animaux' ? -1 : 0) - (b.group === 'Animaux' ? -1 : 0) || a.name.localeCompare(b.name));
  return (
    <div className="card col">
      <input className="input" placeholder="Chercher une tâche" aria-label="Chercher une tâche" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="linklist">
        {list.map((t) => {
          const on = !!t.animals?.includes(animal.id);
          return (
            <label key={t.id} className="checkline">
              <input type="checkbox" checked={on} onChange={(e) => update((s) => linkAnimal(s, t.id, animal.id, e.target.checked, Date.now()))} />
              <span>{t.name} <span className="sub">· {room(t.roomId)}</span></span>
            </label>
          );
        })}
      </div>
      <button type="button" className="btn small" onClick={done}>Terminé</button>
    </div>
  );
}

function AnimalEditor({ state, animal, onDone, close }: { state: AppState; animal: Animal | null; onDone: (newId?: string) => void; close: () => void }) {
  const [name, setName] = useState(animal?.name ?? '');
  const [species, setSpecies] = useState<Species>(animal?.species ?? 'chat');
  const [fur, setFur] = useState<Coat>(animal?.fur ?? COAT_IDS[(state.animals.length * 3 + 3) % COAT_IDS.length]);
  const [acc, setAcc] = useState(animal?.acc ?? 'aucun');
  const [photo, setPhoto] = useState<string | null>(animal?.photo ?? null);
  const [born, setBorn] = useState(animal?.born ?? '');
  const [notes, setNotes] = useState(animal?.notes ?? '');
  const [confirm, setConfirm] = useState(false);
  const persist = (): string | undefined => {
    const data = { name: name.trim() || (SPECIES.find((x) => x.id === species)?.fallback ?? 'Mon animal'), species, fur, acc, photo, born: born || null, notes: notes.trim() };
    if (animal) {
      update((s) => updateAnimal(s, animal.id, data));
      return undefined;
    }
    const newId = uid();
    update((s) => addAnimal(s, data, Date.now(), newId));
    return newId;
  };
  const snap = JSON.stringify({ name, species, fur, acc, photo, born, notes });
  const first = useRef(snap);
  const leave = useLeave(snap !== first.current, () => void persist(), { what: animal ? 'La fiche a été modifiée sans être enregistrée.' : 'L’animal n’est pas encore ajouté.' });
  const save = () => {
    leave.release();
    onDone(persist());
  };
  return (
    <Sheet title={animal ? 'Modifier la fiche' : 'Nouvel animal'} onClose={close}>
      {leave.prompt}
      <div className="animal-hero">
        {photo ? <AnimalAvatar animal={{ id: '', name, species, fur, photo }} size={80} /> : <BlinkCat species={species} fur={fur} acc={acc} size={80} />}
        <div className="col tight grow">
          <Field label="Prénom">
            <input className="input" aria-label="Prénom de l'animal" placeholder="Par exemple : Mimi" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <div className="choice" role="group" aria-label="Espèce">
            {SPECIES.map((sp) => (
              <button key={sp.id} type="button" className={'pill' + (species === sp.id ? ' on' : '')} aria-pressed={species === sp.id} onClick={() => setSpecies(sp.id)}>{sp.label}</button>
            ))}
          </div>
        </div>
      </div>
      <span className="field-label">Pelage</span>
      <div className="avatar-grid" role="group" aria-label="Pelage">
        {COAT_IDS.map((c) => (
          <button key={c} type="button" className={'avatar-opt' + (fur === c ? ' on' : '')} aria-pressed={fur === c} aria-label={COATS[c].label} title={COATS[c].label} onClick={() => setFur(c)}>
            <Cat species={species} fur={c} acc={acc} size={40} />
          </button>
        ))}
      </div>
      <CoatMaker fur={fur} species={species} acc={acc} onChange={setFur} />
      <span className="field-label">Accessoire</span>
      <div className="avatar-grid" role="group" aria-label="Accessoire">
        {ACCESSORY_IDS.map((a) => (
          <button key={a} type="button" className={'avatar-opt' + (acc === a ? ' on' : '')} aria-pressed={acc === a} aria-label={ACCESSORIES[a].label} title={ACCESSORIES[a].label} onClick={() => setAcc(a)}>
            <Cat species={species} fur={fur} acc={a} size={40} />
          </button>
        ))}
      </div>
      <PhotoPicker photo={photo} onChange={setPhoto} what="le dessin" />
      <Field label="Né ou adopté le" hint="Pour afficher son âge. Une date approximative suffit.">
        <input className="input" type="date" aria-label="Date de naissance" value={born} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setBorn(e.target.value)} />
      </Field>
      <Field label="Notes" hint="Croquettes, vétérinaire, vaccins, petites manies...">
        <textarea className="input notes-input" aria-label="Notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {!animal ? <span className="hint">Les tâches qui parlent {HINT_WORDS[species]} lui seront reliées toutes seules.</span> : null}
      <button type="button" className="btn primary" onClick={save}>{animal ? 'Enregistrer' : 'Ajouter'}</button>
      {animal ? (
        confirm ? (
          <div className="confirm-row">
            <span className="sub grow">Supprimer la fiche de {animal.name} ? Les tâches restent.</span>
            <button type="button" className="btn small danger" onClick={() => { leave.release(); update((s) => removeAnimal(s, animal.id, Date.now())); close(); }}>Supprimer</button>
            <button type="button" className="btn small" onClick={() => setConfirm(false)}>Annuler</button>
          </div>
        ) : (
          <button type="button" className="linkbtn" onClick={() => setConfirm(true)}>Supprimer la fiche</button>
        )
      ) : null}
      {animal ? <button type="button" className="btn small" onClick={() => onDone()}>Annuler</button> : null}
    </Sheet>
  );
}
