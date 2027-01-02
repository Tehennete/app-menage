import { exportBackup } from './Backup';
import { RecurringPanel, RulePanel } from './Share';
import { type HeadBadge, saveHeadBadge, useHeadBadge } from './headBadge';
import { requestTour } from './tour';
import { NewsList } from './UpdateBar';
import { NOTES } from './news';
import { SeasonSettings } from './SeasonUI';
import { useRef, useState } from 'react';
import { itemSortOf, setFavCount, setItemSort } from '../engine/catalog';
import { pricesOn, setPricesOn } from '../engine/prices';
import { CURRENCIES, setHomeCurrency } from '../engine/finance';
import type { AppState, Assign, Cycle, HomeKind, ISODate, Person, PersonId, Task, AwayMode } from '../engine/types';
import { AWAY_LABELS, guessAway } from '../engine/awayMode';
import { COEFS, GLOBAL_NAME, lastDone, isGrace, addableTasks, autoCovers, catchUp, coversOf, isPriorityRoom, twinsOf, HARDNESS_NAMES, type LogIndex, STARTUP_MINUTES, afterOf, chainDue, cycleLabel, cycleShort, dayPlan, followWhen, followsTask, everyWords, gauge, isAbsent, lastEntry, monthsLabel, needsAllBefore, neverOf, swapFor, taskNames, taskWeight, weight } from '../engine/engine';
import {
  HOME_KINDS, type TaskInput, addOneOffDone, startOneOffChrono, chronoOf, isImportFile, mergeImport, addPerson, addRoom, addTask, checkTask, setEntryMinutes, deleteRoom, deleteTask, removeEntry, removePerson, setHome, setupState,
  skipTask, addGroup, allGroups, cancelSwap, deleteGroup, proposeSwap, takeTask, renameGroup, renameRoom, setMaxPerDay, setSpread, setKeepLate, uid, setPerson, startChrono, stopChrono, updateTask, pullTask, unpullTask,
} from '../engine/actions';
import { DAY_LETTERS, DAY_NAMES, addDays, diffDays, formatLong, formatRelative, formatShort } from '../engine/dates';
import { isStorageOk, parseBackup, replaceState, setDeviceMe, update, useNow, useStoreInfo } from '../store';
import {
  AnimalAvatar, Avatar, Bar, Choice, Field, HardnessPicker, PickOrAdd, peopleOf, namesOf, LEVEL_COLOR, LEVEL_LABEL, type Modal, type SettingsTab, Sheet, useLeave, WhoButtons, chronoMinutes, formatClock, formatTime, personOf, pts,
} from './common';
import { ACCESSORIES, ACCESSORY_IDS, COATS, COAT_IDS, Cat, Icon, coatLabel } from './sprites';
import { SOUNDS, type SoundPrefs, loadPrefs, playSound, savePrefs } from './sounds';
import { useMe, useSyncStatus } from '../sync/manager';
import { HouseholdsPanel } from './Account';
import { NotificationsPanel } from './Reminders';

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

/** Une durée qu'on peut aussi taper : les boutons vont de 5 en 5, le champ prend la valeur exacte. */
function MinutesField({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  const set = (v: number) => { const m = Math.min(480, Math.max(1, v)); setText(String(m)); onChange(m); };
  return (
    <div className="stepper">
      <button type="button" className="sq" aria-label="Réduire la durée" onClick={() => set(value > 5 ? Math.ceil(value / 5) * 5 - 5 : value - 1)}>-</button>
      <input
        className="input stepper-input px"
        inputMode="numeric"
        aria-label="Temps passé, en minutes"
        value={text}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, '').slice(0, 3);
          setText(t);
          if (Number(t) > 0) onChange(Math.min(480, Number(t)));
        }}
        onBlur={() => setText(String(value))}
      />
      <span className="px">min</span>
      <button type="button" className="sq" aria-label="Augmenter la durée" onClick={() => set(value >= 5 ? Math.floor(value / 5) * 5 + 5 : value + 1)}>+</button>
    </div>
  );
}

const assignLabel = (state: AppState, a: Assign): string =>
  a.kind === 'fixed' ? 'Toujours ' + personOf(state, a.person).name : a.kind === 'alternate' ? 'En alternance' : a.kind === 'same' ? 'La personne qui a fait la tâche d’avant' : 'Automatique, selon la charge de chacun';

/** Réglages : ce que les dernières versions ont apporté (la version installée). */
function NewsPanel() {
  const [open, setOpen] = useState(false);
  if (!NOTES.length) return null;
  const days = [...new Set(NOTES.map((r) => r.date))];
  return (
    <>
      <button type="button" className="btn with-icon center" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="heart" size={16} /> Nouveautés de l'app
      </button>
      {open
        ? days.map((d) => (
            <div key={d} className="col tight">
              <span className="newsdate">{formatLong(d)}</span>
              <NewsList releases={NOTES.filter((r) => r.date === d)} />
            </div>
          ))
        : null}
    </>
  );
}

/* ---------- Fiche d'une tâche ---------- */

export function TaskSheet({ state, today, idx, id, open, close }: {
  state: AppState; today: ISODate; idx: LogIndex; id: string; open: (m: Modal) => void; close: () => void;
}) {
  const task = state.tasks.find((t) => t.id === id);
  const chrono = chronoOf(state, id);
  const now = useNow(!!chrono);
  if (!task) return null;
  const todays = state.log.filter((e) => e.taskId === id && e.date === today);
  const entry = todays.find((e) => !e.coveredBy) ?? todays[0] ?? null;
  const since = lastEntry(idx, id, today);
  const last = since?.skip ? lastDone(idx, id, today) : since;
  const g = gauge(task, since ? since.date : null, today, state);
  const room = task.roomId ? state.rooms.find((r) => r.id === task.roomId)?.name ?? 'Pièce supprimée' : GLOBAL_NAME;
  const covered = coversOf(state, task).map((c) => state.tasks.find((t) => t.id === c)?.name).filter(Boolean);

  const check = (by: PersonId[]) => {
    const minutes = chrono ? chronoMinutes(chrono.startedAt, Date.now()) : null;
    update((s) => checkTask(s, id, by, today, Date.now(), minutes));
    playSound(personOf(state, by[0]).sound ?? 'grelot');
    close();
  };
  // Échange : seulement pour une tâche prévue aujourd'hui et pas encore faite
  const me = useMe();
  const plan = entry ? null : dayPlan(state, today, idx);
  const row = plan?.rows.find((r) => r.task.id === id) ?? null;
  // Pas dans la journée : on peut l'y ajouter (et la remettre à plus tard)
  const canSkip = !!plan && (!!row || [...plan.spread, ...plan.postponed].some((t) => t.id === id));
  const waits = !!plan && !row && addableTasks(state, plan, today, idx).some((x) => x.task.id === id);
  const swap = row ? swapFor(state, id, today) : null;
  // À la suite d'une autre tâche : quand elle est (ou sera) à faire ; et les tâches qui suivent celle-ci
  const chain = chainDue(task, idx, today);
  const followers = state.tasks.filter((t) => t.cycle.kind === 'after' && t.cycle.task === id);
  // Condition « Seulement après » : les tâches à faire d'abord
  const befores = afterOf(task, state.tasks).map((b) => state.tasks.find((t) => t.id === b)!);
  let dueText = 'Non planifiée';
  if (task.cycle.kind === 'after') {
    const beforeId = task.cycle.task;
    const before = state.tasks.find((t) => t.id === beforeId)?.name ?? 'la tâche d’avant';
    if (!chain) dueText = `Quand « ${before} » aura été faite`;
    else {
      const n = diffDays(catchUp(state, chain.due, today), today);
      const hour = chain.time ? formatTime(chain.time) : null;
      dueText = n === 0 ? `Aujourd'hui${hour ? ', à partir de ' + hour : ''}` : n < 0 ? `En retard de ${-n} j` : n === 1 ? `Demain${hour ? ' à ' + hour : ''}` : `Dans ${n} jours, le ${formatShort(chain.due)}`;
    }
  }
  if (g) {
    const n = diffDays(g.due, today);
    dueText = n === 0 ? "Aujourd'hui" : n < 0 ? (isGrace(task.cycle, -n) ? `Prévue il y a ${-n} j, rien ne presse` : `En retard de ${-n} j`) : n === 1 ? 'Demain' : `Dans ${n} jours, le ${formatShort(g.due)}`;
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
        <div><span className="muted">Cycle : </span>{cycleLabel(task.cycle, state.tasks)}{task.months?.length && task.months.length < 12 ? `, ${monthsLabel(task.months)}` : ''}</div>
        {followers.length ? <div><span className="muted">Ensuite : </span>{followers.map((t) => `${t.name} (${followWhen(t.cycle)})`).join(', ')}</div> : null}
        <div>
          <span className="muted">Dernière fois : </span>
          {last ? `${formatRelative(last.date, today)}${formatRelative(last.date, today) === formatShort(last.date) ? '' : ', le ' + formatShort(last.date)}${last.by.length ? ', par ' + namesOf(state, last.by) : last.imported ? ' (ancienne app)' : ''}` : 'jamais faite'}
        </div>
        {task.animals?.length ? (
          <div className="with-icon">
            <span className="muted">Pour : </span>
            {task.animals.map((aid) => state.animals.find((a) => a.id === aid)).filter((a) => !!a).map((a) => (
              <button key={a.id} type="button" className="linkbtn with-icon" onClick={() => open({ kind: 'animal', id: a.id })}>
                <AnimalAvatar animal={a} size={20} />{a.name}
              </button>
            ))}
          </div>
        ) : null}
        <div><span className="muted">Prochaine fois : </span>{dueText}</div>
        <div><span className="muted">Attribution : </span>{assignLabel(state, task.assign)}</div>
        {covered.length ? <div><span className="muted">Remplace : </span>{covered.join(', ')} ({task.resetCovers === false ? 'sautées le même jour' : 'remises à zéro quand elle est faite'})</div> : null}
        {neverOf(task).length ? <div><span className="muted">Jamais pour : </span>{namesOf(state, neverOf(task))}</div> : null}
        {befores.length ? <div><span className="muted">Seulement après : </span>{taskNames(befores, needsAllBefore(task, state.tasks))}{befores.length > 1 ? (needsAllBefore(task, state.tasks) ? ' (toutes)' : " (l'une suffit)") : ''}</div> : null}
        {task.measures.length ? <div><span className="muted">Dernières mesures : </span>{task.measures.join(', ')} min</div> : null}
      </div>

      <div className="card col">
        <div className="spread">
          <span>Chrono</span>
          <span className="px mid accent">{chrono ? formatClock(now - chrono.startedAt) : '00:00'}</span>
        </div>
        {chrono ? (
          <>
            <span className="sub" role="status">
              Pour l'instant : <b>{weight(chronoMinutes(chrono.startedAt, now), task.hardness)} pts</b> (prévu {taskWeight(task)}). Les points suivent le temps passé.
            </span>
            <span className="sub">Cochez la tâche ci-dessous pour arrêter le chrono et enregistrer la durée.</span>
            <button type="button" className="btn" onClick={() => update((s) => stopChrono(s, chrono.id))}>Annuler le chrono</button>
          </>
        ) : (
          <button type="button" className="btn ok" onClick={() => update((s) => startChrono(s, id, Date.now()))}>Lancer le chrono</button>
        )}
      </div>

      {entry?.skip ? (
        <div className="col">
          <span className="sub">Pas besoin cette fois : elle repart pour un tour.</span>
          <button type="button" className="btn" onClick={() => update((s) => removeEntry(s, entry.id))}>Annuler, elle est à faire</button>
        </div>
      ) : entry ? (
        <div className="col">
          <span className="sub">
            Faite aujourd'hui par {entry.by.map((p) => personOf(state, p).name).join(' et ')}.
            {entry.minutes && entry.est !== undefined ? ` ${entry.typed ? `En ${entry.minutes} min` : `${entry.minutes} min au chrono`} : ${pts(entry.points)} pts${entry.est !== entry.points ? ` au lieu de ${pts(entry.est)}` : ''}.` : ''}
          </span>
          <button type="button" className="btn" onClick={() => { update((s) => removeEntry(s, entry.id)); close(); }}>Décocher</button>
        </div>
      ) : (
        <Field label="Marquer comme faite par">
          <WhoButtons state={state} onPick={check} />
        </Field>
      )}
      {canSkip ? (
        <button
          type="button"
          className="btn"
          onClick={() => {
            const also = plan!.skipped.filter((x) => x.by.id === id).map((x) => x.task.id);
            update((s) => skipTask(s, id, also, today, Date.now()));
            close();
          }}
        >
          Pas besoin cette fois
        </button>
      ) : null}
      <button type="button" className="btn with-icon center" onClick={() => open({ kind: 'when', id })}>
        <Icon name="week" size={16} /> Faite un autre jour…
      </button>
      {waits ? (
        <button type="button" className="btn" onClick={() => { update((s) => pullTask(s, id, today, me ?? null, Date.now())); close(); }}>
          + Ajouter à aujourd'hui
        </button>
      ) : null}
      {row?.pulled && !row.done ? (
        <button type="button" className="btn" onClick={() => { update((s) => unpullTask(s, id, Date.now())); close(); }}>
          Remettre à plus tard
        </button>
      ) : null}

      {row && !row.done ? (
        swap && swap.status === 'pending' ? (
          <div className="card col">
            <span className="sub">Proposée à {personOf(state, swap.to).name} aujourd'hui, en attente de réponse.</span>
            <button type="button" className="btn" onClick={() => update((s) => cancelSwap(s, swap.id))}>Annuler la proposition</button>
          </div>
        ) : swap && swap.status === 'accepted' && me && swap.to === me ? (
          // Je l'ai récupérée (ou acceptée) : je peux la rendre
          <div className="card col">
            <span className="sub">Prise à la place de {personOf(state, swap.from).name} aujourd'hui.</span>
            <button type="button" className="btn" onClick={() => update((s) => cancelSwap(s, swap.id))}>La rendre à {personOf(state, swap.from).name}</button>
          </div>
        ) : me && row.assigned !== me ? (
          // La tâche de quelqu'un d'autre : je la prends, tout simplement
          <button type="button" className="btn" onClick={() => { update((s) => takeTask(s, id, today, row.assigned, me, Date.now())); close(); }}>
            Récupérer la tâche
          </button>
        ) : (
          <SwapPicker state={state} today={today} from={row.assigned} onPick={(to) => { update((s) => proposeSwap(s, id, today, row.assigned, to, Date.now())); close(); }} />
        )
      ) : null}
      {row && swap?.status === 'declined' ? <span className="hint">{personOf(state, swap.to).name} n'a pas pu la prendre aujourd'hui.</span> : null}

      <button type="button" className="btn" onClick={() => open({ kind: 'edit', id })}>Modifier la tâche</button>
    </Sheet>
  );
}

/* ---------- Faite un autre jour ---------- */

/** Jusqu'où on peut remonter pour noter une tâche oubliée. */
const WHEN_MAX_DAYS = 60;

/** « Quand l'avez-vous faite ? » : noter une tâche faite hier, avant-hier ou un autre jour. */
export function WhenSheet({ state, today, id, close }: { state: AppState; today: ISODate; id: string; close: () => void }) {
  const task = state.tasks.find((t) => t.id === id);
  const doneOn = (d: ISODate) => state.log.some((e) => e.taskId === id && e.date === d && !e.coveredBy && !e.skip);
  const quick: { date: ISODate; label: string }[] = [
    { date: addDays(today, -1), label: 'Hier' },
    { date: addDays(today, -2), label: 'Avant-hier' },
    { date: today, label: "Aujourd'hui" },
  ];
  // Par défaut : hier (c'est pour ça qu'on ouvre ce menu), sauf s'il est déjà noté
  const [date, setDate] = useState<ISODate>(() => quick.find((q) => !doneOn(q.date))?.date ?? addDays(today, -1));
  if (!task) return null;
  const min = addDays(today, -WHEN_MAX_DAYS);
  const already = doneOn(date);
  const day = formatLong(date).replace(/^./, (c) => c.toLowerCase());
  const check = (by: PersonId[]) => {
    const chrono = chronoOf(state, id);
    const minutes = chrono && date === today ? chronoMinutes(chrono.startedAt, Date.now()) : null;
    update((s) => checkTask(s, id, by, date, Date.now(), minutes));
    playSound(personOf(state, by[0]).sound ?? 'grelot');
    close();
  };
  return (
    <Sheet title={`Quand avez-vous fait « ${task.name} » ?`} onClose={close}>
      <div className="grid3 whenchips" role="group" aria-label="Jour">
        {quick.map((q) => (
          <button key={q.date} type="button" className={'btn whenchip' + (q.date === date ? ' on' : '')} aria-pressed={q.date === date} onClick={() => setDate(q.date)}>
            <span className="px">{q.label}</span>
            <span className="sub">{doneOn(q.date) ? 'déjà notée' : formatShort(q.date)}</span>
          </button>
        ))}
      </div>
      <label className="field">
        <span className="with-icon"><Icon name="week" size={16} /> Un autre jour</span>
        <input className="input" type="date" aria-label="Date" min={min} max={today} value={date} onChange={(e) => e.target.value && e.target.value <= today && e.target.value >= min && setDate(e.target.value as ISODate)} />
      </label>
      <span className="hint" role="status">
        {already ? `Déjà notée le ${day} : vous pouvez l'ajouter une seconde fois si elle a été faite deux fois.` : `Elle comptera pour le ${day}${date === today ? '' : ', avec ses points ce jour-là'}.`}
      </span>
      <Field label="Faite par">
        <WhoButtons state={state} onPick={check} />
      </Field>
    </Sheet>
  );
}

/**
 * Le temps d'une tâche, ouvert par le chronomètre de sa ligne : lancer un chrono, ou dire combien de temps elle a
 * pris (on ne l'a pas chronométrée, mais elle a duré bien plus que prévu). Les points suivent la durée.
 */
export function TimeSheet({ state, today, idx, id, close }: { state: AppState; today: ISODate; idx: LogIndex; id: string; close: () => void }) {
  const task = state.tasks.find((t) => t.id === id);
  const me = useMe();
  const chrono = chronoOf(state, id);
  const now = useNow(!!chrono);
  // Déjà cochée aujourd'hui : on corrige le temps de cette fois-là
  const entry = [...state.log].reverse().find((e) => e.taskId === id && e.date === today && !e.coveredBy && !e.skip) ?? null;
  const [minutes, setMinutes] = useState<number>(entry?.minutes ?? task?.minutes ?? 10);
  if (!task) return null;
  // Comme en cochant : avec un compte c'est moi, sinon la personne prévue
  const doer = me ?? dayPlan(state, today, idx).rows.find((r) => r.task.id === id)?.assigned ?? peopleOf(state)[0]?.id;
  const planned = entry?.est ?? (entry && !entry.minutes ? entry.points : taskWeight(task));
  const after = weight(minutes, task.hardness);
  const finish = (m: number, typed = false) => {
    if (!doer) return;
    update((s) => checkTask(s, id, [doer], today, Date.now(), m, typed));
    playSound(personOf(state, doer).sound ?? 'grelot');
    close();
  };
  const running = chrono ? chronoMinutes(chrono.startedAt, now) : 0;
  return (
    <Sheet title={`Le temps de « ${task.name} »`} onClose={close}>
      <span className="sub">
        Prévu : {task.minutes} min, soit {taskWeight(task)} pts. Les points suivent le temps réellement passé, et l'estimation s'ajuste pour la prochaine fois.
      </span>
      {entry ? (
        <span className="sub" role="status">
          Cochée aujourd'hui{entry.minutes ? (entry.typed ? `, en ${entry.minutes} min` : `, ${entry.minutes} min au chrono`) : ', sans temps noté'} : {pts(entry.points)} pts.
        </span>
      ) : (
        <div className="card col">
          <div className="spread">
            <span className="with-icon"><Icon name="chrono" size={16} /> Chrono</span>
            <span className="px mid accent">{chrono ? formatClock(now - chrono.startedAt) : '00:00'}</span>
          </div>
          {chrono ? (
            <>
              <span className="sub" role="status">
                Pour l'instant : <b>{weight(running, task.hardness)} pts</b> (prévu {taskWeight(task)}).
              </span>
              <button type="button" className="btn ok" onClick={() => finish(running)}>Terminé : {running} min</button>
              <button type="button" className="btn" onClick={() => update((s) => stopChrono(s, chrono.id))}>Annuler le chrono</button>
            </>
          ) : (
            <>
              <span className="sub">Lancez-le en commençant, puis cochez la tâche : la durée mesurée est enregistrée.</span>
              <button type="button" className="btn ok" onClick={() => { update((s) => startChrono(s, id, Date.now())); close(); }}>Lancer le chrono</button>
            </>
          )}
        </div>
      )}
      <div className="card col">
        <span className="with-icon"><Icon name="today" size={16} /> {entry ? 'Le temps réellement passé' : 'Ou entrer le temps passé'}</span>
        {entry ? null : <span className="sub">Elle est déjà faite, sans chrono ? Dites combien de temps elle a pris.</span>}
        <MinutesField value={minutes} onChange={setMinutes} />
        <span className="sub" role="status">
          {minutes} min : <b>{after} pts</b>{after !== planned ? ` au lieu de ${pts(planned)}` : ', comme prévu'}.
        </span>
        {entry ? (
          <button type="button" className="btn ok" disabled={entry.minutes === minutes} onClick={() => { update((s) => setEntryMinutes(s, entry.id, minutes, Date.now())); close(); }}>
            Enregistrer {minutes} min
          </button>
        ) : (
          <button type="button" className="btn ok" onClick={() => finish(minutes, true)}>Faite en {minutes} min</button>
        )}
      </div>
    </Sheet>
  );
}

/** « Proposer à … » une de mes tâches : directement à l'autre en duo ; à plusieurs, on choisit ensuite à qui. */
function SwapPicker({ state, today, from, onPick }: { state: AppState; today: ISODate; from: PersonId; onPick: (to: PersonId) => void }) {
  const [choosing, setChoosing] = useState(false);
  const others = peopleOf(state).filter((p) => p.id !== from && !isAbsent(state, p.id, today));
  if (!others.length) return null;
  if (others.length === 1) {
    return <button type="button" className="btn" onClick={() => onPick(others[0].id)}>Proposer à {others[0].name} pour aujourd'hui</button>;
  }
  if (!choosing) {
    return <button type="button" className="btn" aria-expanded={false} onClick={() => setChoosing(true)}>Proposer à…</button>;
  }
  return (
    <Field label="À qui la proposer pour aujourd'hui ?">
      <div className="who">
        {others.map((p) => (
          <button key={p.id} type="button" className="btn" onClick={() => onPick(p.id)}>
            <Avatar person={p} size={22} />
            <span>{p.name}</span>
          </button>
        ))}
      </div>
    </Field>
  );
}

/* ---------- Création et modification d'une tâche ---------- */

type Unit = 'jour' | 'semaine' | 'mois';
type DelayUnit = 'min' | 'h' | 'j';
const DELAYS: { value: number; label: string }[] = [
  { value: 0, label: 'Juste après' }, { value: 30, label: '30 min' }, { value: 60, label: '1 h' }, { value: 90, label: '1 h 30' }, { value: 120, label: '2 h' }, { value: 1440, label: 'Le lendemain' },
];
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const MONTH_LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const MONTH_NAMES = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];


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
  const initialEvery = everyWords(c?.kind === 'interval' ? c.every : 7);
  const [everyN, setEveryN] = useState(initialEvery.unit === 'an' ? 12 : initialEvery.n);
  const [everyUnit, setEveryUnit] = useState<Unit>(initialEvery.unit === 'an' ? 'mois' : initialEvery.unit);
  const every = everyUnit === 'jour' ? everyN : everyUnit === 'semaine' ? everyN * 7 : Math.round(everyN * 30.4);
  const [months, setMonths] = useState<number[]>(existing?.months ?? []);
  const [date, setDate] = useState<ISODate>(c?.kind === 'once' ? c.date : today);
  // À la suite d'une autre tâche : laquelle, et après combien de temps
  const chainable = state.tasks.filter((t) => t.id !== id && !(id && followsTask(state.tasks, t, id)));
  const [chainTask, setChainTask] = useState<string>(c?.kind === 'after' ? c.task : '');
  const [delay, setDelay] = useState<number>(c?.kind === 'after' ? c.delay : 90);
  const delayUnit: DelayUnit = delay > 0 && delay % 1440 === 0 ? 'j' : delay >= 60 && delay % 60 === 0 ? 'h' : 'min';
  const delayN = delayUnit === 'j' ? delay / 1440 : delayUnit === 'h' ? delay / 60 : delay;
  const [startOn, setStartOn] = useState<ISODate>(existing?.startOn ?? today);
  const [time, setTime] = useState<string | null>(existing?.time ?? null);
  const [assign, setAssign] = useState<Assign>(existing?.assign ?? { kind: 'auto' });
  const [pickedCovers, setCovers] = useState<string[] | null>(null);
  const isPriority = isPriorityRoom(state, room);
  // Nouvelle tâche de la pièce prioritaire : elle prend d'office les mêmes tâches des autres pièces
  // Et pour les sols, d'office : l'aspirateur remplace le balai (sauf ce qu'on a décoché)
  const autos = autoCovers(state, { id: id ?? undefined, name, roomId: room, cycle: { kind } });
  const reach = (tid: string) => isPriority || state.tasks.find((t) => t.id === tid)?.roomId === room;
  const covers = pickedCovers ?? [...new Set([
    ...(existing ? existing.covers.filter(reach) : isPriority ? twinsOf(state, { name, group: group.trim(), roomId: room }) : []),
    ...autos.filter((a) => !existing?.uncovers?.includes(a)),
  ])];
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [never, setNever] = useState<PersonId[]>(existing ? neverOf(existing) : []);
  const people = peopleOf(state);
  const [after, setAfter] = useState<string[]>(existing ? afterOf(existing, state.tasks) : []);
  const [afterAll, setAfterAll] = useState<boolean>(!!existing?.afterAll);
  const [animals, setAnimals] = useState<string[]>(existing?.animals ?? []);
  const [away, setAway] = useState<AwayMode | null>(existing?.away ?? null);

  const groups = allGroups(state);
  const coverable = state.tasks.filter((t) => (isPriority || t.roomId === room) && t.id !== id && t.cycle.kind !== 'ondemand' && t.cycle.kind !== 'once');
  const [coversOpen, setCoversOpen] = useState(false);
  const [resetCovers, setResetCovers] = useState(existing?.resetCovers !== false);
  // Rangées par groupe : le balai de tout l'appartement remplace d'un geste celles du groupe « Sols »
  const coverGroups = [...groups, ''].map((g) => [g, coverable.filter((t) => (t.group || '') === g)] as const).filter(([, l]) => l.length);
  const assignValue = assign.kind === 'fixed' ? assign.person : assign.kind;
  const toggleDay = (d: number) => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b));
  const toggleCover = (tid: string) => setCovers(covers.includes(tid) ? covers.filter((x) => x !== tid) : [...covers, tid]);

  // Les options en plus sont repliées : on dit lesquels servent déjà pour cette tâche
  const advSet = [
    kind !== 'after' && time !== null ? 'heure fixe' : '',
    kind !== 'once' && kind !== 'ondemand' && months.length && months.length < 12 ? 'saison' : '',
    animals.length ? 'animaux' : '',
    never.length ? 'jamais pour' : '',
    away ? 'vacances' : '',
    kind !== 'after' && after.length ? (after.length > 1 ? 'conditions' : 'condition') : '',
  ].filter(Boolean);
  const advCount = advSet.length;
  const [advOpen, setAdvOpen] = useState(false);

  // Modifications non enregistrées : on propose d'enregistrer avant de quitter (retour, croix, fond)
  const snapshot = JSON.stringify({ name, room, group, minutes, hardness, kind, days, everyN, everyUnit, months, date, startOn, time, assign, covers, never, after, afterAll, animals, away, resetCovers, chainTask, delay });
  const initial = useRef(snapshot);
  const leave = useLeave(snapshot !== initial.current, () => persist(), { what: 'Vous avez modifié la tâche sans l’enregistrer.' });

  /** Le nom d'une tâche à faire d'abord, avec sa pièce quand plusieurs tâches portent ce nom. */
  const beforeLabel = (tid: string): string => {
    const t = state.tasks.find((x) => x.id === tid);
    if (!t) return 'Tâche supprimée';
    const twins = state.tasks.filter((x) => x.name === t.name).length > 1;
    return twins ? `${t.name} (${t.roomId ? state.rooms.find((r) => r.id === t.roomId)?.name ?? 'pièce supprimée' : GLOBAL_NAME})` : t.name;
  };

  const persist = () => {
    const chained = kind === 'after' && chainable.some((t) => t.id === chainTask);
    const cycle: Cycle =
      kind === 'weekdays' ? { kind, days } : kind === 'interval' ? { kind, every: Math.max(1, every) } : kind === 'once' ? { kind, date }
        : chained ? { kind: 'after', task: chainTask, delay: Math.max(0, Math.round(delay)) } : { kind: 'ondemand' };
    const input: TaskInput = {
      name, roomId: room, group: group.trim(), minutes, hardness, cycle,
      // Une suite n'a ni heure fixe ni condition en plus : c'est la tâche d'avant qui la déclenche.
      // Elle ne réclame que les fois à venir (pas celles d'avant sa création).
      time: chained ? null : time,
      assign: !chained && assign.kind === 'same' ? { kind: 'auto' } : assign,
      // Les choix d'une pièce qui n'est plus prioritaire sont gardés, sans effet
      covers: [...covers.filter((x) => reach(x) && !autos.includes(x)), ...(existing?.covers ?? []).filter((x) => !reach(x))],
      resetCovers: resetCovers ? null : false,
      uncovers: autos.some((a) => !covers.includes(a)) ? autos.filter((a) => !covers.includes(a)) : null,
      startOn: chained ? (existing?.cycle.kind === 'after' ? existing.startOn : today) : startOn,
      never: never.length ? never : null,
      // Une seule condition s'écrit comme avant (les appareils pas encore à jour la comprennent), plusieurs en liste
      after: chained || !after.length ? null : after.length === 1 ? after[0] : after,
      afterAll: !chained && after.length > 1 && afterAll ? true : null,
      months: months.length && months.length < 12 ? months : null,
      away,
      animals: animals.filter((a) => state.animals.some((x) => x.id === a)).length ? animals.filter((a) => state.animals.some((x) => x.id === a)) : null,
    };
    const now = Date.now();
    update((s) => (existing ? updateTask(s, existing.id, input, now) : addTask(s, input, now)));
  };
  // « À la suite » sans tâche d'avant : rien à enregistrer pour l'instant
  const needsBefore = kind === 'after' && !chainable.some((t) => t.id === chainTask);
  const save = () => {
    if (needsBefore) return;
    leave.release();
    persist();
    close();
  };

  return (
    <Sheet title={existing ? 'Modifier la tâche' : 'Nouvelle tâche'} onClose={close}>
      {leave.prompt}
      <Field label="Nom">
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Par exemple : passer l'aspirateur" />
      </Field>
      <div className="grid2 roomgroup">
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
      {(isPriority || autos.length || covers.length) && coverable.length ? (
        <Field label="Remplace ces tâches" hint="Le même jour, les tâches choisies ici sautent.">
          {covers.length && !coversOpen ? <span className="sub">{coverable.filter((t) => covers.includes(t.id)).map((t) => beforeLabel(t.id)).join(', ')}</span> : null}
          <button type="button" className="btn small" aria-expanded={coversOpen} onClick={() => setCoversOpen(!coversOpen)}>
            {coversOpen ? 'Refermer la liste' : covers.length ? `Changer (${covers.length} choisie${covers.length > 1 ? 's' : ''})` : 'Choisir les tâches'}
          </button>
          {coversOpen ? (
            <div className="checklist">
              {coverGroups.map(([g, list]) => {
                const full = list.every((t) => covers.includes(t.id));
                return (
                  <div key={g} className="covergroup" role="group" aria-label={g || 'Sans groupe'}>
                    <div className="spread">
                      <span className="field-label">{g || 'Sans groupe'}</span>
                      <button
                        type="button"
                        className="linkbtn"
                        aria-label={`${full ? 'Aucune' : 'Toutes'} : ${g || 'Sans groupe'}`}
                        onClick={() => setCovers(full ? covers.filter((c) => !list.some((t) => t.id === c)) : [...new Set([...covers, ...list.map((t) => t.id)])])}
                      >
                        {full ? 'Aucune' : 'Toutes'}
                      </button>
                    </div>
                    {list.map((t) => (
                      <label className="checkline" key={t.id}>
                        <input type="checkbox" checked={covers.includes(t.id)} onChange={() => toggleCover(t.id)} />
                        <span>{t.name} <span className="muted">({t.roomId ? state.rooms.find((r) => r.id === t.roomId)?.name : GLOBAL_NAME})</span></span>
                      </label>
                    ))}
                  </div>
                );
              })}
            </div>
          ) : null}
          {covers.length ? (
            <label className="checkline">
              <input type="checkbox" checked={resetCovers} onChange={(e) => setResetCovers(e.target.checked)} />
              <span>
                Les remettre à zéro quand celle-ci est faite
                <span className="sub freshday">{resetCovers ? 'Elles comptent comme faites : leur prochaine fois est recalculée à partir de ce jour.' : 'Elles sautent seulement ce jour-là et reviennent le lendemain si elles étaient dues.'}</span>
              </span>
            </label>
          ) : null}
        </Field>
      ) : null}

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
            ...(chainable.length ? [{ value: 'after' as CycleKind, label: 'À la suite' }] : []),
          ]}
        />
      </Field>
      {kind === 'after' ? (
        <>
          <Field label="À la suite de" hint="Elle apparaît à chaque fois que cette tâche est cochée, par exemple étendre le linge après avoir lancé la machine.">
            <select className="input" aria-label="À la suite de" value={chainTask} onChange={(e) => setChainTask(e.target.value)}>
              <option value="">Choisir une tâche…</option>
              {chainable.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
          <Field label="Combien de temps après">
            <div className="chips" role="group" aria-label="Délais courants">
              {DELAYS.map((d) => (
                <button key={d.value} type="button" className={'chip big' + (d.value === delay ? ' on' : '')} aria-pressed={d.value === delay} onClick={() => setDelay(d.value)}>{d.label}</button>
              ))}
            </div>
            <div className="spread wrap">
              <div className="stepper">
                <button type="button" className="sq" aria-label="Moins de délai" onClick={() => setDelay(Math.max(0, delay - (delayUnit === 'j' ? 1440 : delayUnit === 'h' ? 60 : delay > 60 ? 15 : 5)))}>-</button>
                <span className="px stepper-value">{delayN}</span>
                <button type="button" className="sq" aria-label="Plus de délai" onClick={() => setDelay(Math.min(30 * 1440, delay + (delayUnit === 'j' ? 1440 : delayUnit === 'h' ? 60 : delay >= 60 ? 15 : 5)))}>+</button>
              </div>
              <select className="input small unit" aria-label="Unité du délai" value={delayUnit} onChange={(e) => setDelay(Math.max(1, Math.round(delayN)) * (e.target.value === 'j' ? 1440 : e.target.value === 'h' ? 60 : 1))}>
                <option value="min">minutes</option>
                <option value="h">{delayN > 1 ? 'heures' : 'heure'}</option>
                <option value="j">{delayN > 1 ? 'jours' : 'jour'}</option>
              </select>
            </div>
            <span className="hint" role="status">
              {chainTask
                ? `${cap(cycleShort({ kind: 'after', task: chainTask, delay }, state.tasks))}.${delay > 0 && delay % 1440 !== 0 ? ' Elle s’affiche avec son heure. Si les rappels sont activés, un rappel part à ce moment-là, puis un second 30 minutes après si elle n’est pas cochée.' : delay > 0 ? ' Elle arrive dans la liste ce jour-là.' : ''}`
                : 'Choisissez d’abord la tâche d’avant.'}
            </span>
          </Field>
        </>
      ) : null}
      {kind === 'interval' ? (
        <Field label="Tous les" hint="Le compte repart du jour où la tâche a été faite.">
          <div className="spread wrap">
            <div className="stepper">
              <button type="button" className="sq" aria-label="Moins" onClick={() => setEveryN(Math.max(1, everyN - 1))}>-</button>
              <span className="px stepper-value">{everyN}</span>
              <button type="button" className="sq" aria-label="Plus" onClick={() => setEveryN(Math.min(everyUnit === 'jour' ? 365 : everyUnit === 'semaine' ? 52 : 24, everyN + 1))}>+</button>
            </div>
            <select className="input small unit" aria-label="Unité" value={everyUnit} onChange={(e) => setEveryUnit(e.target.value as Unit)}>
              <option value="jour">{everyN > 1 ? 'jours' : 'jour'}</option>
              <option value="semaine">{everyN > 1 ? 'semaines' : 'semaine'}</option>
              <option value="mois">mois</option>
            </select>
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
          <input className="input" type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value || today)} />
        </Field>
      ) : null}

      <Field label="Attribution" hint="Automatique : l'app répartit selon les points que chacun prend dans la semaine.">
        <Choice<string>
          label="Attribution"
          value={assignValue}
          onChange={(v) => setAssign(v === 'auto' ? { kind: 'auto' } : v === 'alternate' ? { kind: 'alternate' } : v === 'same' ? { kind: 'same' } : { kind: 'fixed', person: v })}
          options={[
            { value: 'auto', label: 'Automatique' },
            ...(kind === 'after' && people.length > 1 ? [{ value: 'same', label: 'Qui a fait la tâche d’avant' }] : []),
            ...(people.length > 1 ? [{ value: 'alternate', label: people.length > 2 ? 'Chacun son tour' : 'Alternance' }] : []),
            ...people.map((p) => ({ value: p.id, label: p.name })),
          ]}
        />
      </Field>

      <button type="button" className={'btn advtoggle' + (advOpen ? ' open' : '')} aria-expanded={advOpen} onClick={() => setAdvOpen(!advOpen)}>
        <Icon name="gear" size={20} />
        <span className="advtoggle-text">
          <span>{advOpen ? "Masquer les options" : "Plus d'options"}</span>
          <span className="advtoggle-sub">
            {advCount ? `Déjà réglé : ${advSet.join(', ')}` : `Heure fixe, saison, vacances, conditions, personnes exclues${state.animals.length ? ', animaux' : ''}`}
          </span>
        </span>
        <span aria-hidden="true">{advOpen ? '▾' : '▸'}</span>
      </button>
      {advOpen ? (
      <div className="col advanced">
      {kind === 'interval' || kind === 'weekdays' ? (
        <Field label="Première fois à partir du" hint="Sert tant que la tâche n'a jamais été cochée.">
          <input className="input" type="date" aria-label="Première fois à partir du" value={startOn} onChange={(e) => setStartOn(e.target.value || today)} />
        </Field>
      ) : null}

      {kind !== 'once' && kind !== 'ondemand' ? (
        <Field label="Saison" hint={months.length && months.length < 12 ? `Active ${monthsLabel(months)} ; en pause le reste de l'année.` : 'Toute l\'année. Choisissez des mois pour une tâche de saison (arrosage d\'été, par exemple).'}>
          <div className="months" role="group" aria-label="Mois actifs">
            {MONTH_LETTERS.map((l, i) => {
              const on = months.includes(i);
              return (
                <button key={i} type="button" className={'pill' + (on ? ' on' : '')} aria-pressed={on} aria-label={MONTH_NAMES[i]} onClick={() => setMonths(on ? months.filter((m) => m !== i) : [...months, i].sort((a, b) => a - b))}>
                  {l}
                </button>
              );
            })}
          </div>
        </Field>
      ) : null}

      {state.animals.length ? (
        <Field label="Pour" hint="La tâche apparaîtra dans la fiche de ces animaux.">
          <div className="choice" role="group" aria-label="Animaux concernés">
            {state.animals.map((a) => {
              const on = animals.includes(a.id);
              return (
                <button key={a.id} type="button" className={'pill with-icon' + (on ? ' on' : '')} aria-pressed={on} onClick={() => setAnimals(on ? animals.filter((x) => x !== a.id) : [...animals, a.id])}>
                  <AnimalAvatar animal={a} size={22} />{a.name}
                </button>
              );
            })}
          </div>
        </Field>
      ) : null}

      {kind === 'after' ? null : (
      <Field label="Heure fixe" hint="Par exemple pour nourrir les chats. Les tâches à heure fixe passent en premier.">
        <div className="timerow">
          <label className="checkline">
            <input type="checkbox" checked={time !== null} onChange={(e) => setTime(e.target.checked ? '08:00' : null)} />
            <span>À heure fixe</span>
          </label>
          {time !== null ? <input className="input" type="time" aria-label="Heure" value={time} onChange={(e) => setTime(e.target.value || '08:00')} /> : null}
        </div>
      </Field>
      )}

      {kind === 'interval' || kind === 'weekdays' ? (
        <Field label="Quand tout le foyer est en vacances">
          <select className="input" aria-label="Quand tout le foyer est en vacances" value={away ?? ''} onChange={(e) => setAway((e.target.value || null) as AwayMode | null)}>
            <option value="">Automatique : {AWAY_LABELS[guessAway({ ...(existing ?? ({} as Task)), name, group, animals, cycle: kind === 'interval' ? { kind, every } : { kind, days } })].toLowerCase()}</option>
            {(Object.keys(AWAY_LABELS) as AwayMode[]).map((m) => <option key={m} value={m}>{AWAY_LABELS[m]}</option>)}
          </select>
        </Field>
      ) : null}

      {people.length > 1 ? (
        <Field label="Jamais pour" hint="Même en automatique, à tour de rôle ou pendant une absence, elle ira à quelqu'un d'autre.">
          <div className="choice" role="group" aria-label="Jamais pour">
            {people.map((p) => {
              const on = never.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={'pill' + (on ? ' on' : '')}
                  aria-pressed={on}
                  disabled={!on && never.length >= people.length - 1}
                  onClick={() => setNever(on ? never.filter((x) => x !== p.id) : [...never, p.id])}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
        </Field>
      ) : null}
      {kind === 'after' ? null : (
      <Field label="Seulement après" hint="Elle n'apparaît qu'une fois une autre tâche faite, par exemple le sol après le balai ou l'aspirateur. Vous pouvez en choisir plusieurs.">
        {after.length ? (
          <div className="choice" role="group" aria-label="Tâches à faire d'abord">
            {after.map((a) => (
              <button key={a} type="button" className="pill on" aria-label={`Retirer ${beforeLabel(a)}`} onClick={() => setAfter(after.filter((x) => x !== a))}>
                {beforeLabel(a)} ✕
              </button>
            ))}
          </div>
        ) : null}
        <select className="input" aria-label="Seulement après" value="" onChange={(e) => e.target.value && setAfter([...after, e.target.value])}>
          <option value="">{after.length ? '+ Ajouter une autre tâche' : 'Aucune condition'}</option>
          {state.tasks.filter((t) => t.id !== id && !after.includes(t.id) && !afterOf(t).includes(id ?? '')).map((t) => <option key={t.id} value={t.id}>{beforeLabel(t.id)}</option>)}
        </select>
        {after.length > 1 ? (
          <Choice
            label="Combien faut-il en avoir fait"
            value={afterAll ? 'all' : 'any'}
            options={[{ value: 'any', label: "L'une d'elles suffit" }, { value: 'all', label: 'Toutes' }]}
            onChange={(v) => setAfterAll(v === 'all')}
          />
        ) : null}
        {after.length > 1 ? (
          <span className="hint" role="status">
            {`Après ${taskNames(after.map((a) => state.tasks.find((t) => t.id === a)!), afterAll)}.`}
          </span>
        ) : null}
      </Field>
      )}

      </div>
      ) : null}

      {needsBefore ? <p className="note" role="status">Choisissez la tâche d’avant (dans « À la suite de ») pour enregistrer.</p> : null}
      <button type="button" className="btn primary" onClick={save} disabled={needsBefore}>Enregistrer</button>
      {existing ? (
        confirmDelete ? (
          <button type="button" className="btn danger" onClick={() => { leave.release(); update((s) => deleteTask(s, existing.id)); close(); }}>Confirmer la suppression</button>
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
  const [mode, setMode] = useState<'done' | 'chrono' | 'plan'>('done');
  const [date, setDate] = useState<ISODate>(today);
  const me = useMe();

  const recordDone = (by: PersonId[]) => {
    update((s) => addOneOffDone(s, { name, minutes, hardness, roomId: room }, by, today, Date.now()));
    playSound(personOf(state, by[0]).sound ?? 'grelot');
  };
  const recordPlan = () => {
    const input: TaskInput = {
      name: name.trim() || 'Tâche ponctuelle', roomId: room, group: 'Ponctuel', minutes, hardness,
      cycle: { kind: 'once', date }, time: null, assign: { kind: 'auto' }, covers: [], startOn: date,
    };
    update((s) => addTask(s, input, Date.now()));
  };
  const recordChrono = () => update((s) => startOneOffChrono(s, { name, roomId: room, hardness }, Date.now()));
  // Quitter après avoir commencé à remplir : on propose d'enregistrer, selon le choix fait
  const snap = JSON.stringify({ name, room, minutes, hardness, date });
  const first = useRef(snap);
  const leave = useLeave(snap !== first.current, () => (mode === 'plan' ? recordPlan() : mode === 'chrono' ? recordChrono() : recordDone([me!])), {
    what: mode === 'plan' ? 'La tâche ponctuelle n’est pas encore ajoutée au planning.' : mode === 'chrono' ? 'Le chrono n’est pas encore lancé.' : 'La tâche ponctuelle n’est pas encore enregistrée.',
    canSave: mode !== 'done' || !!me,
  });
  const done = (by: PersonId[]) => {
    leave.release();
    recordDone(by);
    close();
  };
  const plan = () => {
    leave.release();
    recordPlan();
    close();
  };

  return (
    <Sheet title="Tâche ponctuelle" onClose={close}>
      {leave.prompt}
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
      <Choice<'done' | 'chrono' | 'plan'>
        label="Déjà faite, à chronométrer ou à prévoir"
        value={mode}
        onChange={setMode}
        options={[{ value: 'done', label: 'Déjà faite' }, { value: 'chrono', label: 'Chrono' }, { value: 'plan', label: 'À prévoir' }]}
      />
      {mode !== 'chrono' ? <Field label="Durée"><Minutes value={minutes} onChange={setMinutes} /></Field> : null}
      <Field label="Pénibilité" hint={HARDNESS_NAMES[hardness - 1]}>
        <HardnessPicker value={hardness} onChange={setHardness} />
      </Field>
      {mode !== 'chrono' ? <WeightCard minutes={minutes} hardness={hardness} /> : null}
      {mode === 'chrono' ? (
        <>
          <span className="hint">
            Lancez le chrono, faites la tâche, puis « Terminé » sur Aujourd'hui : la durée mesurée est enregistrée.
            {state.chronos.length ? ` ${state.chronos.length} autre${state.chronos.length > 1 ? 's' : ''} chrono${state.chronos.length > 1 ? 's' : ''} déjà en cours, ils continuent.` : ''}
          </span>
          <button type="button" className="btn ok" onClick={() => { leave.release(); recordChrono(); close(); }}>Lancer le chrono</button>
        </>
      ) : mode === 'done' ? (
        <Field label="Faite par" hint="Les points sont crédités tout de suite, et la répartition des jours suivants en tient compte.">
          <WhoButtons state={state} onPick={done} />
        </Field>
      ) : (
        <>
          <Field label="Pour le" hint="Elle apparaîtra ce jour-là, attribuée automatiquement.">
            <input className="input" type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value || today)} />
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

export function PhotoPicker({ photo, onChange, what = 'le chat' }: { photo: string | null | undefined; onChange: (photo: string | null) => void; what?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      onChange(await pixelPhoto(file));
    } catch {
      setError("Cette image n'a pas pu être lue.");
    }
  };
  return (
    <div className="col tight">
      <div className="grid2">
        <button type="button" className="btn small" onClick={() => cam.current?.click()}>Prendre une photo</button>
        <button type="button" className="btn small" onClick={() => ref.current?.click()}>{photo ? 'Autre de la galerie' : 'Depuis la galerie'}</button>
        {photo ? (
          <button type="button" className="btn small" onClick={() => onChange(null)}>Revenir au dessin</button>
        ) : null}
      </div>
      <span className="hint">{photo ? `La photo remplace ${what}, en petits pixels.` : `En option : une photo, réduite en petits pixels, à la place ${what === 'le chat' ? 'du chat' : 'du dessin'}.`}</span>
      {error ? <span className="hint" style={{ color: 'var(--urgent)' }}>{error}</span> : null}
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden aria-label="Prendre une photo" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

/** Le signe posé sur le chat en haut de chaque page (le bouton des réglages). */
function HeadBadgePanel() {
  const badge = useHeadBadge();
  return (
    <div className="card col tight">
      <Choice<HeadBadge>
        label="Bouton des réglages sur cet appareil"
        value={badge}
        onChange={saveHeadBadge}
        options={[{ value: 'bulle', label: 'Bulle' }, { value: 'engrenage', label: 'Engrenage' }]}
      />
      <span className="hint">Le signe posé sur le chat en haut de chaque page : une bulle de pensée ou un petit engrenage doré.</span>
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
      <span className="hint">Les tâches à heure fixe ne comptent pas. Au-delà, la tâche passe {peopleOf(state).length > 2 ? "à quelqu'un qui a encore de la place" : "à l'autre s'il a de la place"}, sinon elle est reportée au lendemain.</span>
      <label className="checkline">
        <input type="checkbox" checked={state.rules?.spread !== false} onChange={(e) => update((s) => setSpread(s, e.target.checked))} />
        <span>Étaler le retard</span>
      </label>
      <span className="hint">
        Quand des tâches en retard s'accumulent, chacun ne reçoit que ce qui tient dans ses points du jour. Le reste attend les jours suivants, en commençant par celles qui ont le plus de retard pour leur rythme. Celles prévues pour aujourd'hui restent toujours.
      </span>
      <label className="checkline">
        <input type="checkbox" checked={state.rules?.keepLate !== false} onChange={(e) => update((s) => setKeepLate(s, e.target.checked))} />
        <span>Une tâche pas faite reste à la même personne</span>
      </label>
      <span className="hint">
        Si une tâche prévue pour quelqu'un n'est pas faite dans la journée, elle reste dans sa liste les jours suivants au lieu d'être redistribuée. Elle ne change de main que pendant une absence, ou si quelqu'un d'autre la récupère.
      </span>
    </div>
  );
}

/* ---------- Réglages ---------- */

/** Carte d'une personne : son pseudo, son chat ou sa photo, son son. */
function PersonCard({ p, editable, removable, nameEditable = editable }: { p: Person; editable: boolean; removable: boolean; nameEditable?: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const removeRow = removable ? (
    confirm ? (
      <div className="confirm-row">
        <span className="sub grow">{p.name} quitte le foyer ? Son historique reste.</span>
        <button type="button" className="btn small danger" onClick={() => update((s) => removePerson(s, p.id, Date.now()))}>Confirmer</button>
        <button type="button" className="btn small" onClick={() => setConfirm(false)}>Annuler</button>
      </div>
    ) : (
      <button type="button" className="linkbtn" onClick={() => setConfirm(true)}>Retirer {p.name} du foyer</button>
    )
  ) : null;
  if (!editable) {
    return (
      <div className="card col">
        <div className="personrow">
          <Avatar person={p} size={48} label={'Avatar de ' + p.name} />
          {nameEditable ? (
            <input className="input" aria-label={'Pseudo de ' + p.name} value={p.name} onChange={(e) => update((s) => setPerson(s, p.id, { name: e.target.value }))} />
          ) : (
            <span className="px">{p.name}</span>
          )}
        </div>
        <span className="readonly-note">Son chat, sa photo et son son se règlent depuis son appareil, dans Réglages › Moi.</span>
        {removeRow}
      </div>
    );
  }
  return (
    <div className="card col">
      <div className="personrow">
        <Avatar person={p} size={48} label={'Avatar de ' + p.name} />
        <input className="input" aria-label={'Pseudo de ' + p.name} value={p.name} onChange={(e) => update((s) => setPerson(s, p.id, { name: e.target.value }))} />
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
      <span className="hint">{coatLabel(p.fur)}{p.acc && p.acc !== 'aucun' ? ', ' + ACCESSORIES[p.acc].label.toLowerCase() : ''}</span>
      <PhotoPicker photo={p.photo} onChange={(photo) => update((s) => setPerson(s, p.id, { photo }))} />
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
      {removeRow}
    </div>
  );
}

export function SettingsSheet({ state, today, tab: initialTab, open, close }: { state: AppState; today: ISODate; tab?: SettingsTab; open: (m: Modal) => void; close: () => void }) {
  const [tab, setTab] = useState<SettingsTab>(initialTab ?? 'moi');
  const st = useSyncStatus();
  const me = useMe();
  const { scope } = useStoreInfo();
  const online = !!st.current;
  const claimed = st.current?.claimed ?? [];
  const people = peopleOf(state);
  const [newRoom, setNewRoom] = useState('');
  const [newPerson, setNewPerson] = useState('');
  const [message, setMessage] = useState('');
  const [confirm, setConfirm] = useState<'' | 'empty' | 'seed'>('');
  const fileRef = useRef<HTMLInputElement>(null);

  const exportData = () => setMessage(exportBackup(today) ? 'Sauvegarde exportée.' : "L'export n'est pas possible dans ce contexte.");

  const importData = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* pas du JSON */
    }
    if (isImportFile(json)) {
      const f = json;
      update((s) => mergeImport(s, f, Date.now()));
      setMessage(`${f.tasks.length} tâches et ${f.rooms.length} pièces importées. Les personnes, avatars et historique sont gardés.`);
      return;
    }
    const s = parseBackup(text);
    if (!s) {
      setMessage("Ce fichier n'est ni une sauvegarde de l'app, ni un fichier d'import.");
      return;
    }
    replaceState(s);
    setMessage('Sauvegarde importée.');
  };
  const reset = (kind: 'empty' | 'seed') => {
    const example = setupState(today, { kind: state.home.kind, name: state.home.name, people: people.map((p) => p.name), pets: [], examples: true });
    const cleared = { ...state, tasks: kind === 'seed' ? example.tasks : [], rooms: kind === 'seed' ? example.rooms : state.rooms, log: [], swaps: [], absences: [], chronos: [] };
    replaceState(cleared);
    setConfirm('');
    setMessage(kind === 'seed' ? "L'exemple de départ est rechargé." : 'Tâches et historique effacés.');
  };

  // Son apparence, on ne la change que pour soi (sur un appareil partagé sans « moi », pour tout le monde)
  const canStyle = (p: Person) => (me ? p.id === me : !online);
  const mine = me ? people.filter((p) => p.id === me) : [];
  const others = people.filter((p) => !mine.includes(p));
  const tabs: { id: SettingsTab; label: string }[] = [
    { id: 'moi', label: 'Moi' },
    { id: 'foyer', label: 'Foyer' },
    { id: 'menage', label: 'Ménage' },
    { id: 'courses', label: 'Courses' },
    { id: 'finances', label: 'Finances' },
    { id: 'notifs', label: 'Notifications' },
  ];

  return (
    <Sheet title="Réglages" onClose={close}>
      {!isStorageOk() ? <p className="note warn">Ce navigateur ne permet pas d'enregistrer les données : elles seront perdues à la fermeture.</p> : null}
      <div className="grid3 settingstabs" role="tablist" aria-label="Rubriques des réglages">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={'pill tab small' + (tab === t.id ? ' on' : '')} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>

      {tab === 'moi' ? (
        <>
          {!online && people.length > 1 ? (
            <Field label="Qui utilise cet appareil ?" hint="Ses tâches cochées seront à son nom, c'est lui qui dit merci, et il règle ici son chat et son son.">
              <select className="input" aria-label="Qui utilise cet appareil" value={me ?? ''} onChange={(e) => setDeviceMe(e.target.value || null, scope)}>
                <option value="">Personne en particulier</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          ) : null}
          {mine.map((p) => <PersonCard key={p.id} p={p} editable removable={false} />)}
          {!mine.length && !online && people.length > 1 ? <span className="hint">Choisissez qui vous êtes pour régler votre chat. Sans choix, l'apparence de chacun reste réglable sur cet appareil, dans Foyer.</span> : null}
          <h3>Cet appareil</h3>
          <SoundPrefsPanel />
          <HeadBadgePanel />
          <button type="button" className="btn with-icon center" onClick={() => { close(); requestTour(); }}>
            <Icon name="paw" size={16} /> Revoir la visite guidée
          </button>
          <NewsPanel />
          <SeasonSettings today={today} onArena={close} />
        </>
      ) : null}

      {tab === 'foyer' ? (
        <>
          <h3>Compte et foyers</h3>
          <HouseholdsPanel state={state} onNewHome={() => open({ kind: 'newHome' })} />

          <h3>Le foyer</h3>
          <div className="card col">
            <Field label="Nom">
              <input className="input" aria-label="Nom du foyer" value={state.home.name} onChange={(e) => update((s) => setHome(s, { name: e.target.value }))} />
            </Field>
            <Choice<HomeKind>
              label="Type de foyer"
              value={state.home.kind}
              onChange={(kind) => update((s) => setHome(s, { kind }))}
              options={HOME_KINDS.map((k) => ({ value: k.id, label: k.label }))}
            />
          </div>

          <h3>{people.length === 1 ? 'Vous' : 'Les personnes'}</h3>
          {mine.length ? <span className="hint">Votre chat et votre son se règlent dans l'onglet Moi. Chacun règle les siens depuis son appareil.</span> : null}
          {others.map((p) => {
            const hasAccount = claimed.includes(p.id);
            return (
              <PersonCard
                key={p.id}
                p={p}
                editable={canStyle(p)}
                nameEditable={!hasAccount}
                removable={people.length > 1 && !hasAccount && p.id !== me}
              />
            );
          })}
          <form className="roomedit" onSubmit={(e) => { e.preventDefault(); update((s) => addPerson(s, newPerson, uid(), today)); setNewPerson(''); }}>
            <input className="input" aria-label="Nouvelle personne" placeholder="Pseudo d’une nouvelle personne" value={newPerson} onChange={(e) => setNewPerson(e.target.value)} />
            <button type="submit" className="sq" aria-label="Ajouter la personne">+</button>
          </form>
          {online ? <span className="hint">Une personne ajoutée ici peut ensuite rejoindre le foyer avec le code, ou rester sans compte.</span> : null}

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
                {confirm === 'seed' ? "Remplacer les tâches et l'historique par l'exemple de départ ?" : "Effacer toutes les tâches et tout l'historique ?"} Les personnes sont conservées.
              </span>
              <div className="grid2">
                <button type="button" className="btn danger" onClick={() => reset(confirm)}>Confirmer</button>
                <button type="button" className="btn" onClick={() => setConfirm('')}>Annuler</button>
              </div>
            </div>
          )}
          {message ? <p className="note" role="status">{message}</p> : null}
        </>
      ) : null}

      {tab === 'menage' ? (
        <>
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
        </>
      ) : null}

      {tab === 'courses' ? <ShopSettings state={state} /> : null}

      {tab === 'notifs' ? <NotificationsPanel state={state} /> : null}

      {tab === 'finances' ? (
        <>
        <h3>Répartition des dépenses</h3>
        <RulePanel state={state} open={open} />
        <h3>Dépenses récurrentes</h3>
        <RecurringPanel state={state} open={open} />
        <h3>Devise et étiquettes</h3>
        <div className="card col">
          <Field label="Devise du foyer" hint="Les comptes sont faits dans cette devise. Une dépense dans une autre devise est convertie au taux du jour.">
            <select className="input" aria-label="Devise du foyer" value={state.finance.currency} onChange={(e) => update((s) => setHomeCurrency(s, e.target.value))}>
              {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
            </select>
          </Field>
          <button type="button" className="btn small" onClick={() => open({ kind: 'tags', fromSettings: true })}>Gérer les étiquettes</button>
          <button type="button" className="btn small" onClick={() => open({ kind: 'tricount', fromSettings: true })}>Importer un Tricount</button>
        </div>
        </>
      ) : null}
    </Sheet>
  );
}

const FAV_COUNTS = [5, 10, 20, 30];

/** Les options des courses : prix, ordre des articles, favoris. */
function ShopSettings({ state }: { state: AppState }) {
  const custom = itemSortOf(state) === 'custom';
  return (
    <>
      <div className="card col tight">
        <label className="checkline">
          <input type="checkbox" checked={pricesOn(state)} onChange={(e) => update((s) => setPricesOn(s, e.target.checked))} />
          <span className="grow">Noter les prix des articles</span>
        </label>
        <span className="hint">
          {pricesOn(state)
            ? 'Tapez le prix payé des articles cochés dans le panier : il est ramené à la pièce (« x3 »), au kilo (« 500 g ») ou au litre (« 75 cl »). Un article acheté au poids passe tout seul au kilo ; on peut aussi le choisir dans le catalogue (« Modifier », touchez l’article). Le prix retenu est la médiane des derniers prix : un autre magasin ou une promo ne fausse pas l’estimation.'
            : 'Désactivé. En l’activant, on peut noter le prix des articles et voir une estimation de la liste et du panier.'}
        </span>
      </div>
      <div className="card col tight">
        <Choice<'alpha' | 'custom'>
          label="Ordre des articles dans les rayons"
          value={itemSortOf(state)}
          onChange={(v) => update((s) => setItemSort(s, v))}
          options={[{ value: 'alpha', label: 'Alphabétique' }, { value: 'custom', label: 'Personnalisé' }]}
        />
        <span className="hint">
          {custom
            ? 'Dans le catalogue, « Modifier » : les flèches ◀ ▶ de chaque article le déplacent dans son rayon. La liste de courses suit le même ordre.'
            : 'Les articles sont rangés de A à Z. Passez en « Personnalisé » pour choisir leur ordre.'}
        </span>
      </div>
      <div className="card col tight">
        <span className="field-label">Nombre de favoris dans le catalogue</span>
        <div className="favcount" role="group" aria-label="Nombre de favoris">
          {FAV_COUNTS.map((n) => (
            <button key={n} type="button" className={'chip' + (state.shopPrefs.favCount === n ? ' on' : '')} aria-pressed={state.shopPrefs.favCount === n} onClick={() => update((s) => setFavCount(s, n))}>{n}</button>
          ))}
        </div>
      </div>
    </>
  );
}
