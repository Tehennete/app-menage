import { type CSSProperties, useMemo } from 'react';
import type { Animal, AppState, ISODate, Level } from '../engine/types';
import type { RoomState } from '../engine/engine';
import { ROOM_W, type RoomKind, kindOf, roomArt } from './apartmentArt';
import { LEVEL_COLOR } from './common';
import { attitude, petArt, poseSize, type Pose } from './petArt';
import { HD_W, roomArtHD } from './roomHD';
import { Pixels } from './sprites';

/** Petit hachage stable, pour placer les animaux toujours de la même façon un jour donné. */
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

/** Taille des animaux par rapport aux pixels de la pièce. */
const PET_SCALE = 0.6;

export const roomKey = (r: { id: string | null }) => r.id ?? 'global';

/** Le genre d'une pièce du plan (le logement entier a son propre décor). */
export const sceneKind = (state: AppState, r: { id: string | null; name: string }): RoomKind =>
  r.id === null ? 'logement' : kindOf(state.rooms.find((x) => x.id === r.id) ?? r);

/** Chaque animal choisit une pièce pour la journée : son attitude dira si elle est propre ou non. */
export function placePets(rooms: RoomState[], animals: Animal[], today: ISODate): Map<string, Animal[]> {
  const out = new Map<string, Animal[]>();
  const withTasks = rooms.filter((r) => r.pct !== null);
  const pool = withTasks.length ? withTasks : rooms;
  for (const a of animals) {
    const r = pool[hash(a.id + today) % pool.length];
    if (!r) continue;
    out.set(roomKey(r), [...(out.get(roomKey(r)) ?? []), a]);
  }
  return out;
}

const hdCache = new Map<string, ReturnType<typeof roomArtHD>>();

/** La pièce en grand, dessinée en détail (64 × 48). */
function RoomHD({ kind, level, seed }: { kind: RoomKind; level: Level | null; seed: string }) {
  const id = `${kind}-${level ?? 'none'}-${seed}`;
  let a = hdCache.get(id);
  if (!a) {
    a = roomArtHD(kind, level, seed);
    hdCache.set(id, a);
  }
  return (
    <svg className="px-art" viewBox={`0 0 ${a.w} ${a.h}`} width={a.w * 6} height={a.h * 6} shapeRendering="crispEdges" aria-hidden="true">
      {a.rects.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />)}
    </svg>
  );
}

/** La scène d'une pièce : son décor, ses étincelles si elle est propre, ses animaux. En grand, le décor détaillé. */
export function RoomScene({ room, kind, pets, today, label, big = false }: { room: RoomState; kind: RoomKind; pets: Animal[]; today: ISODate; label?: string; big?: boolean }) {
  const key = roomKey(room);
  return (
    <span className={'aptile-art' + (big ? ' big' : '')} role={label ? 'img' : undefined} aria-label={label}>
      {big ? (
        <RoomHD kind={kind} level={room.level} seed={key} />
      ) : (
        <Pixels id={`room-${kind}-${room.level ?? 'none'}-${key}`} make={() => roomArt(kind, room.level, key)} width={ROOM_W * 4} />
      )}
      {room.level === 'ok' ? (
        <>
          <span className="sparkle" style={{ left: `${18 + (hash(key) % 50)}%`, top: '48%' }} />
          <span className="sparkle" style={{ left: `${60 + (hash(key + 'b') % 30)}%`, top: '70%', animationDelay: '0.9s' }} />
        </>
      ) : null}
      {pets.map((a, i) => <RoomPet key={a.id} animal={a} level={room.level} index={i} today={today} cozy={kind === 'chambre' || kind === 'salon'} scale={big ? (1 / HD_W) * ROOM_W : PET_SCALE} />)}
    </span>
  );
}

interface Props {
  state: AppState;
  rooms: RoomState[];
  onOpen: (id: string | null) => void;
  today: ISODate;
}

/** Le plan de l'appartement : une petite scène par pièce, qui se salit ou brille selon son état. */
export function Apartment({ state, rooms, onOpen, today }: Props) {
  const placed = useMemo(() => placePets(rooms, state.animals, today), [rooms, state.animals, today]);
  return (
    <div className="apartment" role="group" aria-label="Plan de l'appartement">
      {rooms.map((r) => {
        const key = roomKey(r);
        const color = r.level ? LEVEL_COLOR[r.level] : 'var(--muted)';
        return (
          <button
            type="button"
            key={key}
            className={'aptile' + (r.pct === null ? ' empty-room' : '')}
            aria-label={`${r.name} : ${r.pct === null ? 'aucune tâche' : r.pct + ' %'}`}
            onClick={() => onOpen(r.id)}
          >
            <RoomScene room={r} kind={sceneKind(state, r)} pets={placed.get(key) ?? []} today={today} />
            <span className="aptile-label">
              <span className="px aptile-name">{r.name}</span>
              <span className="px aptile-pct" style={{ color }}>{r.pct === null ? '-' : r.pct + ' %'}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Un animal en pied dans une pièce, avec une attitude selon la propreté. */
function RoomPet({ animal, level, index, today, cozy, scale }: { animal: Animal; level: Level | null; index: number; today: ISODate; cozy: boolean; scale: number }) {
  const h = hash(animal.id + today);
  const mood = attitude(level, cozy ? index === 0 : h % 3 === 0);
  const [a, b]: [Pose, Pose | null] =
    mood === 'balade' ? ['marche', 'marche2'] : mood === 'regarde' ? ['assis', 'assis2'] : mood === 'herisse' ? ['herisse', null] : ['dodo', null];
  const { w } = poseSize(a);
  const width = (w / ROOM_W) * 100 * scale;
  const x = 8 + ((h >> 3) % Math.max(1, Math.round(84 - width)));
  const style = {
    width: `${width}%`,
    bottom: `${5 + index * 6}%`,
    left: mood === 'balade' ? undefined : `${Math.min(96 - width, x + index * 14)}%`,
    '--from': `${4 + (h % 10)}%`,
    '--to': `${Math.max(20, 92 - width - (h % 12))}%`,
    '--stroll': `${9 + (h % 5)}s`,
  } as CSSProperties;
  const sprite = (pose: Pose) => (
    <Pixels id={`pet-${animal.species}-${animal.fur}-${pose}`} make={() => petArt(animal.fur, pose, animal.species)} width={poseSize(pose).w * 4} label={animal.name} />
  );
  return (
    <span className={'roompet ' + mood} style={style} title={animal.name}>
      <span className="pet-turn">
        <span className="pet-frame">{sprite(a)}</span>
        {b ? <span className="pet-frame alt">{sprite(b)}</span> : null}
      </span>
      {mood === 'sieste' ? <span className="zzz" aria-hidden="true">z</span> : null}
      {mood === 'herisse' ? <span className="hiss" aria-hidden="true">!</span> : null}
    </span>
  );
}
