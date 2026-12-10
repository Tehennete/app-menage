import { useRef, useState } from 'react';
import type { AppState, Assign, Cycle, ISODate, Person, PersonId, Task } from '../engine/types';
import { COEFS, GLOBAL_NAME, HARDNESS_NAMES, type LogIndex, STARTUP_MINUTES, cycleLabel, dayPlan, gauge, lastEntry, other, swapFor, weight } from '../engine/engine';
import {
  type TaskInput, addOneOffDone, addRoom, addTask, checkTask, deleteRoom, deleteTask, emptyState, removeEntry,
  addGroup, allGroups, cancelSwap, deleteGroup, proposeSwap, renameGroup, renameRoom, setMaxPerDay, uid, seedState, setPerson, startChrono, stopChrono, updateTask,
} from '../engine/actions';
import { DAY_LETTERS, DAY_NAMES, diffDays, formatRelative, formatShort } from '../engine/dates';
import { getState, isStorageOk, parseBackup, replaceState, update, useNow } from '../store';
import {
  Avatar, Bar, Choice, Field, HardnessPicker, PickOrAdd, LEVEL_COLOR, LEVEL_LABEL, type Modal, Sheet, WhoButtons, chronoMinutes, formatClock, formatTime, personOf,
} from './common';
import { ACCESSORIES, ACCESSORY_IDS, COATS, COAT_IDS, Cat, Icon } from './sprites';
import { SOUNDS, type SoundPrefs, loadPrefs, playSound, savePrefs } from './sounds';
import { chooseData, enterHousehold, signIn, signOut, signUp, startHousehold, syncNow, useSyncStatus } from '../sync/manager';

const coefText = (h: number) => String(COEFS[h - 1]).replace('.', ',');
const formula = (minutes: number, hardness: number) => `(${minutes} min + ${STARTUP_MINUTES} de mise en route) × ${coefText(hardness)}`;

function WeightCard({ minutes, hardness }: { minutes: number; hardness: number }) {
  return (
    <div className="card weightcard">
      <div className="col tight">
        <span>Poids de la tâche</span>
        <span className="sub">{formula(minutes, hardness)}</span>
      </div>
      <span className="px big accent with-icon"><Icon name="paw" size={22} />{weight(minutes, hardness)} pts</span>
    </div>
  );
}

function Minutes({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="stepper">
      <button type="button" className="sq" aria-label="Réduire la durée" onClick={() => onChange(Math.max(1, value > 5 ? value - 5 : value - 1))}>-</button>
      <span className="px stepper-value">{value} min</span>
      <button type="button" className="sq" aria-label="Augmenter la durée" onClick={() => onChange(Math.min(480, value >= 5 ? value + 5 : value + 1))}>+</button>
    </div>
  );
}

const assignLabel = (state: AppState, a: Assign): string =>
  a.kind === 'fixed' ? 'Toujours ' + personOf(state, a.person).name : a.kind === 'alternate' ? 'En alternance' : 'Automatique, selon la charge de chacun';

/* ---------- Fiche d'une tâche ---------- */

export function TaskSheet({ state, today, idx, id, open, close }: {
  state: AppState; today: ISODate; idx: LogIndex; id: string; open: (m: Modal) => void; close: () => void;
}) {
  const task = state.tasks.find((t) => t.id === id);
  const chrono = state.chrono && state.chrono.taskId === id ? state.chrono : null;
  const now = useNow(!!chrono);
  if (!task) return null;
  const todays = state.log.filter((e) => e.taskId === id && e.date === today);
  const entry = todays.find((e) => !e.coveredBy) ?? todays[0] ?? null;
  const last = lastEntry(idx, id, today);
  const g = gauge(task, last ? last.date : null, today);
  const room = task.roomId ? state.rooms.find((r) => r.id === task.roomId)?.name ?? 'Pièce supprimée' : GLOBAL_NAME;
  const covered = task.covers.map((c) => state.tasks.find((t) => t.id === c)?.name).filter(Boolean);

  const check = (by: PersonId[]) => {
    const minutes = chrono ? chronoMinutes(chrono.startedAt, Date.now()) : null;
    update((s) => checkTask(s, id, by, today, Date.now(), minutes));
    playSound(personOf(state, by[0]).sound ?? 'grelot');
    close();
  };
  // Échange : seulement pour une tâche prévue aujourd'hui et pas encore faite
  const row = entry ? null : dayPlan(state, today, idx).rows.find((r) => r.task.id === id) ?? null;
  const swap = row ? swapFor(state, id, today) : null;
  let dueText = 'Non planifiée';
  if (g) {
    const n = diffDays(g.due, today);
    dueText = n === 0 ? "Aujourd'hui" : n < 0 ? `En retard de ${-n} j` : n === 1 ? 'Demain' : `Dans ${n} jours, le ${formatShort(g.due)}`;
  }

  return (
    <Sheet title={task.name} onClose={close}>
      <div className="chips">
        <span className="chip">Pièce : {room}</span>
        {task.group ? <span className="chip">Groupe : {task.group}</span> : null}
        {task.time ? <span className="chip">Heure fixe : {formatTime(task.time)}</span> : null}
      </div>

      {g ? (
        <div className="gaugerow static">
          <span className="gauge-name">État</span>
          <Bar pct={g.pct} color={LEVEL_COLOR[g.level]} height={8} />
          <span className="gauge-label" style={{ color: LEVEL_COLOR[g.level] }}>{LEVEL_LABEL[g.level]}</span>
        </div>
      ) : null}

      <WeightCard minutes={task.minutes} hardness={task.hardness} />

      <div className="card col kv">
        <div><span className="muted">Pénibilité : </span>{task.hardness} sur 5, {HARDNESS_NAMES[task.hardness - 1].toLowerCase()}</div>
        <div><span className="muted">Cycle : </span>{cycleLabel(task.cycle)}</div>
        <div>
          <span className="muted">Dernière fois : </span>
          {last ? `${formatRelative(last.date, today)}${formatRelative(last.date, today) === formatShort(last.date) ? '' : ', le ' + formatShort(last.date)}, par ${last.by.map((p) => personOf(state, p).name).join(' et ')}` : 'jamais faite'}
        </div>
        <div><span className="muted">Prochaine fois : </span>{dueText}</div>
        <div><span className="muted">Attribution : </span>{assignLabel(state, task.assign)}</div>
        {covered.length ? <div><span className="muted">Englobe : </span>{covered.join(', ')} (sautées le même jour)</div> : null}
        {task.never ? <div><span className="muted">Jamais pour : </span>{personOf(state, task.never).name}</div> : null}
        {task.after ? <div><span className="muted">Seulement après : </span>{state.tasks.find((t) => t.id === task.after)?.name ?? 'tâche supprimée'}</div> : null}
        {task.measures.length ? <div><span className="muted">Dernières mesures : </span>{task.measures.join(', ')} min</div> : null}
      </div>

      <div className="card col">
        <div className="spread">
          <span>Chrono</span>
          <span className="px mid accent">{chrono ? formatClock(now - chrono.startedAt) : '00:00'}</span>
        </div>
        {chrono ? (
          <>
            <span className="sub">Cochez la tâche ci-dessous pour arrêter le chrono et enregistrer la durée.</span>
            <button type="button" className="btn" onClick={() => update(stopChrono)}>Annuler le chrono</button>
          </>
        ) : (
          <button type="button" className="btn ok" onClick={() => update((s) => startChrono(s, id, Date.now()))}>Lancer le chrono</button>
        )}
      </div>

      {entry ? (
        <div className="col">
          <span className="sub">Faite aujourd'hui par {entry.by.map((p) => personOf(state, p).name).join(' et ')}.</span>
          <button type="button" className="btn" onClick={() => { update((s) => removeEntry(s, entry.id)); close(); }}>Décocher</button>
        </div>
      ) : (
        <Field label="Marquer comme faite par">
          <WhoButtons state={state} onPick={check} />
        </Field>
      )}

      {row ? (
        swap && swap.status === 'pending' ? (
          <div className="card col">
            <span className="sub">Proposée à {personOf(state, swap.to).name} aujourd'hui, en attente de réponse.</span>
            <button type="button" className="btn" onClick={() => update((s) => cancelSwap(s, swap.id))}>Annuler la proposition</button>
          </div>
        ) : (
          <button type="button" className="btn" onClick={() => { update((s) => proposeSwap(s, id, today, row.assigned, other(row.assigned), Date.now())); close(); }}>
            Proposer à {personOf(state, other(row.assigned)).name} pour aujourd'hui
          </button>
        )
      ) : null}
      {row && swap?.status === 'declined' ? <span className="hint">{personOf(state, swap.to).name} n'a pas pu la prendre aujourd'hui.</span> : null}

      <button type="button" className="btn" onClick={() => open({ kind: 'edit', id })}>Modifier la tâche</button>
    </Sheet>
  );
}

/* ---------- Création et modification d'une tâche ---------- */


type CycleKind = Cycle['kind'];

export function TaskEditor({ state, today, id, roomId, close }: {
  state: AppState; today: ISODate; id: string | null; roomId?: string | null; close: () => void;
}) {
  const existing: Task | null = id ? state.tasks.find((t) => t.id === id) ?? null : null;
  const [name, setName] = useState(existing?.name ?? '');
  const [room, setRoom] = useState<string | null>(existing ? existing.roomId : roomId ?? null);
  const [group, setGroup] = useState(existing?.group ?? '');
  const [minutes, setMinutes] = useState(existing?.minutes ?? 10);
  const [hardness, setHardness] = useState(existing?.hardness ?? 3);
  const c = existing?.cycle;
  const [kind, setKind] = useState<CycleKind>(c?.kind ?? 'interval');
  const [days, setDays] = useState<number[]>(c?.kind === 'weekdays' ? c.days : [0]);
  const [every, setEvery] = useState(c?.kind === 'interval' ? c.every : 7);
  const [date, setDate] = useState<ISODate>(c?.kind === 'once' ? c.date : today);
  const [startOn, setStartOn] = useState<ISODate>(existing?.startOn ?? today);
  const [time, setTime] = useState<string | null>(existing?.time ?? null);
  const [assign, setAssign] = useState<Assign>(existing?.assign ?? { kind: 'auto' });
  const [covers, setCovers] = useState<string[]>(existing?.covers ?? []);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [never, setNever] = useState<PersonId | null>(existing?.never ?? null);
  const [after, setAfter] = useState<string | null>(existing?.after ?? null);

  const groups = allGroups(state);
  const coverable = state.tasks.filter((t) => t.roomId !== null && t.id !== id && t.cycle.kind !== 'ondemand' && t.cycle.kind !== 'once');
  const assignValue = assign.kind === 'fixed' ? assign.person : assign.kind;
  const toggleDay = (d: number) => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b));
  const toggleCover = (tid: string) => setCovers(covers.includes(tid) ? covers.filter((x) => x !== tid) : [...covers, tid]);

  const save = () => {
    const cycle: Cycle =
      kind === 'weekdays' ? { kind, days } : kind === 'interval' ? { kind, every: Math.max(1, every) } : kind === 'once' ? { kind, date } : { kind: 'ondemand' };
    const input: TaskInput = {
      name, roomId: room, group: group.trim(), minutes, hardness, cycle, time, assign,
      covers: room === null ? covers : [], startOn, never, after,
    };
    const now = Date.now();
    update((s) => (existing ? updateTask(s, existing.id, input, now) : addTask(s, input, now)));
    close();
  };

  return (
    <Sheet title={existing ? 'Modifier la tâche' : 'Nouvelle tâche'} onClose={close}>
      <Field label="Nom">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Par exemple : passer l'aspirateur" />
      </Field>
      <div className="grid2">
        <Field label="Pièce">
          <PickOrAdd
            label="Pièce"
            value={room ?? ''}
            onChange={(v) => setRoom(v || null)}
            options={[{ value: '', label: GLOBAL_NAME }, ...state.rooms.map((r) => ({ value: r.id, label: r.name }))]}
            addLabel="+ Nouvelle pièce..."
            placeholder="Nom de la pièce"
            onAdd={(n) => {
              const existingRoom = state.rooms.find((r) => r.name.toLowerCase() === n.toLowerCase());
              if (existingRoom) return existingRoom.id;
              const rid = uid();
              update((s) => addRoom(s, n, rid));
              return rid;
            }}
          />
        </Field>
        <Field label="Groupe">
          <PickOrAdd
            label="Groupe"
            value={group}
            onChange={setGroup}
            options={[{ value: '', label: 'Aucun' }, ...groups.map((g) => ({ value: g, label: g }))]}
            addLabel="+ Nouveau groupe..."
            placeholder="Nom du groupe"
            onAdd={(n) => {
              const found = groups.find((g) => g.toLowerCase() === n.toLowerCase());
              if (found) return found;
              update((s) => addGroup(s, n));
              return n;
            }}
          />
        </Field>
      </div>

      <Field label="Durée estimée" hint={existing?.measures.length ? `Dernières mesures au chrono : ${existing.measures.join(', ')} min.` : 'Le chrono pourra l\'affiner ensuite.'}>
        <Minutes value={minutes} onChange={setMinutes} />
      </Field>
      <Field label="Pénibilité" hint={`${HARDNESS_NAMES[hardness - 1]} : la durée est multipliée par ${coefText(hardness)}.`}>
        <HardnessPicker value={hardness} onChange={setHardness} />
      </Field>
      <WeightCard minutes={minutes} hardness={hardness} />

      <Field label="Cycle">
        <Choice<CycleKind>
          label="Type de cycle"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'interval', label: 'Intervalle' },
            { value: 'weekdays', label: 'Jours fixes' },
            { value: 'once', label: 'Une fois' },
            { value: 'ondemand', label: 'À la demande' },
          ]}
        />
      </Field>
      {kind === 'interval' ? (
        <Field label="Tous les" hint="Le compte repart du jour où la tâche a été faite.">
          <div className="stepper">
            <button type="button" className="sq" aria-label="Moins de jours" onClick={() => setEvery(Math.max(1, every - 1))}>-</button>
            <span className="px stepper-value">{every} {every > 1 ? 'jours' : 'jour'}</span>
            <button type="button" className="sq" aria-label="Plus de jours" onClick={() => setEvery(Math.min(365, every + 1))}>+</button>
          </div>
        </Field>
      ) : null}
      {kind === 'weekdays' ? (
        <Field label="Jours">
          <div className="grid7">
            {DAY_LETTERS.map((l, i) => (
              <button type="button" key={i} className={'pill' + (days.includes(i) ? ' on' : '')} aria-pressed={days.includes(i)} aria-label={DAY_NAMES[i]} onClick={() => toggleDay(i)}>{l}</button>
            ))}
          </div>
        </Field>
      ) : null}
      {kind === 'once' ? (
        <Field label="Date">
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value || today)} />
        </Field>
      ) : null}
      {kind === 'interval' || kind === 'weekdays' ? (
        <Field label="Première fois à partir du" hint="Sert tant que la tâche n'a jamais été cochée.">
          <input className="input" type="date" value={startOn} onChange={(e) => setStartOn(e.target.value || today)} />
        </Field>
      ) : null}

      <Field label="Heure fixe" hint="Par exemple pour nourrir les chats. Les tâches à heure fixe passent en premier.">
        <div className="timerow">
          <label className="checkline">
            <input type="checkbox" checked={time !== null} onChange={(e) => setTime(e.target.checked ? '08:00' : null)} />
            <span>À heure fixe</span>
          </label>
          {time !== null ? <input className="input" type="time" aria-label="Heure" value={time} onChange={(e) => setTime(e.target.value || '08:00')} /> : null}
        </div>
      </Field>

      <Field label="Attribution" hint="Automatique : l'app répartit selon les points que chacun prend dans la semaine.">
        <Choice<string>
          label="Attribution"
          value={assignValue}
          onChange={(v) => setAssign(v === 'p1' || v === 'p2' ? { kind: 'fixed', person: v } : v === 'alternate' ? { kind: 'alternate' } : { kind: 'auto' })}
          options={[
            { value: 'auto', label: 'Automatique' },
            { value: 'alternate', label: 'Alternance' },
            { value: 'p1', label: personOf(state, 'p1').name },
            { value: 'p2', label: personOf(state, 'p2').name },
          ]}
        />
      </Field>

      <Field label="Jamais pour" hint="Même en automatique, en alternance ou pendant une absence, elle ira à l'autre.">
        <Choice<string>
          label="Jamais pour"
          value={never ?? ''}
          onChange={(v) => setNever(v === 'p1' || v === 'p2' ? v : null)}
          options={[
            { value: '', label: 'Personne' },
            { value: 'p1', label: personOf(state, 'p1').name },
            { value: 'p2', label: personOf(state, 'p2').name },
          ]}
        />
      </Field>
      <Field label="Seulement après" hint="Elle n'apparaît qu'une fois cette autre tâche faite, par exemple le sol après l'aspirateur.">
        <select className="input" aria-label="Seulement après" value={after ?? ''} onChange={(e) => setAfter(e.target.value || null)}>
          <option value="">Aucune condition</option>
          {state.tasks.filter((t) => t.id !== id && t.after !== id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </Field>

      {room === null && coverable.length ? (
        <Field label="Cette tâche globale englobe" hint="Si les deux tombent le même jour, la tâche de la pièce saute. Cocher la globale la marque faite aussi.">
          <div className="checklist">
            {coverable.map((t) => (
              <label className="checkline" key={t.id}>
                <input type="checkbox" checked={covers.includes(t.id)} onChange={() => toggleCover(t.id)} />
                <span>{t.name} <span className="muted">({state.rooms.find((r) => r.id === t.roomId)?.name})</span></span>
              </label>
            ))}
          </div>
        </Field>
      ) : null}

      <button type="button" className="btn primary" onClick={save}>Enregistrer</button>
      {existing ? (
        confirmDelete ? (
          <button type="button" className="btn danger" onClick={() => { update((s) => deleteTask(s, existing.id)); close(); }}>Confirmer la suppression</button>
        ) : (
          <button type="button" className="btn" onClick={() => setConfirmDelete(true)}>Supprimer la tâche</button>
        )
      ) : null}
    </Sheet>
  );
}

/* ---------- Tâche ponctuelle ---------- */

export function OneOffSheet({ state, today, close }: { state: AppState; today: ISODate; close: () => void }) {
  const [name, setName] = useState('');
  const [room, setRoom] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(30);
  const [hardness, setHardness] = useState(3);
  const [mode, setMode] = useState<'done' | 'plan'>('done');
  const [date, setDate] = useState<ISODate>(today);

  const done = (by: PersonId[]) => {
    update((s) => addOneOffDone(s, { name, minutes, hardness, roomId: room }, by, today, Date.now()));
    playSound(personOf(state, by[0]).sound ?? 'grelot');
    close();
  };
  const plan = () => {
    const input: TaskInput = {
      name: name.trim() || 'Tâche ponctuelle', roomId: room, group: 'Ponctuel', minutes, hardness,
      cycle: { kind: 'once', date }, time: null, assign: { kind: 'auto' }, covers: [], startOn: date,
    };
    update((s) => addTask(s, input, Date.now()));
    close();
  };

  return (
    <Sheet title="Tâche ponctuelle" onClose={close}>
      <Field label="Nom">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Par exemple : grosse session cuisine" />
      </Field>
      <Field label="Pièce">
        <PickOrAdd
          label="Pièce"
          value={room ?? ''}
          onChange={(v) => setRoom(v || null)}
          options={[{ value: '', label: GLOBAL_NAME }, ...state.rooms.map((r) => ({ value: r.id, label: r.name }))]}
          addLabel="+ Nouvelle pièce..."
          placeholder="Nom de la pièce"
          onAdd={(n) => {
            const existingRoom = state.rooms.find((r) => r.name.toLowerCase() === n.toLowerCase());
            if (existingRoom) return existingRoom.id;
            const rid = uid();
            update((s) => addRoom(s, n, rid));
            return rid;
          }}
        />
      </Field>
      <Field label="Durée"><Minutes value={minutes} onChange={setMinutes} /></Field>
      <Field label="Pénibilité" hint={HARDNESS_NAMES[hardness - 1]}>
        <HardnessPicker value={hardness} onChange={setHardness} />
      </Field>
      <WeightCard minutes={minutes} hardness={hardness} />
      <Choice<'done' | 'plan'>
        label="Déjà faite ou à prévoir"
        value={mode}
        onChange={setMode}
        options={[{ value: 'done', label: 'Déjà faite' }, { value: 'plan', label: 'À prévoir' }]}
      />
      {mode === 'done' ? (
        <Field label="Faite par" hint="Les points sont crédités tout de suite, et la répartition des jours suivants en tient compte.">
          <WhoButtons state={state} onPick={done} />
        </Field>
      ) : (
        <>
          <Field label="Pour le" hint="Elle apparaîtra ce jour-là, attribuée automatiquement.">
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value || today)} />
          </Field>
          <button type="button" className="btn primary" onClick={plan}>Ajouter au planning</button>
        </>
      )}
    </Sheet>
  );
}

/* ---------- Photo, sons, groupes ---------- */

/** Réduit une photo en 32 x 32 pixels, recadrée au centre : elle garde le style pixel de l'app. */
async function pixelPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('image illisible'));
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas indisponible');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 32, 32);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function PhotoPicker({ person }: { person: Person }) {
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      const photo = await pixelPhoto(file);
      update((s) => setPerson(s, person.id, { photo }));
    } catch {
      setError("Cette image n'a pas pu être lue.");
    }
  };
  return (
    <div className="col tight">
      <div className="grid2">
        <button type="button" className="btn small" onClick={() => ref.current?.click()}>{person.photo ? 'Changer la photo' : 'Mettre une photo'}</button>
        {person.photo ? (
          <button type="button" className="btn small" onClick={() => update((s) => setPerson(s, person.id, { photo: null }))}>Revenir au chat</button>
        ) : null}
      </div>
      <span className="hint">{person.photo ? 'La photo remplace le chat, en petits pixels.' : 'En option : une photo, réduite en petits pixels, à la place du chat.'}</span>
      {error ? <span className="hint" style={{ color: 'var(--urgent)' }}>{error}</span> : null}
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

function SoundPrefsPanel() {
  const [prefs, setPrefs] = useState<SoundPrefs>(loadPrefs);
  const set = (p: SoundPrefs) => {
    setPrefs(p);
    savePrefs(p);
  };
  return (
    <div className="card col">
      <label className="checkline">
        <input type="checkbox" checked={prefs.on} onChange={(e) => set({ ...prefs, on: e.target.checked })} />
        <span>Sons activés sur cet appareil</span>
      </label>
      <label className="col tight">
        <span className="field-label">Volume</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={prefs.volume}
          disabled={!prefs.on}
          onChange={(e) => set({ ...prefs, volume: Number(e.target.value) })}
          onPointerUp={() => playSound('clochette')}
          onKeyUp={() => playSound('clochette')}
        />
      </label>
    </div>
  );
}

function GroupsPanel({ state }: { state: AppState }) {
  const groups = allGroups(state);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [fresh, setFresh] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const commit = (g: string) => {
    const name = drafts[g];
    if (name !== undefined && name.trim() && name.trim() !== g) update((s) => renameGroup(s, g, name, Date.now()));
    setDrafts((d) => {
      const next = { ...d };
      delete next[g];
      return next;
    });
  };
  return (
    <div className="col">
      {groups.map((g) => {
        const n = state.tasks.filter((t) => t.group === g).length;
        return (
          <div className="col tight" key={g}>
            <div className="roomedit">
              <input
                className="input"
                aria-label={'Nom du groupe ' + g}
                value={drafts[g] ?? g}
                onChange={(e) => setDrafts((d) => ({ ...d, [g]: e.target.value }))}
                onBlur={() => commit(g)}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              />
              <span className="sub nowrap">{n} tâche{n > 1 ? 's' : ''}</span>
              <button type="button" className="sq" aria-label={'Supprimer le groupe ' + g} onClick={() => (n ? setConfirm(g) : update((s) => deleteGroup(s, g, Date.now())))}>
                <Icon name="close" size={14} />
              </button>
            </div>
            {confirm === g ? (
              <div className="confirm-row">
                <span className="sub grow">Ses {n} tâche{n > 1 ? 's' : ''} resteront, sans groupe.</span>
                <button type="button" className="btn small danger" onClick={() => { update((s) => deleteGroup(s, g, Date.now())); setConfirm(null); }}>Supprimer</button>
                <button type="button" className="btn small" onClick={() => setConfirm(null)}>Annuler</button>
              </div>
            ) : null}
          </div>
        );
      })}
      <form className="roomedit" onSubmit={(e) => { e.preventDefault(); update((s) => addGroup(s, fresh)); setFresh(''); }}>
        <input className="input" aria-label="Nouveau groupe" placeholder="Nouveau groupe" value={fresh} onChange={(e) => setFresh(e.target.value)} />
        <button type="submit" className="sq" aria-label="Ajouter le groupe">+</button>
      </form>
      <span className="hint">Renommer un groupe avec le nom d'un autre les fusionne.</span>
    </div>
  );
}

function RulesPanel({ state }: { state: AppState }) {
  const max = state.rules?.maxPerDay ?? null;
  return (
    <div className="card col">
      <span>Maximum de tâches par jour et par personne</span>
      <div className="spread wrap">
        <div className="stepper">
          <button type="button" className="sq" aria-label="Moins" onClick={() => update((s) => setMaxPerDay(s, max === null ? 6 : max <= 1 ? 1 : max - 1))}>-</button>
          <span className="px stepper-value">{max === null ? 'Aucun' : max}</span>
          <button type="button" className="sq" aria-label="Plus" onClick={() => update((s) => setMaxPerDay(s, max === null ? 3 : max + 1))}>+</button>
        </div>
        {max !== null ? <button type="button" className="btn small" onClick={() => update((s) => setMaxPerDay(s, null))}>Sans limite</button> : null}
      </div>
      <span className="hint">Les tâches à heure fixe ne comptent pas. Au-delà, la tâche passe à l'autre s'il a de la place, sinon elle est reportée au lendemain.</span>
    </div>
  );
}

/* ---------- Synchronisation ---------- */

function SyncPanel({ state }: { state: AppState }) {
  const st = useSyncStatus();
  const [mail, setMail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<string>) => {
    setBusy(true);
    setMessage('');
    setMessage(await fn());
    setBusy(false);
  };

  if (st.phase === 'off') {
    return <p className="sub">La synchronisation n'est pas activée dans cette version : les données restent sur cet appareil.</p>;
  }

  if (st.phase === 'signed-out') {
    const run = (mode: 'in' | 'up') => {
      if (!mail.trim() || !password) {
        setMessage("Renseignez l'e-mail et le mot de passe.");
        return;
      }
      void act(async () => {
        if (mode === 'in') return signIn(mail, password);
        const res = await signUp(mail, password);
        return res.error || (res.confirm ? 'Un e-mail de confirmation vient de partir. Cliquez sur son lien, puis connectez-vous ici.' : '');
      });
    };
    return (
      <form className="col" onSubmit={(e) => { e.preventDefault(); run('in'); }}>
        <span className="sub">Chacun son compte. Le premier crée le foyer, le second le rejoint avec un code.</span>
        <Field label="E-mail">
          <input className="input" type="email" autoComplete="username" value={mail} onChange={(e) => setMail(e.target.value)} />
        </Field>
        <Field label="Mot de passe" hint="6 caractères au moins.">
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="grid2">
          <button type="submit" className="btn primary" disabled={busy}>Se connecter</button>
          <button type="button" className="btn" disabled={busy} onClick={() => run('up')}>Créer mon compte</button>
        </div>
        {message ? <p className="note" role="status">{message}</p> : null}
      </form>
    );
  }

  const account = (
    <div className="spread wrap">
      <span className="sub">Connecté : {st.email}</span>
      <button type="button" className="btn small" onClick={() => void signOut()}>Se déconnecter</button>
    </div>
  );

  if (st.phase === 'loading') {
    return <div className="col">{account}<span className="sub">Chargement du foyer...</span></div>;
  }

  if (st.phase === 'no-household') {
    return (
      <div className="col">
        {account}
        <div className="card col">
          <b>Créer le foyer</b>
          <span className="sub">Vous recevrez un code à donner à l'autre. Qui êtes-vous dans l'app ?</span>
          <div className="grid2">
            {state.people.map((p) => (
              <button key={p.id} type="button" className="btn" disabled={busy} onClick={() => void act(() => startHousehold(p.id))}>
                <Avatar person={p} size={24} />
                <span>Je suis {p.name}</span>
              </button>
            ))}
          </div>
        </div>
        <form className="card col" onSubmit={(e) => { e.preventDefault(); if (code.trim()) void act(() => enterHousehold(code)); }}>
          <b>Rejoindre un foyer</b>
          <span className="sub">Avec le code reçu de l'autre.</span>
          <div className="roomedit">
            <input className="input code" aria-label="Code du foyer" placeholder="ABCD-EFGH" autoCapitalize="characters" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
            <button type="submit" className="btn primary" disabled={busy || !code.trim()}>Rejoindre</button>
          </div>
        </form>
        {message ? <p className="note" role="status">{message}</p> : null}
      </div>
    );
  }

  const me = st.me ? personOf(state, st.me) : null;
  const other = st.me ? personOf(state, st.me === 'p1' ? 'p2' : 'p1') : null;
  const prettyCode = st.inviteCode ? st.inviteCode.slice(0, 4) + '-' + st.inviteCode.slice(4) : '';

  if (st.phase === 'choose') {
    return (
      <div className="col">
        {account}
        <p className="note warn">Ce foyer contient déjà des données, et cet appareil aussi. Lesquelles garder ? Les autres seront remplacées.</p>
        <div className="grid2">
          <button type="button" className="btn" onClick={() => chooseData('remote')}>Celles du foyer</button>
          <button type="button" className="btn" onClick={() => chooseData('local')}>Celles de cet appareil</button>
        </div>
      </div>
    );
  }

  const waiting = st.pending > 0 ? `${st.pending} modification${st.pending > 1 ? 's' : ''} en attente` : '';
  const time = st.lastSync ? new Date(st.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
  let text = 'À jour' + (time ? `, dernière synchronisation à ${time}.` : '.');
  let color = 'var(--ok)';
  if (st.phase === 'syncing') {
    text = 'Synchronisation en cours...';
    color = 'var(--muted)';
  } else if (st.phase === 'offline') {
    text = 'Hors ligne' + (waiting ? ` : ${waiting}, envoi au retour du réseau.` : '.');
    color = 'var(--todo)';
  } else if (st.phase === 'error') {
    text = `La synchronisation a échoué${waiting ? ` (${waiting})` : ''}. Nouvel essai automatique dans quelques instants.`;
    color = 'var(--urgent)';
  }
  return (
    <div className="col">
      {account}
      {me ? (
        <span className="with-icon"><Avatar person={me} size={22} />Vous êtes {me.name} dans l'app.</span>
      ) : null}
      {!st.complete && prettyCode ? (
        <div className="card col invite">
          <span className="sub">Code à donner à {other?.name ?? "l'autre"} pour rejoindre le foyer :</span>
          <span className="px invite-code">{prettyCode}</span>
          <span className="hint">Il ne sert qu'une fois : le foyer est complet dès que le second compte l'a rejoint.</span>
        </div>
      ) : null}
      <b style={{ color, fontSize: 13 }} role="status">{text}</b>
      {st.phase === 'error' && st.error ? <span className="hint">Détail : {st.error}</span> : null}
      <button type="button" className="btn" onClick={syncNow}>Synchroniser</button>
    </div>
  );
}

/* ---------- Réglages ---------- */

export function SettingsSheet({ state, today, close }: { state: AppState; today: ISODate; close: () => void }) {
  const me = useSyncStatus().me;
  const [newRoom, setNewRoom] = useState('');
  const [message, setMessage] = useState('');
  const [confirm, setConfirm] = useState<'' | 'empty' | 'seed'>('');
  const fileRef = useRef<HTMLInputElement>(null);

  const exportData = () => {
    try {
      const blob = new Blob([JSON.stringify(getState(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `menage-sauvegarde-${today}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setMessage('Sauvegarde exportée.');
    } catch {
      setMessage("L'export n'est pas possible dans ce contexte.");
    }
  };
  const importData = async (file: File | undefined) => {
    if (!file) return;
    const s = parseBackup(await file.text());
    if (!s) {
      setMessage("Ce fichier n'est pas une sauvegarde de l'app.");
      return;
    }
    replaceState(s);
    setMessage('Sauvegarde importée.');
  };
  const reset = (kind: 'empty' | 'seed') => {
    const fresh = kind === 'seed' ? seedState(today) : { ...emptyState(today), rooms: state.rooms };
    replaceState({ ...fresh, people: state.people });
    setConfirm('');
    setMessage(kind === 'seed' ? "L'exemple de départ est rechargé." : 'Tâches et historique effacés.');
  };

  return (
    <Sheet title="Réglages" onClose={close}>
      {!isStorageOk() ? <p className="note warn">Ce navigateur ne permet pas d'enregistrer les données : elles seront perdues à la fermeture.</p> : null}

      <h3>Synchronisation</h3>
      <SyncPanel state={state} />

      <h3>Vous deux</h3>
      {state.people.map((p) => me && p.id !== me ? (
        <div className="card col" key={p.id}>
          <div className="personrow">
            <Avatar person={p} size={48} label={'Avatar de ' + p.name} />
            <span className="px">{p.name}</span>
          </div>
          <span className="readonly-note">Son prénom, son chat et son son se changent depuis son propre compte.</span>
        </div>
      ) : (
        <div className="card col" key={p.id}>
          <div className="personrow">
            <Avatar person={p} size={48} label={'Avatar de ' + p.name} />
            <input className="input" aria-label="Prénom" value={p.name} onChange={(e) => update((s) => setPerson(s, p.id, { name: e.target.value }))} />
          </div>
          <span className="field-label">Pelage</span>
          <div className="avatar-grid" role="group" aria-label={'Pelage du chat de ' + p.name}>
            {COAT_IDS.map((c) => (
              <button key={c} type="button" className={'avatar-opt' + (p.fur === c ? ' on' : '')} aria-pressed={p.fur === c} aria-label={COATS[c].label} title={COATS[c].label} onClick={() => update((s) => setPerson(s, p.id, { fur: c }))}>
                <Cat fur={c} acc={p.acc} size={40} />
              </button>
            ))}
          </div>
          <span className="field-label">Accessoire</span>
          <div className="avatar-grid" role="group" aria-label={'Accessoire du chat de ' + p.name}>
            {ACCESSORY_IDS.map((a) => {
              const on = (p.acc ?? 'aucun') === a;
              return (
                <button key={a} type="button" className={'avatar-opt' + (on ? ' on' : '')} aria-pressed={on} aria-label={ACCESSORIES[a].label} title={ACCESSORIES[a].label} onClick={() => update((s) => setPerson(s, p.id, { acc: a }))}>
                  <Cat fur={p.fur} acc={a} size={40} />
                </button>
              );
            })}
          </div>
          <span className="hint">{COATS[p.fur]?.label ?? ''}{p.acc && p.acc !== 'aucun' ? ', ' + ACCESSORIES[p.acc].label.toLowerCase() : ''}</span>
          <PhotoPicker person={p} />
          <span className="field-label">Son quand {p.name} valide une tâche</span>
          <div className="choice" role="group" aria-label={'Son de ' + p.name}>
            {SOUNDS.map((snd) => {
              const on = (p.sound ?? 'grelot') === snd.id;
              return (
                <button key={snd.id} type="button" className={'pill' + (on ? ' on' : '')} aria-pressed={on} onClick={() => { update((s) => setPerson(s, p.id, { sound: snd.id })); playSound(snd.id, true); }}>
                  {snd.label}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <SoundPrefsPanel />

      <h3>Règles de répartition</h3>
      <RulesPanel state={state} />

      <h3>Groupes</h3>
      <GroupsPanel state={state} />

      <h3>Pièces</h3>
      <div className="col">
        {state.rooms.map((r) => {
          const used = state.tasks.some((t) => t.roomId === r.id);
          return (
            <div className="roomedit" key={r.id}>
              <input className="input" aria-label="Nom de la pièce" value={r.name} onChange={(e) => update((s) => renameRoom(s, r.id, e.target.value))} />
              <button type="button" className="sq" disabled={used} aria-label={'Supprimer ' + r.name} title={used ? 'Cette pièce a encore des tâches' : 'Supprimer'} onClick={() => update((s) => deleteRoom(s, r.id))}>
                <Icon name="close" size={14} />
              </button>
            </div>
          );
        })}
        <div className="roomedit">
          <input className="input" aria-label="Nouvelle pièce" placeholder="Nouvelle pièce" value={newRoom} onChange={(e) => setNewRoom(e.target.value)} />
          <button type="button" className="sq" aria-label="Ajouter la pièce" onClick={() => { update((s) => addRoom(s, newRoom)); setNewRoom(''); }}>+</button>
        </div>
        <span className="hint">Une pièce se supprime une fois qu'elle n'a plus de tâche.</span>
      </div>

      <h3>Sauvegarde</h3>
      <div className="grid2">
        <button type="button" className="btn" onClick={exportData}>Exporter</button>
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>Importer</button>
      </div>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { void importData(e.target.files?.[0]); e.target.value = ''; }} />
      {confirm === '' ? (
        <div className="grid2">
          <button type="button" className="btn" onClick={() => setConfirm('seed')}>Recharger l'exemple</button>
          <button type="button" className="btn" onClick={() => setConfirm('empty')}>Tout effacer</button>
        </div>
      ) : (
        <div className="col">
          <span className="sub">
            {confirm === 'seed' ? "Remplacer les tâches et l'historique par l'exemple de départ ?" : "Effacer toutes les tâches et tout l'historique ?"} Les prénoms sont conservés.
          </span>
          <div className="grid2">
            <button type="button" className="btn danger" onClick={() => reset(confirm)}>Confirmer</button>
            <button type="button" className="btn" onClick={() => setConfirm('')}>Annuler</button>
          </div>
        </div>
      )}
      {message ? <p className="note" role="status">{message}</p> : null}
    </Sheet>
  );
}
