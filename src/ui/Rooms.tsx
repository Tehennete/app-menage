import { useMemo, useState } from 'react';
import type { AppState, ISODate } from '../engine/types';
import { GLOBAL_NAME, type LogIndex, type RoomState, coversOf, priorityRoomOf, cycleLabel, isPaused, lastEntry, roomsState, sinceLabel, taskCycleShort } from '../engine/engine';
import { addRoom, deleteRoom, renameRoom, setPriorityRoom, setRoomKind, uid } from '../engine/actions';
import { update } from '../store';
import { Bar, LEVEL_COLOR, LEVEL_LABEL, type Modal, HeadCat } from './common';
import { BlinkCat, Cat, Icon, moodOf } from './sprites';
import { AnimalsStrip } from './Animals';
import { AllTasks } from './AllTasks';
import { Apartment, RoomHD, RoomScene, placePets, roomKey, sceneKind } from './Apartment';
import { KIND_GROUPS, ROOM_KINDS, roomKind } from './roomKinds';

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

interface Props {
  state: AppState;
  today: ISODate;
  idx: LogIndex;
  open: (m: Modal) => void;
  /** La pièce ouverte : undefined pour la liste des pièces, null pour « tout le logement ». */
  room: string | null | undefined;
  openRoom: (id: string | null) => void;
  back: () => void;
}

export function Rooms({ state, today, idx, open, room, openRoom, back }: Props) {
  const rs = useMemo(() => roomsState(state, today, idx), [state, today, idx]);
  const all: RoomState[] = [...rs.rooms, rs.global];
  const current = room === undefined ? undefined : all.find((r) => r.id === room);
  if (current) return <RoomPage state={state} today={today} idx={idx} open={open} rs={rs} room={current} back={back} />;

  return <RoomList state={state} today={today} idx={idx} open={open} rs={rs} all={all} openRoom={openRoom} />;
}

/* ---------- La liste des pièces ---------- */

function RoomList({ state, today, idx, open, rs, all, openRoom }: {
  state: AppState; today: ISODate; idx: LogIndex; open: (m: Modal) => void; rs: ReturnType<typeof roomsState>; all: RoomState[]; openRoom: (id: string | null) => void;
}) {
  const count = (level: string) => rs.rooms.filter((r) => r.level === level).length;
  const overall = rs.overall;
  const [view, setView] = useState<'plan' | 'liste'>(() => {
    try {
      return localStorage.getItem('menage.rooms.view') === 'liste' ? 'liste' : 'plan';
    } catch {
      return 'plan';
    }
  });
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const changeView = (v: 'plan' | 'liste') => {
    setView(v);
    try {
      localStorage.setItem('menage.rooms.view', v);
    } catch {
      /* rien */
    }
  };

  return (
    <div className="screen">
      <header className="head">
        <div className="head-text">
          <span className="sub">Touchez une pièce pour voir ses tâches</span>
          <h1>L'appartement</h1>
        </div>
        <HeadCat state={state} fur="gris" open={open} index={1} tab="menage" />
      </header>

      <section className="card overall">
        <BlinkCat fur="gris" mood={moodOf(rs.overallLevel)} size={64} />
        <div className="col tight grow">
          <div className="spread">
            <span className="sub">Propreté globale</span>
            <span className="px big" style={{ color: rs.overallLevel ? LEVEL_COLOR[rs.overallLevel] : 'var(--muted)' }}>
              {overall === null ? '-' : overall + ' %'}
            </span>
          </div>
          <Bar pct={overall ?? 0} color={rs.overallLevel ? LEVEL_COLOR[rs.overallLevel] : 'var(--muted)'} />
          <span className="sub">
            {plural(count('urgent'), 'urgente')}, {count('todo')} à faire, {plural(count('ok'), 'propre')}
          </span>
        </div>
      </section>

      <div className="grid2" role="group" aria-label="Affichage">
        <button type="button" className={'pill tab' + (view === 'plan' ? ' on' : '')} aria-pressed={view === 'plan'} onClick={() => changeView('plan')}>Plan</button>
        <button type="button" className={'pill tab' + (view === 'liste' ? ' on' : '')} aria-pressed={view === 'liste'} onClick={() => changeView('liste')}>Liste</button>
      </div>

      {view === 'plan' ? (
        <Apartment state={state} rooms={all} onOpen={openRoom} today={today} />
      ) : (
        <div className="grid2">
          {all.map((r) => {
            const color = r.level ? LEVEL_COLOR[r.level] : 'var(--muted)';
            return (
              <button type="button" key={roomKey(r)} className="roomcard" onClick={() => openRoom(r.id)}>
                <span className="spread">
                  <span className="px room-name">{r.name}</span>
                  <Cat fur="gris" mood={moodOf(r.level)} size={24} />
                </span>
                <Bar pct={r.pct ?? 0} color={color} height={10} />
                <span className="room-status" style={{ color }}>
                  {r.pct === null ? 'Aucune tâche' : `${r.level === 'ok' ? 'Propre' : LEVEL_LABEL[r.level!]} · ${r.pct} %`}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {adding ? (
        <>
        <form
          className="addbar"
          onSubmit={(e) => {
            e.preventDefault();
            const n = newName.trim();
            if (!n) return;
            const id = uid();
            update((s) => addRoom(s, n, id));
            setAdding(false);
            setNewName('');
            openRoom(id);
          }}
        >
          <input className="input grow" autoFocus list="genres-de-pieces" aria-label="Nom de la nouvelle pièce" placeholder="Par exemple : Garage, Jardin, Escaliers" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <datalist id="genres-de-pieces">
            {ROOM_KINDS.filter((k) => k.id !== 'autre').map((k) => <option key={k.id} value={k.label.split(',')[0]} />)}
          </datalist>
          <button type="submit" className="btn small primary" disabled={!newName.trim()}>Créer</button>
        </form>
        {newName.trim() ? (
          <span className="hint addbar-hint" role="status">
            Dessin : {ROOM_KINDS.find((k) => k.id === roomKind(newName))?.label ?? 'Autre'} (modifiable ensuite dans la pièce).
          </span>
        ) : null}
        </>
      ) : (
        <button type="button" className="btn" onClick={() => setAdding(true)}>+ Nouvelle pièce</button>
      )}

      <AllTasks state={state} today={today} idx={idx} rooms={all} open={open} />

      {/* Les animaux, après les pièces */}
      <AnimalsStrip state={state} today={today} idx={idx} open={open} />
    </div>
  );
}

/* ---------- La page d'une pièce ---------- */

function RoomPage({ state, today, idx, open, rs, room, back }: {
  state: AppState; today: ISODate; idx: LogIndex; open: (m: Modal) => void; rs: ReturnType<typeof roomsState>; room: RoomState; back: () => void;
}) {
  const all = [...rs.rooms, rs.global];
  const pets = placePets(all, state.animals, today).get(roomKey(room)) ?? [];
  const kind = sceneKind(state, room);
  const stored = room.id ? state.rooms.find((r) => r.id === room.id) : undefined;
  const color = room.level ? LEVEL_COLOR[room.level] : 'var(--muted)';
  const [confirm, setConfirm] = useState(false);
  const [kindsOpen, setKindsOpen] = useState(false);
  const used = !!room.id && state.tasks.some((t) => t.roomId === room.id);

  return (
    <div className="screen">
      <header className="head roomhead">
        <button type="button" className="iconbtn" aria-label="Retour aux pièces" onClick={back}>
          <Icon name="back" size={18} />
        </button>
        <div className="head-text grow">
          <span className="sub">{room.pct === null ? 'Aucune tâche' : `${room.level === 'ok' ? 'Propre' : LEVEL_LABEL[room.level!]} · ${room.pct} %`}</span>
          <h1>{room.name}</h1>
        </div>
        <HeadCat state={state} fur="gris" open={open} index={1} tab="menage" />
      </header>

      <div className="roombig">
        <RoomScene big room={room} kind={kind} pets={pets} today={today} label={`${room.name}, ${room.pct === null ? 'sans tâche' : room.pct + ' %'}`} />
        <Bar pct={room.pct ?? 0} color={color} height={10} />
      </div>

      <section className="card col">
        <h2 className="light">Les tâches</h2>
        {room.tasks.length === 0 && room.onDemand.length === 0 ? <span className="sub">Aucune tâche ici pour l'instant.</span> : null}
        {room.tasks.map((g) => (
          <button type="button" key={g.task.id} className="gaugerow" onClick={() => open({ kind: 'task', id: g.task.id })}>
            <span className="gauge-name">
              {g.task.name}
              <span className="gauge-sub">{taskCycleShort(g.task, state.tasks)} · {sinceLabel(lastEntry(idx, g.task.id, today)?.date ?? null, today)}</span>
            </span>
            <Bar pct={g.pct} color={LEVEL_COLOR[g.level]} height={8} />
            <span className="gauge-label" style={{ color: isPaused(g.task, today) ? 'var(--muted)' : LEVEL_COLOR[g.level] }}>{isPaused(g.task, today) ? 'En pause' : LEVEL_LABEL[g.level]}</span>
          </button>
        ))}
        {room.onDemand.map((t) => (
          <button type="button" key={t.id} className="gaugerow" onClick={() => open({ kind: 'task', id: t.id })}>
            <span className="gauge-name">{t.name}</span>
            <span className="sub span2">{cycleLabel(t.cycle, state.tasks)}</span>
          </button>
        ))}
        <button type="button" className="btn" onClick={() => open({ kind: 'edit', id: null, roomId: room.id })}>+ Nouvelle tâche</button>
      </section>

      {state.rooms.length ? <PriorityCard state={state} room={room} open={open} /> : null}

      {stored ? (
        <section className="card col">
          <h2 className="light">Réglages de la pièce</h2>
          <label className="field">
            <span className="field-label">Nom</span>
            <input className="input" aria-label="Nom de la pièce" value={stored.name} onChange={(e) => update((s) => renameRoom(s, stored.id, e.target.value))} />
          </label>
          <button type="button" className="kindtoggle" aria-expanded={kindsOpen} onClick={() => setKindsOpen(!kindsOpen)}>
            <span className="field-label grow">Type de pièce : {ROOM_KINDS.find((k) => k.id === kind)?.label ?? '?'}</span>
            <span className="muted">{kindsOpen ? 'Fermer ▾' : 'Changer ▸'}</span>
          </button>
          {kindsOpen ? (
          <>
          {KIND_GROUPS.map((group) => (
            <div key={group} className="col tight">
              <span className="field-label">{group}</span>
              <div className="kindgrid" role="group" aria-label={'Type de pièce : ' + group}>
                {ROOM_KINDS.filter((k) => k.group === group).map((k) => {
                  const on = kind === k.id;
                  return (
                    <button
                      key={k.id}
                      type="button"
                      className={'kindbtn' + (on ? ' on' : '')}
                      aria-pressed={on}
                      onClick={() => update((s) => setRoomKind(s, stored.id, k.id === roomKind(stored.name) ? null : k.id))}
                    >
                      <span className="kind-art"><RoomHD kind={k.id} level="ok" seed="apercu" /></span>
                      <span>{k.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <span className="hint">{stored.kind ? 'Choisi à la main.' : "Deviné d'après le nom : choisissez-en un autre si besoin."} Le type donne les meubles du dessin.</span>
          </>
          ) : null}
          {confirm ? (
            <div className="confirm-row">
              <span className="sub grow">Supprimer la pièce {stored.name} ?</span>
              <button type="button" className="btn small danger" onClick={() => { update((s) => deleteRoom(s, stored.id)); back(); }}>Supprimer</button>
              <button type="button" className="btn small" onClick={() => setConfirm(false)}>Annuler</button>
            </div>
          ) : (
            <button type="button" className="linkbtn" disabled={used} onClick={() => setConfirm(true)}>
              {used ? 'Pour supprimer la pièce, déplacez ou supprimez d’abord ses tâches.' : 'Supprimer la pièce'}
            </button>
          )}
        </section>
      ) : null}
    </div>
  );
}

/** La case « pièce prioritaire », et ce que ses tâches remplacent dans les autres pièces. */
function PriorityCard({ state, room, open }: { state: AppState; room: RoomState; open: (m: Modal) => void }) {
  const current = priorityRoomOf(state);
  const on = current === room.id;
  const nameOf = (id: string | null) => (id === null ? GLOBAL_NAME : state.rooms.find((r) => r.id === id)?.name ?? '');
  const mine = on ? state.tasks.filter((t) => t.roomId === room.id && t.cycle.kind !== 'ondemand') : [];
  const label = (id: string) => {
    const t = state.tasks.find((x) => x.id === id);
    return t ? `${t.name} (${nameOf(t.roomId)})` : '';
  };
  return (
    <section className="card col">
      <label className="checkline">
        <input type="checkbox" checked={on} onChange={(e) => update((s) => setPriorityRoom(s, e.target.checked ? room.id : undefined, Date.now()))} />
        <span>Pièce prioritaire</span>
      </label>
      <span className="hint">
        {on
          ? 'Le même jour, ses tâches remplacent celles des autres pièces. Touchez une tâche pour choisir lesquelles.'
          : `Ses tâches passeraient avant celles des autres pièces. ${current === undefined ? 'Aucune pièce ne l’est pour l’instant.' : `Pour l’instant, c’est « ${nameOf(current)} » (une seule à la fois).`}`}
      </span>
      {mine.map((t) => {
        const list = coversOf(state, t).map(label).filter(Boolean);
        return (
          <button type="button" key={t.id} className="gaugerow priorow" aria-label={'Choisir ce que remplace : ' + t.name} onClick={() => open({ kind: 'edit', id: t.id })}>
            <span className="gauge-name">
              {t.name}
              <span className="gauge-sub">{list.length ? 'Remplace : ' + list.join(', ') : 'Ne remplace rien'}</span>
            </span>
            <span className="muted" aria-hidden="true">▸</span>
          </button>
        );
      })}
    </section>
  );
}
