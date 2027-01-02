import { BackupReminder } from './Backup';
import { IncomeReminderCard } from './Share';
import { Fragment, type ReactNode, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AppState, Chrono, ISODate, LogEntry, PersonId, Task } from '../engine/types';
import { type LogIndex, type NextStep, type PlanRow, absenceOn, awayUntil, dueWith, isGrace, lastEntry, lastDone, homeAway, isPriorityRoom, dayPlan, dayScores, followWhen, sinceLabel, taskCycleShort, taskNames, taskWeight, weight } from '../engine/engine';
import { beforeLeaving } from '../engine/holidays';
import { LateHelp } from './Late';
import { endHolidays, answerSwap, cancelSwap, checkTask, chronoOf, pullTask, removeEntry, finishOneOffChrono, stopChrono, thanksOf, toggleThanks } from '../engine/actions';
import { addDays, diffDays, formatLong, formatRelative, formatShort } from '../engine/dates';
import { update, useNow, useStoreInfo } from '../store';
import { Avatar, Cats, type Modal, chronoMinutes, clockOf, formatClock, formatTime, namesOf, peopleOf, personOf, pts, AnimalAvatar, HeadCat, WhoButtons, useLongPress } from './common';
import { Cat, Icon, TagIcon, furColor } from './sprites';
import { useMe } from '../sync/manager';
import { todayNotes } from '../engine/together';
import { chainRecipients } from '../notify/plan';
import { NoteCard } from './Together';
import { playSound } from './sounds';
import { dueText, reminderLabel, reminders } from '../engine/health';
import { KIND_ICON } from './Health';

interface Props {
  state: AppState;
  today: ISODate;
  idx: LogIndex;
  open: (m: Modal) => void;
}

const SEEN_KEY = 'menage.thanks-seen.v1';
const WHO_KEY = 'menage.filtre.qui';
const loadWho = (): Record<string, 'all' | PersonId> => {
  try {
    const v = JSON.parse(localStorage.getItem(WHO_KEY) ?? '{}') as unknown;
    return v && typeof v === 'object' ? (v as Record<string, PersonId>) : {};
  } catch {
    return {};
  }
};
const loadSeen = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
};

/** Petite fête quand on coche : les points et des cœurs s'envolent. */
function Burst({ points }: { points: number }) {
  return (
    <span className="burst" aria-hidden="true">
      <span className="burst-pts px">+{pts(points)}</span>
      <span className="burst-heart h1"><Icon name="heart" size={12} /></span>
      <span className="burst-heart h2"><Icon name="heart" size={9} /></span>
      <span className="burst-heart h3"><Icon name="heart" size={10} /></span>
    </span>
  );
}

/** Pluie de pattes et de cœurs quand toute la journée est faite. */
/** Le retard étalé sur les jours suivants, replié par défaut. */
/** Les tâches qui attendent un autre jour : on peut les lire, et en prendre une pour aujourd'hui. */
function WaitingNote({ lead, tasks, roomName, onPull }: { lead: string; tasks: Task[]; roomName: (id: string | null) => string; onPull: (t: Task) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="note waitnote">
      <p>
        {lead}{' '}
        <button type="button" className="linkbtn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Masquer' : tasks.length === 1 ? 'Voir laquelle' : 'Voir lesquelles'}</button>
      </p>
      {open ? (
        <ul className="waitlist">
          {tasks.map((t) => (
            <li key={t.id}>
              <span className="grow">{t.name} <span className="muted">· {roomName(t.roomId)}</span></span>
              <button type="button" className="btn small" aria-label={`Ajouter « ${t.name} » à aujourd'hui`} onClick={() => onPull(t)}>+ Aujourd'hui</button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function Rain() {
  const drops = useMemo(
    () => Array.from({ length: 22 }, (_, i) => ({ left: (i * 47) % 100, delay: (i % 7) * 0.12, heart: i % 3 === 0, size: 12 + (i % 4) * 3 })),
    [],
  );
  return (
    <div className="rain" aria-hidden="true">
      {drops.map((d, i) => (
        <span key={i} className={'drop' + (d.heart ? ' heart' : '')} style={{ left: d.left + '%', animationDelay: d.delay + 's' }}>
          <Icon name={d.heart ? 'heart' : 'paw'} size={d.size} />
        </span>
      ))}
    </div>
  );
}

export function Today({ state, today, idx, open }: Props) {
  const plan = useMemo(() => dayPlan(state, today, idx), [state, today, idx]);
  const chronos = state.chronos;
  // Une tâche « à la suite » attend son heure (étendre le linge 1 h 30 après la machine) : l'heure avance à l'écran
  const waiting = plan.rows.some((r) => !r.done && r.at !== null && r.task.cycle.kind === 'after');
  const now = useNow(chronos.length > 0 || waiting);
  const clockNow = clockOf(now);
  // Un petit soleil le jour, une lune le soir, à côté de la date
  const night = clockNow >= '19:00' || clockNow < '07:00';
  const me = useMe();
  const people = peopleOf(state);
  const roomName = (id: string | null) => (id ? state.rooms.find((r) => r.id === id)?.name ?? 'Pièce supprimée' : 'Global');

  /* Tâches de pièce sautées aujourd'hui, regroupées par tâche globale qui les remplace (une seule note par globale) */
  const skippedGroups = useMemo(() => {
    const groups = new Map<string, { by: Task; tasks: Task[] }>();
    for (const s of plan.skipped) {
      const g = groups.get(s.by.id);
      if (g) g.tasks.push(s.task);
      else groups.set(s.by.id, { by: s.by, tasks: [s.task] });
    }
    return [...groups.values()].map((g) => {
      // Même nom que la globale : la pièce suffit ; sinon « Nom (Pièce) »
      const same = g.tasks.every((t) => t.name === g.by.name);
      const parts = g.tasks.map((t) => (same ? roomName(t.roomId) : `« ${t.name} » (${roomName(t.roomId)})`));
      const list = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' et ' + parts[parts.length - 1] : parts[0];
      // Faite aujourd'hui : dire quand reviennent celles qu'elle a remises à zéro
      const done = state.log.some((e) => e.taskId === g.by.id && e.date === today && !e.skip);
      const back = g.tasks.map((t) => {
        const d = dueWith(state, t, lastEntry(idx, t.id, today)?.date ?? null, today);
        return `« ${t.name} »${same ? ` (${roomName(t.roomId)})` : ''}${d && d > today ? ` le ${formatShort(d)}` : ''}`;
      });
      return { by: g.by, same, list, done, back: back.join(', ') };
    });
  }, [plan.skipped, state, idx, today]);

  /* Filtres */
  // La personne choisie est retenue sur cet appareil, foyer par foyer ; pièce et groupe repartent à zéro
  const { scope } = useStoreInfo();
  const [picks, setPicks] = useState(loadWho);
  const who = state.people.some((p) => !p.left && p.id === picks[scope]) ? picks[scope] : 'all';
  const setWho = (v: 'all' | PersonId) => {
    const next = { ...picks, [scope]: v };
    setPicks(next);
    try {
      localStorage.setItem(WHO_KEY, JSON.stringify(next));
    } catch {
      /* rien */
    }
  };
  const [room, setRoom] = useState('all');
  const [group, setGroup] = useState('all');
  const groups = useMemo(() => [...new Set(state.tasks.map((t) => t.group).filter(Boolean))].sort(), [state.tasks]);
  const filtered = who !== 'all' || room !== 'all' || group !== 'all';
  const keep = (r: PlanRow) =>
    (who === 'all' || (r.done ? r.done.by.includes(who) : r.assigned === who)) &&
    (room === 'all' || (room === 'global' ? r.task.roomId === null : r.task.roomId === room)) &&
    (group === 'all' || r.task.group === group);
  // Ce qu'il a fait plus ce qui reste dans sa liste : tout coché, c'est 100 %
  const scores = useMemo(() => dayScores(state, plan, today), [state, plan, today]);

  /* Animations */
  const [recent, setRecent] = useState<Record<string, number>>({});
  // Une tâche qu'on vient de cocher reste un instant à sa place (le tampon, le chat qui saute) avant de descendre
  const [settling, setSettling] = useState<Record<string, true>>({});
  // Les tâches cochées descendent en bas de la liste, dans leur ordre ; celles qui restent gardent le leur
  const kept = plan.rows.filter(keep);
  const rows = [...kept.filter((r) => !r.done || settling[r.task.id]), ...kept.filter((r) => r.done && !settling[r.task.id])];
  const listRef = useRef<HTMLElement>(null);
  useSlide(listRef, rows.map((r) => r.task.id).join(' '));
  const [rain, setRain] = useState(false);
  const allDone = plan.rows.length > 0 && plan.rows.every((r) => r.done);
  const wasDone = useRef(allDone);
  useEffect(() => {
    if (allDone && !wasDone.current && Object.keys(recent).length) {
      setRain(true);
      setTimeout(() => playSound('clochette'), 350);
      const t = setTimeout(() => setRain(false), 2600);
      wasDone.current = allDone;
      return () => clearTimeout(t);
    }
    wasDone.current = allDone;
  }, [allDone, recent]);

  const toggle = (row: PlanRow) => {
    if (row.done) {
      const id = row.done.id;
      update((s) => removeEntry(s, id));
      return;
    }
    const running = chronoOf(state, row.task.id);
    const minutes = running ? chronoMinutes(running.startedAt, Date.now()) : null;
    // Avec un compte, cocher veut dire « je l'ai fait » ; sinon, c'est la personne prévue
    const doer = me ?? row.assigned;
    update((s) => checkTask(s, row.task.id, [doer], today, Date.now(), minutes));
    playSound(personOf(state, doer).sound ?? 'grelot');
    const id = row.task.id;
    // Avec un chrono, les points gagnés sont ceux du temps réellement passé
    const earned = minutes ? weight(minutes, row.task.hardness) : row.points;
    setRecent((r) => ({ ...r, [id]: earned }));
    setSettling((r) => ({ ...r, [id]: true }));
    setTimeout(() => setSettling((r) => {
      const next = { ...r };
      delete next[id];
      return next;
    }), 550);
    setTimeout(() => setRecent((r) => {
      const next = { ...r };
      delete next[id];
      return next;
    }), 1200);
  };

  /** Prendre pour aujourd'hui une tâche qui attendait : pour soi quand on a un compte, sinon pour la personne prévue. */
  const pull = (t: Task) => {
    update((s) => pullTask(s, t.id, today, me ?? null, Date.now()));
    playSound(personOf(state, me ?? people[0]?.id ?? '').sound ?? 'grelot');
  };

  const chip = (row: PlanRow): { text: string; color: string } => {
    if (row.done) return { text: row.done.coveredBy ? 'Fait avec le global' : 'Fait', color: 'var(--ok)' };
    // Un petit retard à l'échelle de son rythme : rien ne presse
    if (isGrace(row.task.cycle, row.late)) return { text: `À faire depuis ${row.late} j`, color: 'var(--todo)' };
    if (row.late > 0) return { text: (row.urgent ? 'Urgent' : 'En retard') + ` (${row.late} j)`, color: 'var(--urgent)' };
    if (row.task.time) return { text: formatTime(row.task.time), color: 'var(--muted)' };
    // À la suite d'une autre tâche : pas avant son heure, puis à faire
    if (row.at) return row.at > clockNow ? { text: 'Dès ' + formatTime(row.at), color: 'var(--muted)' } : { text: 'À faire depuis ' + formatTime(row.at), color: 'var(--todo)' };
    if (row.early) return { text: 'En avance', color: 'var(--muted)' };
    return { text: 'À faire', color: 'var(--todo)' };
  };

  /* Échanges proposés pour aujourd'hui */
  const swaps = state.swaps.filter((s) => s.date === today && s.status === 'pending');

  /* Rappels de santé des animaux : en retard, ou dans les 3 jours */
  const health = reminders(state, today).filter((r) => r.days <= 3);

  /* Absences en cours */
  /* Tout le monde est parti : une seule carte, pas une note par personne */
  const holidays = awayUntil(state, today);
  /* La veille du départ : les poubelles, les plantes */
  const tomorrowOff = !holidays && homeAway(state, addDays(today, 1));
  const eve = tomorrowOff ? beforeLeaving(state, today, idx).filter((t) => !plan.rows.some((r) => r.task.id === t.id)) : [];
  // De retour depuis peu : ce qui s'est accumulé n'est pas « en retard »
  const backLately = Array.from({ length: 14 }, (_, i) => addDays(today, -1 - i)).some((d) => homeAway(state, d));
  const away = holidays ? [] : people.map((p) => ({ p, a: absenceOn(state, p.id, today) })).filter((x) => x.a);

  // Les mots à montrer ici ; l'instant présent est relu à chaque affichage, c'est assez pour un délai en jours
  const notes = me ? todayNotes(state, me, Date.now()) : { received: [], sent: [] };

  /* Merci reçus depuis trois jours, pas encore vus sur cet appareil */
  const [seen, setSeen] = useState<string[]>(loadSeen);
  const thanks = me
    ? state.log.filter((e) => e.by.includes(me) && thanksOf(e).some((p) => p !== me) && e.date >= addDays(today, -3) && !seen.includes(e.id))
    : [];
  const thankers = [...new Set(thanks.flatMap((e) => thanksOf(e)).filter((p) => p !== me))];
  const dismissThanks = () => {
    const next = [...seen, ...thanks.map((e) => e.id)].slice(-200);
    setSeen(next);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    } catch {
      /* rien */
    }
  };

  /* Les suites à venir, rangées sous la tâche qui les déclenche : toute la chaîne se voit d'un coup */
  const nextBy = useMemo(() => {
    const m = new Map<string, NextStep[]>();
    for (const n of plan.next) m.set(n.after.id, [...(m.get(n.after.id) ?? []), n]);
    return m;
  }, [plan.next]);
  const inDays = (n: number) => (n <= 1 ? 'demain' : `dans ${n} jours`);
  const nextRows = (parent: string | null): ReactNode =>
    (parent ? nextBy.get(parent) ?? [] : []).map((n) => (
      <Fragment key={n.task.id}>
        <button type="button" data-slide={'suite:' + n.task.id} className={'nextstep' + (n.depth > 1 ? ' deep' : '')} onClick={() => open({ kind: 'task', id: n.task.id })}>
          <span className="nextstep-mark" aria-hidden="true"><Icon name="then" size={14} /></span>
          <span className="col tight grow">
            <span className="px nextstep-name">{n.task.name}</span>
            <span className="row-meta">
              <b className="tag">Ensuite</b>
              {n.due ? inDays(diffDays(n.due, today)) : followWhen(n.task.cycle)}, {roomName(n.task.roomId)}
            </span>
          </span>
          <span className="px nextstep-pts">{taskWeight(n.task)} pts</span>
        </button>
        {nextRows(n.task.id)}
      </Fragment>
    ));

  /** Le rappel d'une suite déclenchée qui attend son heure : à qui il partira, ou pourquoi il ne partira pas. */
  const reminderOf = (row: PlanRow): { text: string; on: boolean } | null => {
    if (row.done || !row.at || row.task.cycle.kind !== 'after' || row.at <= clockNow) return null;
    const reachable = chainRecipients(state, row).filter((p) => (personOf(state, p).pushDevices ?? []).length > 0);
    if (!reachable.length) return { text: 'Sans rappel : notifications non activées', on: false };
    const forOther = reachable.includes(row.assigned) ? '' : ` pour ${namesOf(state, reachable)}`;
    return { text: `Rappel à ${formatTime(row.at)}${forOther}`, on: true };
  };

  const nothing = plan.rows.length === 0 && plan.extras.length === 0 && plan.passed.length === 0;
  const [whenHint, setWhenHint] = useState(() => !readFlag(WHEN_HINT_KEY));

  return (
    <div className="screen">
      {rain ? <Rain /> : null}
      <header className="head">
        <div className="head-text">
          <span className={'sub with-icon daymark' + (night ? ' night' : '')}>
            <Icon name={night ? 'moon' : 'today'} size={12} /> {formatLong(today)} · {state.home.name}
          </span>
          <h1>Aujourd'hui</h1>
        </div>
        <HeadCat state={state} fur="gris" open={open} index={0} tab="menage" />
      </header>

      <BackupReminder state={state} today={today} />
      <IncomeReminderCard state={state} today={today} open={open} mine />

      {holidays ? (
        <section className="card col holidays" role="status">
          <div className="cat-scene">
            <Cats state={state} ids={people.slice(0, 4).map((p) => p.id)} size={36} />
            <div className="col tight grow">
              <span className="px">{people.length === 1 ? 'Vous êtes en vacances' : 'Tout le foyer est en vacances'}</span>
              <span className="sub">Jusqu'au {formatShort(holidays)}. Le ménage est en pause : ces jours-là ne comptent pas comme du retard, et les rappels de tâches se taisent.</span>
            </div>
          </div>
          <button type="button" className="btn" onClick={() => open({ kind: 'vacances', date: today })}>Animaux, visites et liste à envoyer</button>
          <button type="button" className="btn" onClick={() => update((s) => endHolidays(s, today))}>Reprendre le ménage aujourd'hui</button>
        </section>
      ) : null}

      {tomorrowOff ? (
        <section className="card col">
          <div className="spread">
            <span className="px">{people.length === 1 ? 'Vous partez demain' : 'Tout le monde part demain'}</span>
            <button type="button" className="btn small" onClick={() => open({ kind: 'vacances', date: addDays(today, 1) })}>Préparer</button>
          </div>
          {eve.length ? <WaitingNote lead={`Avant de partir : ${eve.length === 1 ? 'une tâche' : `${eve.length} tâches`} à ne pas oublier.`} tasks={eve} roomName={roomName} onPull={pull} /> : null}
        </section>
      ) : null}

      {holidays && nothing ? null : <section className="card sumgrid">
        {people.map((p) => {
          const { done, goal, extra, bonus } = scores[p.id] ?? { done: 0, goal: 0, extra: 0, bonus: 0 };
          return (
            <div className="sumrow" key={p.id}>
              <Avatar person={p} size={28} />
              <span className="px sum-name">{p.name}{p.id === me ? <span className="me-tag">vous</span> : null}</span>
              <ScoreBar done={done} goal={goal} extra={extra} bonus={bonus} color={furColor(p.fur)} />
              <span className="px sum-pts">
                {pts(done)} / {pts(goal)} pts
                {extra > 0 || bonus > 0 ? (
                  <span className="sum-extra">
                    {extra > 0 ? `+${pts(extra)} en plus` : ''}
                    {bonus > 0 ? <span className="sum-bonus">+{pts(bonus)} à faire</span> : null}
                  </span>
                ) : null}
              </span>
            </div>
          );
        })}
      </section>}

      {/* Les petits mots qui attendent d'être lus : ceux qu'on m'a laissés, puis les miens. Lus, ils s'enlèvent. */}
      {notes.received.length || notes.sent.length ? (
        <section className="col today-notes" aria-label="Petits mots">
          {notes.received.map((n) => (
            <div className="note-arrival" key={n.id}>
              <NoteCard state={state} note={n} me={me} onRead={() => undefined} />
            </div>
          ))}
          {notes.sent.map((n) => <NoteCard key={n.id} state={state} note={n} me={me} />)}
        </section>
      ) : null}

      {thanks.length ? (
        <section className="card thanks-card" role="status">
          <span className="thanks-who">
            <span className="wiggle"><Cats state={state} ids={thankers} size={30} /></span>
            <span className="heart-icon beat"><Icon name="heart" size={16} /></span>
          </span>
          <div className="col tight grow">
            <span className="px">{namesOf(state, thankers)} vous {thankers.length > 1 ? 'disent' : 'dit'} merci</span>
            <span className="sub">Pour : {[...new Set(thanks.map((e) => e.name))].join(', ')}</span>
          </div>
          <button type="button" className="sq small" aria-label="Masquer" onClick={dismissThanks}><Icon name="close" size={12} /></button>
        </section>
      ) : null}

      {health.length ? (
        <section className="card col tight healthcard">
          {health.map((r) => {
            const pet = state.animals.find((x) => x.id === r.entry.animal)!;
            return (
              <button key={r.entry.id} type="button" className="row reminder" onClick={() => open({ kind: 'animal', id: pet.id })}>
                <TagIcon icon={KIND_ICON[r.entry.kind].icon} color={KIND_ICON[r.entry.kind].color} size={20} />
                <span className="row-main">
                  <span>{reminderLabel(r.entry)} · {pet.name}</span>
                  <span className="sub" style={{ color: r.days <= 0 ? 'var(--urgent)' : 'var(--todo)' }}>{dueText(r.days)}</span>
                </span>
              </button>
            );
          })}
        </section>
      ) : null}

      {away.map(({ p, a }) => (
        <p className="note" key={p.id}>
          {p.name} n'est pas là jusqu'au {formatShort(a!.to)} : ses tâches passent {people.length === 2 ? 'à ' + people.find((x) => x.id !== p.id)!.name : 'aux autres'}.
        </p>
      ))}

      {swaps.map((sw) => {
        const task = state.tasks.find((t) => t.id === sw.taskId);
        if (!task) return null;
        const from = personOf(state, sw.from);
        const to = personOf(state, sw.to);
        const mine = me === sw.from;
        const forMe = me === sw.to;
        const canAnswer = !me || forMe;
        return (
          <section className="card swap-card" key={sw.id}>
            <div className="with-icon">
              <Avatar person={from} size={24} />
              <span className="grow">
                {mine ? `Proposé à ${to.name} : ` : `${from.name} ${forMe ? 'vous' : 'à ' + to.name} propose : `}
                <b>{task.name}</b>
              </span>
            </div>
            {mine ? (
              <div className="spread">
                <span className="sub">En attente de sa réponse.</span>
                <button type="button" className="btn small" onClick={() => update((s) => cancelSwap(s, sw.id))}>Annuler</button>
              </div>
            ) : !canAnswer ? (
              <span className="sub">En attente de la réponse de {to.name}.</span>
            ) : (
              <div className="grid2">
                <button type="button" className="btn ok" onClick={() => update((s) => answerSwap(s, sw.id, true, Date.now()))}>Je la prends</button>
                <button type="button" className="btn" onClick={() => update((s) => answerSwap(s, sw.id, false, Date.now()))}>Pas aujourd'hui</button>
              </div>
            )}
          </section>
        );
      })}

      {chronos.map((c) => {
        if (c.oneOff) return <OneOffChrono key={c.id} state={state} chrono={c} today={today} now={now} />;
        const task = state.tasks.find((t) => t.id === c.taskId);
        if (!task) return null;
        return (
          <section key={c.id} className="card chrono-banner">
            <button type="button" className="col tight grow plainbtn" onClick={() => open({ kind: 'task', id: task.id })}>
              <span className="sub">Chrono en cours</span>
              <span className="px">{task.name}</span>
            </button>
            <span className="col tight chrono-live">
              <span className="px chrono-time">{formatClock(now - c.startedAt)}</span>
              <span className="sub nowrap">≈ {weight(chronoMinutes(c.startedAt, now), task.hardness)} pts · prévu {taskWeight(task)}</span>
            </span>
            <button type="button" className="btn small" onClick={() => update((s) => stopChrono(s, c.id))}>Annuler</button>
          </section>
        );
      })}

      <section className="col" ref={listRef}>
        <div className="spread">
          {holidays && nothing ? null : <h2 className="paw-title">Tâches du jour</h2>}
          {filtered ? <button type="button" className="linkbtn" onClick={() => { setWho('all'); setRoom('all'); setGroup('all'); }}>Tout afficher</button> : null}
        </div>
        {plan.rows.length > 4 || filtered ? (
          <div className="filters">
            <select className="input small" aria-label="Filtrer par personne" value={who} onChange={(e) => setWho(e.target.value as 'all' | PersonId)}>
              <option value="all">Tous</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <select className="input small" aria-label="Filtrer par pièce" value={room} onChange={(e) => setRoom(e.target.value)}>
              <option value="all">Pièces</option>
              {state.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              <option value="global">Tout l'appartement</option>
            </select>
            <select className="input small" aria-label="Filtrer par groupe" value={group} onChange={(e) => setGroup(e.target.value)}>
              <option value="all">Groupes</option>
              {groups.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
        ) : null}
        {whenHint && plan.rows.some((r) => !r.done) ? (
          <div className="card hintcard" role="note">
            <Icon name="week" size={18} />
            <span className="sub grow">Une tâche faite hier ou avant ? Restez appuyé sur sa case pour choisir le jour.</span>
            <button type="button" className="sq small" aria-label="Compris" onClick={() => { seenWhenHint(); setWhenHint(false); }}><Icon name="close" size={12} /></button>
          </div>
        ) : null}
        {people.filter((p) => (plan.gained[p.id] ?? 0) >= 1).map((p) => {
          const added = plan.rows.filter((r) => r.bonus && r.assigned === p.id);
          return (
            <p className="note gained" role="status" key={p.id}>
              <b>{p.id === me ? 'Vous avez' : p.name + ' a'} gagné {pts(plan.gained[p.id])} pts</b> en allant plus vite que prévu.
              {added.length ? ` ${added.length === 1 ? `« ${added[0].task.name} » rejoint` : `${added.length} tâches rejoignent`} ${p.id === me ? 'votre' : 'sa'} journée.` : ''}
            </p>
          );
        })}
        {nothing && !holidays ? (
          <div className="card cat-scene">
            <Cat fur="gris" mood="sleep" size={56} />
            <span className="zz">z z z</span>
            <span className="sub grow">Rien de prévu aujourd'hui. Profitez-en, ou ajoutez une tâche depuis l'onglet Pièces.</span>
          </div>
        ) : null}
        {allDone && !filtered ? (
          <div className="card cat-scene done-card" role="status">
            <Cats state={state} ids={people.slice(0, 4).map((p) => p.id)} size={36} />
            <div className="col tight grow">
              <span className="px">Tout est fait pour aujourd'hui !</span>
              <span className="sub">{people.length === 1 ? 'Le chat est fier de vous.' : 'Les chats sont fiers de vous.'}</span>
            </div>
          </div>
        ) : null}
        {filtered && rows.length === 0 ? <p className="note">Aucune tâche du jour avec ces filtres.</p> : null}
        {rows.map((row) => {
          const c = chip(row);
          const doers = row.done ? row.done.by : [row.assigned];
          const burst = recent[row.task.id];
          const pending = state.swaps.some((s) => s.taskId === row.task.id && s.date === today && s.status === 'pending');
          const running = row.done ? null : chronos.find((c) => c.taskId === row.task.id) ?? null;
          const live = running ? weight(chronoMinutes(running.startedAt, now), row.task.hardness) : null;
          const timed = row.done && !row.done.coveredBy && row.done.est !== undefined && row.done.est !== row.done.points ? row.done.est : null;
          const reminder = reminderOf(row);
          return (
            <Fragment key={row.task.id}>
            <div data-slide={row.task.id} className={'row' + (burst ? ' just-done' : '') + (row.bonus || row.pulled ? ' bonus-row' : '')}>
              <CheckButton row={row} onToggle={() => toggle(row)} onLong={() => { seenWhenHint(); setWhenHint(false); open({ kind: 'when', id: row.task.id }); }} />
              <button type="button" className="row-main" onClick={() => open({ kind: 'task', id: row.task.id })}>
                <span className={'px row-name' + (row.done ? ' done' : '')}>
                  {row.task.name}
                  {row.task.animals?.length ? (
                    <span className="row-animals" aria-hidden="true">
                      {row.task.animals.slice(0, 3).map((aid) => {
                        const a = state.animals.find((x) => x.id === aid);
                        return a ? <AnimalAvatar key={aid} animal={a} size={18} /> : null;
                      })}
                    </span>
                  ) : null}
                </span>
                <span className="row-meta">
                  <b className="tag" style={{ color: c.color }}>{c.text}</b>{roomName(row.task.roomId)}
                  {pending ? ', échange proposé' : ''}
                  {row.done?.minutes && timed !== null ? (row.done.typed ? `, en ${row.done.minutes} min` : `, ${row.done.minutes} min au chrono`) : ''}
                </span>
                {row.bonus ? (
                  <span className="row-bonus with-icon">
                    <Icon name="paw" size={12} /> {row.early ? `Prévue ${formatRelative(row.due, today) === formatShort(row.due) ? 'le ' + formatShort(row.due) : formatRelative(row.due, today)}, avancée grâce au temps gagné` : "Ajoutée : du temps gagné aujourd'hui"}
                  </span>
                ) : null}
                {row.pulled && !row.done ? <span className="row-bonus with-icon"><Icon name="paw" size={12} /> Ajoutée à la main</span> : null}
                {!row.done ? (
                  <span className="row-cycle">
                    {taskCycleShort(row.task, state.tasks)}, {sinceLabel(lastDone(idx, row.task.id, today, true)?.date ?? null, today)}
                  </span>
                ) : null}
                {reminder ? <span className={'row-reminder with-icon' + (reminder.on ? '' : ' off')}><Icon name="bell" size={11} /> {reminder.text}</span> : null}
              </button>
              {row.done && !row.done.coveredBy ? <ThanksButton state={state} entry={row.done} me={me} /> : null}
              {/* Le chronomètre : lancer un chrono, ou dire le temps passé (le sien, pas celui d'un autre) */}
              {!row.done || (!row.done.coveredBy && (!me || row.done.by.includes(me))) ? (
                <button
                  type="button"
                  className={'timebtn' + (running ? ' on' : '')}
                  aria-label={(running ? 'Chrono en cours : ' : row.done ? 'Corriger le temps : ' : 'Chrono ou temps passé : ') + row.task.name}
                  title={running ? 'Chrono en cours' : 'Chrono ou temps passé'}
                  onClick={() => open({ kind: 'time', id: row.task.id })}
                >
                  <Icon name="chrono" size={16} />
                </button>
              ) : null}
              <div className="row-side">
                <span className="hop"><Cats state={state} ids={doers} size={doers.length > 1 ? 18 : 24} /></span>
                <span className={'px row-pts' + (live !== null ? ' live' : '')}>{row.done ? '+' + pts(row.done.points) : live !== null ? '≈ ' + live + ' pts' : row.points + ' pts'}</span>
                {timed !== null ? <span className="row-was">au lieu de {pts(timed)}</span> : live !== null ? <span className="row-was">prévu {row.points}</span> : null}
              </div>
              {burst ? <Burst points={burst} /> : null}
            </div>
            {nextRows(row.task.id)}
            </Fragment>
          );
        })}
        {!filtered && plan.extras.map((e) => (
          <Fragment key={e.id}>
            <ExtraRow state={state} entry={e} me={me} today={today} />
            {nextRows(e.taskId)}
          </Fragment>
        ))}
      </section>

      {plan.passed.length ? (
        <p className="note">
          Pas besoin aujourd'hui :{' '}
          {plan.passed.map((e, i) => (
            <Fragment key={e.id}>
              {i ? ', ' : ''}{e.name} (<button type="button" className="linkbtn" aria-label={`Annuler : ${e.name}`} onClick={() => update((s) => removeEntry(s, e.id))}>annuler</button>)
            </Fragment>
          ))}.
        </p>
      ) : null}
      {!holidays ? <LateHelp state={state} plan={plan} today={today} idx={idx} open={open} /> : null}
      {plan.waiting.length ? (
        <p className="note">
          En attente : {plan.waiting.map((w) => `${w.task.name} (après ${taskNames(w.after, w.all)})`).join(', ')}.
        </p>
      ) : null}
      {plan.postponed.length ? (
        <WaitingNote
          lead={`${plan.postponed.length === 1 ? '1 tâche est reportée' : `${plan.postponed.length} tâches sont reportées`} à demain, le maximum de ${state.rules.maxPerDay} tâches par personne étant atteint.`}
          tasks={plan.postponed}
          roomName={roomName}
          onPull={pull}
        />
      ) : null}
      {plan.spread.length ? (
        <WaitingNote
          lead={`${plan.spread.length} tâche${plan.spread.length > 1 ? 's' : ''}${backLately ? '' : ' en retard'} ${plan.spread.length > 1 ? 'attendent' : 'attend'} un jour moins chargé, la journée de chacun étant déjà pleine.`}
          tasks={plan.spread}
          roomName={roomName}
          onPull={pull}
        />
      ) : null}

      {skippedGroups.map((g) => (
        <p className="note" key={g.by.id}>
          {g.done && g.by.resetCovers !== false ? `« ${g.by.name} » est faite, et compte aussi pour les autres. Elles reviennent : ${g.back}.` : <>
          « {g.by.name} » est prévue {g.by.roomId === null ? 'pour tout le logement' : `dans ${roomName(g.by.roomId)}${isPriorityRoom(state, g.by.roomId) ? ', la pièce prioritaire' : ''}`} : {g.same ? `pas besoin de la faire en plus aujourd'hui dans ${g.list}` : `elle remplace aujourd'hui ${g.list}`}.
          </>}
        </p>
      ))}

      <div className="paw-trail" aria-hidden="true" />

      <button type="button" className="btn primary cat-btn" onClick={() => open({ kind: 'add' })}>
        + Ajouter à aujourd'hui
      </button>
      <button type="button" className="btn" onClick={() => open({ kind: 'oneoff' })}>
        + Tâche ponctuelle
      </button>
    </div>
  );
}

/** Bouton merci, pour une tâche faite par quelqu'un d'autre. */
export function ThanksButton({ state, entry, me }: { state: AppState; entry: LogEntry; me: PersonId | null }) {
  if (!me || entry.imported || !entry.by.length) return null; // on ne sait pas qui dit merci, ou rien à remercier
  const from = thanksOf(entry).filter((p) => !entry.by.includes(p));
  if (entry.by.includes(me)) {
    // Sur l'appareil de celui qui l'a faite : on montre seulement les cœurs reçus
    return from.length ? (
      <span className="thanks on" title={`${namesOf(state, from)} : merci`}><Icon name="heart" size={14} label={'Merci de ' + namesOf(state, from)} /></span>
    ) : null;
  }
  const on = thanksOf(entry).includes(me);
  return <ThanksToggle state={state} entry={entry} me={me} on={on} />;
}

/** Le cœur « merci » : il bat et envoie de petits cœurs quand on l'allume. */
function ThanksToggle({ state, entry, me, on }: { state: AppState; entry: LogEntry; me: PersonId; on: boolean }) {
  const [pop, setPop] = useState(0);
  useEffect(() => {
    if (!pop) return;
    const t = setTimeout(() => setPop(0), 1000);
    return () => clearTimeout(t);
  }, [pop]);
  return (
    <button
      type="button"
      className={'thanks' + (on ? ' on' : '') + (pop ? ' popping' : '')}
      aria-pressed={on}
      aria-label={(on ? 'Retirer le merci à ' : 'Dire merci à ') + namesOf(state, entry.by) + ' pour : ' + entry.name}
      onClick={() => {
        if (!on) {
          playSound('ronron');
          setPop(Date.now());
        }
        update((s) => toggleThanks(s, entry.id, me, Date.now()));
      }}
    >
      <Icon name="heart" size={14} />
      {pop ? (
        <span key={pop} className="thanks-burst" aria-hidden="true">
          <span className="burst-heart h1"><Icon name="heart" size={10} /></span>
          <span className="burst-heart h2"><Icon name="heart" size={8} /></span>
          <span className="burst-heart h3"><Icon name="heart" size={9} /></span>
        </span>
      ) : null}
    </button>
  );
}

/** Ce qui a été fait aujourd'hui hors planning : imprévu, ou tâche faite en avance. */
function ExtraRow({ state, entry, me, today }: { state: AppState; entry: LogEntry; me: PersonId | null; today: ISODate }) {
  const who = entry.by.map((id) => personOf(state, id).name).join(' et ');
  return (
    <div className="row">
      <button type="button" className="checkbtn" aria-pressed={true} aria-label={'Retirer : ' + entry.name} onClick={() => update((s) => removeEntry(s, entry.id))}>
        <span className="box on"><Icon name="paw" size={16} /></span>
      </button>
      <div className="row-main static">
        <span className="px row-name done">{entry.name}</span>
        <span className="row-meta">
          <b style={{ color: 'var(--ok)' }}>{entry.oneOff ? 'Ponctuelle' : 'Faite en avance'}</b> · {who}
          {entry.date !== today ? ' · ' + formatRelative(entry.date, today) : ''}
        </span>
      </div>
      <ThanksButton state={state} entry={entry} me={me} />
      <div className="row-side">
        <Cats state={state} ids={entry.by} size={entry.by.length > 1 ? 18 : 24} />
        <span className="px row-pts">+{pts(entry.points)}</span>
      </div>
    </div>
  );
}

/** Le chrono d'une tâche ponctuelle : on l'arrête en disant qui l'a faite. */
function OneOffChrono({ state, chrono: c, today, now }: { state: AppState; chrono: Chrono; today: ISODate; now: number }) {
  const [finishing, setFinishing] = useState(false);
  return (
    <section className="card col chrono-banner oneoff">
      <div className="spread">
        <div className="col tight grow">
          <span className="sub">Chrono en cours · tâche ponctuelle</span>
          <span className="px">{c.oneOff!.name}</span>
        </div>
        <span className="px chrono-time">{formatClock(now - c.startedAt)}</span>
      </div>
      {finishing ? (
        <>
          <span className="sub">Qui l'a faite ? Elle sera enregistrée avec {chronoMinutes(c.startedAt, now)} min.</span>
          <WhoButtons state={state} onPick={(by) => { update((s) => finishOneOffChrono(s, c.id, by, today, Date.now())); playSound(personOf(state, by[0]).sound ?? 'grelot'); }} />
          <button type="button" className="btn small" onClick={() => setFinishing(false)}>Continuer le chrono</button>
        </>
      ) : (
        <div className="grid2">
          <button type="button" className="btn small ok" onClick={() => setFinishing(true)}>Terminé</button>
          <button type="button" className="btn small" onClick={() => update((s) => stopChrono(s, c.id))}>Annuler</button>
        </div>
      )}
    </section>
  );
}

/* ---------- La case à cocher : un toucher coche, un appui long demande le jour ---------- */

const WHEN_HINT_KEY = 'menage.hint.when';
const readFlag = (k: string) => {
  try {
    return localStorage.getItem(k) === '1';
  } catch {
    return true;
  }
};
/** L'astuce « restez appuyé » n'est plus montrée sur cet appareil. */
function seenWhenHint() {
  try {
    localStorage.setItem(WHEN_HINT_KEY, '1');
  } catch {
    /* rien */
  }
}

/**
 * Fait glisser les lignes d'une liste quand leur ordre change (une tâche cochée descend, les autres remontent) :
 * on note où chaque ligne était, et après le changement on la fait partir de là pour rejoindre sa nouvelle place.
 */
function useSlide(ref: RefObject<HTMLElement | null>, order: string) {
  const where = useRef(new Map<string, number>());
  const last = useRef(order);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const top0 = root.getBoundingClientRect().top;
    const now = new Map<string, number>();
    const els = [...root.querySelectorAll<HTMLElement>('[data-slide]')];
    for (const el of els) now.set(el.dataset.slide!, el.getBoundingClientRect().top - top0);
    const moved = last.current !== order;
    last.current = order;
    const before = where.current;
    where.current = now;
    if (!moved || !els.length || typeof els[0].animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    for (const el of els) {
      const was = before.get(el.dataset.slide!);
      const dy = was === undefined ? 0 : was - now.get(el.dataset.slide!)!;
      if (Math.abs(dy) < 2) continue;
      // Celle qui descend passe par-dessus les autres, un peu soulevée
      const down = dy < 0;
      if (down) el.style.zIndex = '3';
      const a = el.animate(
        down
          ? [
              { transform: `translateY(${dy}px)` },
              { transform: `translateY(${dy * 0.55}px) scale(1.02)`, offset: 0.4 },
              { transform: 'none' },
            ]
          : [{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
        { duration: down ? 460 : 380, easing: 'cubic-bezier(0.25, 0.8, 0.3, 1)' },
      );
      if (down) a.onfinish = a.oncancel = () => { el.style.zIndex = ''; };
    }
  });
}
/**
 * La barre du jour, toujours de la même taille : elle représente toute la journée de la personne, ses tâches
 * prévues (à gauche du trait) et ce qu'elle a fait en plus (en or, à droite). Ajouter du travail en plus fait
 * reculer le trait, avec un petit éclat doré. Tout fait, elle est pleine.
 */
function ScoreBar({ done, goal, extra, bonus, color }: { done: number; goal: number; extra: number; bonus: number; color: string }) {
  // Toute la journée : la part prévue, ce qui est fait en plus, et le bonus encore à faire (une tâche reçue)
  const total = goal + extra + bonus;
  const own = total ? (done / total) * 100 : 0;
  const zone = total ? (goal / total) * 100 : 100;
  const gold = total ? (extra / total) * 100 : 0;
  const [gain, setGain] = useState<{ n: number; key: number } | null>(null);
  const was = useRef(extra);
  useEffect(() => {
    const before = was.current;
    was.current = extra;
    if (extra <= before) return;
    setGain({ n: Math.round((extra - before) * 10) / 10, key: Date.now() });
    const t = window.setTimeout(() => setGain(null), 1200);
    return () => window.clearTimeout(t);
  }, [extra]);
  return (
    <div className="pawbar scorebar">
      <div className={'bar' + (gain ? ' gain' : '')} style={{ height: 12 }}>
        <div className="sb-own" style={{ width: own + '%', background: color }} />
        {extra > 0 ? <div className="sb-extra" key={gain?.key ?? 0} style={{ left: zone + '%', width: gold + '%' }} /> : null}
        {bonus > 0 ? <div className="sb-bonus" style={{ left: zone + gold + '%', width: 100 - zone - gold + '%' }} /> : null}
      </div>
      {(extra > 0 || bonus > 0) && goal > 0 ? <span className="sb-zone" style={{ left: zone + '%' }} aria-hidden="true" /> : null}
      {own > 0 ? <span className="paw-tip" style={{ left: `clamp(7px, ${own}%, calc(100% - 7px))` }} /> : null}
      {gain ? (
        <span className="sb-pop px" key={gain.key} style={{ left: `clamp(16px, ${zone + gold / 2}%, calc(100% - 16px))` }} aria-hidden="true">
          +{pts(gain.n)}
        </span>
      ) : null}
    </div>
  );
}

function CheckButton({ row, onToggle, onLong }: { row: PlanRow; onToggle: () => void; onLong: () => void }) {
  // L'appui long ne sert qu'à une tâche pas encore cochée (pour une tâche faite, un toucher la décoche)
  const press = useLongPress(row.done ? onToggle : onLong, onToggle);
  const handlers = row.done ? { onClick: onToggle } : press;
  return (
    <button
      type="button"
      className="checkbtn"
      aria-pressed={!!row.done}
      aria-label={(row.done ? 'Décocher : ' : 'Cocher : ') + row.task.name}
      title={row.done ? undefined : 'Appui long : faite un autre jour'}
      {...handlers}
    >
      <span className={'box' + (row.done ? ' on' : '')}>{row.done ? <Icon name="paw" size={16} /> : null}</span>
    </button>
  );
}
