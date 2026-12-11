import { type CSSProperties, useMemo } from 'react';
import type { Animal, ISODate, Level } from '../engine/types';
import type { RoomState } from '../engine/engine';
import { ROOM_W, roomArt, roomKind } from './apartmentArt';
import { LEVEL_COLOR } from './common';
import { attitude, petArt, poseSize, type Pose } from './petArt';
import { Pixels } from './sprites';

/** Petit hachage stable, pour placer les animaux toujours de la même façon un jour donné. */
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

interface Props {
  rooms: RoomState[];
  selectedId: string | null | undefined;
  onSelect: (id: string | null) => void;
  animals: Animal[];
  today: ISODate;
}

/** Le plan de l'appartement : une petite scène par pièce, qui se salit ou brille selon son état. */
export function Apartment({ rooms, selectedId, onSelect, animals, today }: Props) {
  const placed = useMemo(() => {
    const out = new Map<string, Animal[]>();
    // Chacun choisit sa pièce du jour : son attitude dira si elle est propre ou non
    const withTasks = rooms.filter((r) => r.pct !== null);
    const pool = withTasks.length ? withTasks : rooms;
    for (const a of animals) {
      const r = pool[hash(a.id + today) % pool.length];
      if (!r) continue;
      const key = r.id ?? 'global';
      out.set(key, [...(out.get(key) ?? []), a]);
    }
    return out;
  }, [rooms, animals, today]);

  return (
    <div className="apartment" role="group" aria-label="Plan de l'appartement">
      {rooms.map((r) => {
        const key = r.id ?? 'global';
        const kind = r.id === null ? 'logement' : roomKind(r.name);
        const sel = selectedId !== undefined ? r.id === selectedId : false;
        const color = r.level ? LEVEL_COLOR[r.level] : 'var(--muted)';
        const pets = placed.get(key) ?? [];
        return (
          <button
            type="button"
            key={key}
            className={'aptile' + (sel ? ' sel' : '') + (r.pct === null ? ' empty-room' : '')}
            aria-pressed={sel}
            aria-label={`${r.name} : ${r.pct === null ? 'aucune tâche' : r.pct + ' %'}`}
            onClick={() => onSelect(r.id)}
          >
            <span className="aptile-art">
              <Pixels id={`room-${kind}-${r.level ?? 'none'}-${key}`} make={() => roomArt(kind, r.level, key)} width={ROOM_W * 4} />
              {r.level === 'ok' ? (
                <>
                  <span className="sparkle" style={{ left: `${18 + (hash(key) % 50)}%`, top: '48%' }} />
                  <span className="sparkle" style={{ left: `${60 + (hash(key + 'b') % 30)}%`, top: '70%', animationDelay: '0.9s' }} />
                </>
              ) : null}
              {pets.map((a, i) => <RoomPet key={a.id} animal={a} level={r.level} index={i} today={today} cozy={kind === 'chambre' || kind === 'salon'} />)}
            </span>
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


/** Un animal en pied dans une pièce, à la même échelle qu'elle, avec une attitude selon la propreté. */
function RoomPet({ animal, level, index, today, cozy }: { animal: Animal; level: Level | null; index: number; today: ISODate; cozy: boolean }) {
  const h = hash(animal.id + today);
  const mood = attitude(level, cozy ? index === 0 : h % 3 === 0);
  const [a, b]: [Pose, Pose | null] =
    mood === 'balade' ? ['marche', 'marche2'] : mood === 'regarde' ? ['assis', 'assis2'] : mood === 'herisse' ? ['herisse', null] : ['dodo', null];
  const { w } = poseSize(a);
  const width = (w / ROOM_W) * 100;
  const x = 8 + ((h >> 3) % Math.max(1, Math.round(84 - width)));
  const style = {
    width: `${width}%`,
    bottom: `${4 + index * 7}%`,
    left: mood === 'balade' ? undefined : `${Math.min(96 - width, x + index * 12)}%`,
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
