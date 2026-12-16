import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import type { Animal, AppState, ISODate, Level } from '../engine/types';
import type { RoomState } from '../engine/engine';
import { type RoomKind, kindOf } from './roomKinds';
import { LEVEL_COLOR } from './common';
import { Brain, type World } from './petBrain';
import { ANCHOR_X, ANCHOR_Y, SW, smallPetArt } from './petSmall';
import { type WordStyle, glyphArt, glyphWidth } from './pixelWords';
import { FLOOR_WALK, HD_H, HD_W, perchesOf, roomArtHD } from './roomHD';
import { Pixels } from './sprites';
import { type Season, useSeason } from './season';
import { useToday } from '../store';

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

/*
 * Les dessins des pièces : rendus une fois, gardés en mémoire et sur l'appareil (le dessin d'une pièce
 * prend quelques dizaines de millisecondes sur un téléphone). Le cache est refait quand le dessin change.
 */
const CACHE_KEY = 'menage.roomart';
const CACHE_MAX = 120;
const hdCache = new Map<string, string>();
try {
  const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(CACHE_KEY) : null;
  const saved = raw ? (JSON.parse(raw) as { v: string; images: [string, string][] }) : null;
  if (saved?.v === __ROOM_ART__) for (const [k, url] of saved.images) hdCache.set(k, url);
} catch {
  /* cache illisible : on redessinera */
}
let persistTimer: ReturnType<typeof setTimeout> | null = null;
function persistCache() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ v: __ROOM_ART__, images: [...hdCache].slice(-CACHE_MAX) }));
    } catch {
      /* plus de place : tant pis, la mémoire suffit */
    }
  }, 2000);
}

/** La pièce dessinée en détail (64 × 48), rendue une fois en image et gardée en mémoire. */
function roomImage(kind: RoomKind, level: Level | null, seed: string, season: Season | null): string | null {
  const id = `${kind}-${level ?? 'none'}-${seed}${season ? '-' + season : ''}`;
  let url = hdCache.get(id);
  if (url) return url;
  const a = roomArtHD(kind, level, seed, undefined, season);
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return null;
  canvas.width = a.w;
  canvas.height = a.h;
  for (const r of a.rects) {
    ctx.fillStyle = r.fill;
    ctx.fillRect(r.x, r.y, r.w, 1);
  }
  url = canvas.toDataURL('image/png');
  hdCache.set(id, url);
  persistCache();
  return url;
}

/** Prépare, pendant que l'app est au repos, les dessins des pièces qu'on risque d'ouvrir. */
export function warmRooms(state: AppState, rooms: RoomState[], season: Season | null = null) {
  const todo = rooms.map((r) => [sceneKind(state, r), r.level, roomKey(r)] as const).filter(([k, l, s]) => !hdCache.has(`${k}-${l ?? 'none'}-${s}${season ? '-' + season : ''}`));
  const idle = (cb: () => void) => ('requestIdleCallback' in window ? window.requestIdleCallback(cb, { timeout: 3000 }) : setTimeout(cb, 200));
  const step = () => {
    const next = todo.shift();
    if (!next) return;
    roomImage(next[0], next[1], next[2], season);
    idle(step);
  };
  if (todo.length) idle(step);
}

export function RoomHD({ kind, level, seed, alt }: { kind: RoomKind; level: Level | null; seed: string; alt?: string }) {
  const season = useSeason(useToday());
  const url = roomImage(kind, level, seed, season);
  return url ? <img className="px-art room-img" src={url} alt={alt ?? ''} width={HD_W * 6} height={HD_H * 6} draggable={false} /> : null;
}

/** La scène d'une pièce : son décor, ses étincelles si elle est propre, ses animaux. En grand, le décor détaillé. */
export function RoomScene({ room, kind, pets, label, big = false }: { room: RoomState; kind: RoomKind; pets: Animal[]; today?: ISODate; label?: string; big?: boolean }) {
  const key = roomKey(room);
  return (
    <span className={'aptile-art' + (big ? ' big' : '')} role={label && !big ? 'img' : undefined} aria-label={big ? undefined : label}>
      <RoomHD kind={kind} level={room.level} seed={key} alt={big ? label : undefined} />
      {room.level === 'ok' ? (
        <>
          <span className="sparkle" style={{ left: `${18 + (hash(key) % 50)}%`, top: '48%' }} />
          <span className="sparkle" style={{ left: `${60 + (hash(key + 'b') % 30)}%`, top: '70%', animationDelay: '0.9s' }} />
        </>
      ) : null}
      {big && pets.length ? <RoomPets pets={pets} level={room.level} kind={kind} /> : null}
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
            aria-label={`${r.name} ${r.pct === null ? '- (aucune tâche)' : r.pct + ' %'}`}
            onClick={() => onOpen(r.id)}
          >
            <RoomScene room={r} kind={sceneKind(state, r)} pets={[]} />
            <span className="aptile-label">
              <span className="px aptile-name">{r.name}</span>{' '}
              <span className="px aptile-pct" style={{ color }}>{r.pct === null ? '-' : r.pct + ' %'}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Le bruit d'un animal, écrit en pixels au-dessus de sa tête, sans bulle : chaque lettre apparaît
 * l'une après l'autre puis bouge à sa façon (vague pour un miaou, tremblement pour la colère,
 * envol pour les z du dodo). Un pixel de lettre = un pixel de la pièce.
 */
function PetWord({ text, style, left, top }: { text: string; style: WordStyle; left: number; top: number }) {
  return (
    <span className={`petword ${style}`} aria-hidden="true" style={{ left: `${(left / HD_W) * 100}%`, top: `${(top / HD_H) * 100}%`, ['--px' as string]: `${100 / HD_W}cqw` } as CSSProperties}>
      {[...text].map((ch, i) => (
        <span key={i} className="petword-l" style={{ ['--i' as string]: i, ['--w' as string]: glyphWidth(ch) + 2 } as CSSProperties}>
          <Pixels id={`word-${style}-${ch}`} make={() => glyphArt(ch, style)} width={(glyphWidth(ch) + 2) * 3} />
        </span>
      ))}
    </span>
  );
}

/** La largeur d'un mot en pixels (lettres collées par leur contour). */
const wordWidth = (text: string) => [...text].reduce((a, ch) => a + glyphWidth(ch) + 1, 1);

const DUST = { rows: ['.ab.', 'abba', '.bb.'], pal: { a: '#9d96ad', b: '#6f6982' } };
const isNight = () => {
  const h = new Date().getHours();
  return h >= 23 || h < 7;
};

/**
 * Les animaux vivants d'une pièce, à l'échelle du décor. Chacun a son « cerveau » (petBrain) ;
 * une seule horloge les fait tous avancer, et on ne redessine que si quelque chose a bougé.
 */
function RoomPets({ pets, level, kind }: { pets: Animal[]; level: Level | null; kind: RoomKind }) {
  const still = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const brains = useRef(new Map<string, Brain>());
  const [, setTick] = useState(0);
  const perches = useMemo(() => perchesOf(kind), [kind]);
  const world = (id: string): World => ({
    perches,
    level,
    night: isNight(),
    others: () => [...brains.current.entries()].filter(([k]) => k !== id).map(([, b]) => ({ x: b.x, y: b.y })),
  });
  // Un cerveau par animal, gardé tant que la pièce est ouverte
  pets.forEach((a, i) => {
    if (!brains.current.has(a.id)) {
      let h = hash(a.id) ^ Date.now();
      const rand = () => {
        h = Math.imul(h ^ (h >>> 15), 2246822507);
        h = Math.imul(h ^ (h >>> 13), 3266489909);
        return ((h ^= h >>> 16) >>> 0) / 4294967296;
      };
      brains.current.set(a.id, new Brain(a.species, world(a.id), rand, { x: 14 + ((i * 23 + (hash(a.id) % 9)) % 38), y: FLOOR_WALK.y0 + 2 + ((i * 3) % 5) }));
    }
  });
  useEffect(() => {
    for (const [id, b] of brains.current) b.setWorld(world(id));
  }, [level, perches]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (still) return;
    let last = performance.now();
    let prev = '';
    let nightCheck = 0;
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      if (document.hidden) return;
      nightCheck += dt;
      if (nightCheck > 30_000) {
        nightCheck = 0;
        for (const [id, b] of brains.current) b.setWorld(world(id));
      }
      let sig = '';
      for (const b of brains.current.values()) {
        b.tick(dt);
        const v = b.view();
        sig += `${v.x},${v.y},${v.dir},${v.name},${v.k},${v.soundKey},${v.sound ? 1 : 0},${v.prop ? v.prop.x + ':' + v.prop.k : ''};`;
      }
      if (sig !== prev) {
        prev = sig;
        setTick((t) => t + 1);
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [still]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = pets
    .map((a) => ({ a, b: brains.current.get(a.id)! }))
    .filter((x) => x.b)
    .map(({ a, b }) => ({ a, b, v: b.view() }))
    .sort((p, q) => (p.v.up ? 100 : 0) + p.v.y - ((q.v.up ? 100 : 0) + q.v.y));
  return (
    <>
      {list.map(({ a, v }) =>
        v.prop ? (
          <span key={a.id + '-mouton'} className="livepet dust" style={{ left: `${((v.prop.x - 2) / HD_W) * 100}%`, top: `${((v.prop.y - 3) / HD_H) * 100}%`, width: `${(4 / HD_W) * 100}%` }}>
            <span className="livepet-sprite" style={{ transform: `rotate(${v.prop.k * 90}deg)` }}>
              <Pixels id="dust-bunny" make={() => DUST} width={16} />
            </span>
          </span>
        ) : null,
      )}
      {list.map(({ a, b, v }) => {
        const name = still ? (level === 'ok' || level === null ? 'pain' : 'assis') : v.name;
        const k = still ? 0 : v.k;
        return (
          <button
            key={a.id}
            type="button"
            className="livepet"
            aria-label={`Caresser ${a.name}`}
            title={a.name}
            onClick={(e) => {
              e.stopPropagation();
              b.touch();
              setTick((t) => t + 1);
            }}
            style={{ left: `${((v.x - ANCHOR_X) / HD_W) * 100}%`, top: `${((v.y - ANCHOR_Y) / HD_H) * 100}%`, width: `${(SW / HD_W) * 100}%`, zIndex: (v.up ? 100 : 0) + v.y } as CSSProperties}
          >
            <span className="livepet-sprite" style={{ transform: v.dir < 0 ? 'scaleX(-1)' : undefined }}>
              <Pixels id={`small-${a.species}-${a.fur}-${name}-${k}`} make={() => smallPetArt(a.fur, name, k, a.species)} width={SW * 4} label={a.name} />
            </span>
          </button>
        );
      })}
      {list.map(({ a, v }) => {
        if (still || !v.sound) return null;
        const w = wordWidth(v.sound.text);
        const head = v.x + v.dir * 4;
        const low = v.name === 'dodo' || v.name === 'pain' || v.name === 'dos' || v.name === 'petrit';
        const left = Math.max(1, Math.min(HD_W - 1 - w, Math.round(head - w / 2)));
        const top = Math.max(1, v.y - (low ? 11 : 16) - 10);
        return <PetWord key={`${a.id}-${v.soundKey}`} text={v.sound.text} style={v.sound.style} left={left} top={top} />;
      })}
    </>
  );
}
