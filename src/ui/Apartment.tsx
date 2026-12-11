import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import type { Animal, AppState, ISODate, Level } from '../engine/types';
import type { RoomState } from '../engine/engine';
import { type RoomKind, kindOf } from './roomKinds';
import { LEVEL_COLOR } from './common';
import { PET_W, behaviors, nextBehavior, petArtHD } from './catMotion';
import { type WordStyle, glyphArt, glyphWidth } from './pixelWords';
import { HD_H, HD_W, roomArtHD } from './roomHD';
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

const hdCache = new Map<string, string>();

/** La pièce dessinée en détail (64 × 48), rendue une fois en image et gardée en mémoire. */
function roomImage(kind: RoomKind, level: Level | null, seed: string): string | null {
  const id = `${kind}-${level ?? 'none'}-${seed}`;
  let url = hdCache.get(id);
  if (url) return url;
  const a = roomArtHD(kind, level, seed);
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
  return url;
}

export function RoomHD({ kind, level, seed }: { kind: RoomKind; level: Level | null; seed: string }) {
  const url = roomImage(kind, level, seed);
  return url ? <img className="px-art room-img" src={url} alt="" width={HD_W * 6} height={HD_H * 6} draggable={false} /> : null;
}

/** La scène d'une pièce : son décor, ses étincelles si elle est propre, ses animaux. En grand, le décor détaillé. */
export function RoomScene({ room, kind, pets, label, big = false }: { room: RoomState; kind: RoomKind; pets: Animal[]; today?: ISODate; label?: string; big?: boolean }) {
  const key = roomKey(room);
  return (
    <span className={'aptile-art' + (big ? ' big' : '')} role={label ? 'img' : undefined} aria-label={label}>
      <RoomHD kind={kind} level={room.level} seed={key} />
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

/**
 * Le bruit d'un animal, écrit en pixels au-dessus de sa tête, sans bulle : chaque lettre apparaît
 * l'une après l'autre puis bouge à sa façon (vague pour un miaou, tremblement pour la colère,
 * envol pour les z du dodo).
 */
function PetWord({ text, style, at, px }: { text: string; style: WordStyle; at: { left: number; bottom: number }; px: number }) {
  // Un pixel de police = un pixel de l'animal : la taille suit celle de la pièce (unités cqw en CSS)
  return (
    <span
      className={`petword ${style}`}
      aria-hidden="true"
      style={{ left: `${(at.left / HD_W) * 100}%`, bottom: `${(at.bottom / HD_H) * 100}%`, ['--px' as string]: `${(px / HD_W) * 100}cqw` } as CSSProperties}
    >
      {[...text].map((ch, i) => (
        <span key={i} className="petword-l" style={{ ['--i' as string]: i, ['--w' as string]: glyphWidth(ch) + 2 } as CSSProperties}>
          <Pixels id={`word-${style}-${ch}`} make={() => glyphArt(ch, style)} width={(glyphWidth(ch) + 2) * 3} />
        </span>
      ))}
    </span>
  );
}

/** La largeur d'un mot en pixels de police (lettres collées par leur contour). */
const wordWidth = (text: string) => [...text].reduce((a, ch) => a + glyphWidth(ch) + 1, 1);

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
  // Plus loin dans la pièce (plus haut sur le sol), un peu plus petit
  const sc = LIVE_SCALE * (1 - index * 0.1);
  const ground = 2 + index * 8;
  const maxX = HD_W - (PET_W + 2) * sc;
  const [st, setSt] = useState(() => ({ n: 0, beh: nextBehavior(level, rand, night()), i: 0, x: Math.round(((index * 0.38 + 0.1 + (hash(animal.id) % 10) / 100) % 1) * maxX), dir: hash(animal.id) % 2 ? 1 : -1 }));
  useEffect(() => {
    if (still) return;
    const b = list[st.beh];
    const t = window.setTimeout(() => {
      setSt((cur) => {
        const beh = list[cur.beh];
        let { x, dir } = cur;
        if (beh.move) {
          x += beh.move * dir * sc;
          if (x < 0 || x > maxX) {
            if (beh.move > 0) dir = -dir as 1 | -1;
            x = Math.max(0, Math.min(maxX, x));
          }
        }
        if (cur.i + 1 < beh.frames.length) return { ...cur, i: cur.i + 1, x, dir };
        const next = nextBehavior(level, rand, night());
        return { n: cur.n + 1, beh: next, i: 0, x, dir: next === 'marche' && rand() < 0.4 ? (-dir as 1 | -1) : dir };
      });
    }, b.ms);
    return () => window.clearTimeout(t);
  }, [st, list, level, rand, still, maxX, sc]);

  const b = list[st.beh];
  const frame = still ? (level === 'ok' || level === null ? 'dodo:0' : 'assis:0:ouvert') : b.frames[st.i];
  const style = {
    left: `${(st.x / HD_W) * 100}%`,
    bottom: `${(ground / HD_H) * 100}%`,
    width: `${(((PET_W + 2) * sc) / HD_W) * 100}%`,
    zIndex: 10 - index,
  } as CSSProperties;
  // Le mot s'écrit au-dessus de la tête, sans sortir de la pièce
  const sound = !still && b.sound && st.i > 0 && st.i < (b.sound.until ?? Infinity) ? b.sound : null;
  let at = { left: 0, bottom: 0 };
  if (sound) {
    const w = wordWidth(sound.text) * sc;
    const head = st.x + (st.dir > 0 ? 18 : 12) * sc;
    at = { left: Math.max(1, Math.min(HD_W - 1 - w, head - w / 2)), bottom: ground + (sound.style === 'dodo' ? 9 : 15) * sc };
  }
  return (
    <>
      <span className="livepet" style={style} title={animal.name}>
        <span className="livepet-sprite" style={{ transform: st.dir < 0 ? 'scaleX(-1)' : undefined }}>
          <Pixels id={`live-${animal.species}-${animal.fur}-${frame}`} make={() => petArtHD(animal.fur, frame, animal.species)} width={(PET_W + 2) * 4} label={animal.name} />
        </span>
      </span>
      {sound ? <PetWord key={`${st.beh}-${st.n}`} text={sound.text} style={sound.style} at={at} px={sc} /> : null}
    </>
  );
}
