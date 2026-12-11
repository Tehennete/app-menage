import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import type { Animal, AppState, ISODate, Level } from '../engine/types';
import type { RoomState } from '../engine/engine';
import { ROOM_W, type RoomKind, kindOf, roomArt } from './apartmentArt';
import { LEVEL_COLOR } from './common';
import { PET_W, behaviors, nextBehavior, petArtHD } from './catMotion';
import { HD_W, roomArtHD } from './roomHD';
import { Pixels } from './sprites';

/** Petit hachage stable, pour placer les animaux toujours de la même façon un jour donné. */
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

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
export function RoomScene({ room, kind, pets, label, big = false }: { room: RoomState; kind: RoomKind; pets: Animal[]; today?: ISODate; label?: string; big?: boolean }) {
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
      {big ? pets.map((a, i) => <AnimatedPet key={a.id} animal={a} level={room.level} index={i} />) : null}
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
export function Apartment({ state, rooms, onOpen }: Props) {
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
            <RoomScene room={r} kind={sceneKind(state, r)} pets={[]} />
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

/** Taille des animaux par rapport aux pixels de la pièce (un chat fait à peu près la moitié d'une baignoire). */
const LIVE_SCALE = 0.62;

/** Un animal vivant dans la pièce : il enchaîne des comportements selon la propreté (et dort la nuit). */
function AnimatedPet({ animal, level, index }: { animal: Animal; level: Level | null; index: number }) {
  const list = useMemo(() => behaviors(animal.species), [animal.species]);
  const rand = useMemo(() => {
    let h = hash(animal.id) ^ Date.now();
    return () => {
      h = Math.imul(h ^ (h >>> 15), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return ((h ^= h >>> 16) >>> 0) / 4294967296;
    };
  }, [animal.id]);
  const night = () => {
    const hr = new Date().getHours();
    return hr >= 23 || hr < 7;
  };
  const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const maxX = HD_W - (PET_W + 2) * LIVE_SCALE;
  const [st, setSt] = useState(() => ({ beh: nextBehavior(level, rand, night()), i: 0, x: Math.round(((index * 0.38 + 0.1 + (hash(animal.id) % 10) / 100) % 1) * maxX), dir: hash(animal.id) % 2 ? 1 : -1 }));
  useEffect(() => {
    if (still) return;
    const b = list[st.beh];
    const t = window.setTimeout(() => {
      setSt((cur) => {
        const beh = list[cur.beh];
        let { x, dir } = cur;
        if (beh.move) {
          x += beh.move * dir * LIVE_SCALE;
          if (x < 0 || x > maxX) {
            if (beh.move > 0) dir = -dir as 1 | -1;
            x = Math.max(0, Math.min(maxX, x));
          }
        }
        if (cur.i + 1 < beh.frames.length) return { ...cur, i: cur.i + 1, x, dir };
        const next = nextBehavior(level, rand, night());
        return { beh: next, i: 0, x, dir: next === 'marche' && rand() < 0.4 ? (-dir as 1 | -1) : dir };
      });
    }, b.ms);
    return () => window.clearTimeout(t);
  }, [st, list, level, rand, still, maxX]);

  const b = list[st.beh];
  const frame = still ? (level === 'ok' || level === null ? 'dodo:0' : 'assis:0:ouvert') : b.frames[st.i];
  const style = {
    left: `${(st.x / HD_W) * 100}%`,
    bottom: `${((2 + index * 5) / 48) * 100}%`,
    width: `${(((PET_W + 2) * LIVE_SCALE) / HD_W) * 100}%`,
    zIndex: 10 - index,
  } as CSSProperties;
  return (
    <span className="livepet" style={style} title={animal.name}>
      <span className="livepet-sprite" style={{ transform: st.dir < 0 ? 'scaleX(-1)' : undefined }}>
        <Pixels id={`live-${animal.species}-${animal.fur}-${frame}`} make={() => petArtHD(animal.fur, frame, animal.species)} width={(PET_W + 2) * 4} label={animal.name} />
      </span>
      {!still && b.bubble && st.i > 0 && st.i < b.frames.length - 1 ? <span className={'petbubble' + (b.bubble === 'z' ? ' zz' : '')} aria-hidden="true">{b.bubble}</span> : null}
    </span>
  );
}
