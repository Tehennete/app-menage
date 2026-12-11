import { type CSSProperties, useMemo } from 'react';
import type { Animal, ISODate } from '../engine/types';
import type { RoomState } from '../engine/engine';
import { ROOM_W, roomArt, roomKind } from './apartmentArt';
import { AnimalAvatar, LEVEL_COLOR } from './common';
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
  // Chaque animal choisit une pièce pour la journée, de préférence une pièce propre
  const placed = useMemo(() => {
    const out = new Map<string, Animal[]>();
    const withTasks = rooms.filter((r) => r.pct !== null);
    const clean = withTasks.filter((r) => r.level === 'ok');
    const pool = clean.length ? clean : withTasks.length ? withTasks : rooms;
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
              {pets.map((a, i) => {
                const sleeping = kind === 'chambre' || kind === 'salon' ? i === 0 : hash(a.id + today) % 3 === 0;
                const style = {
                  '--walk-from': `${8 + (hash(a.id) % 20)}%`,
                  '--walk-to': `${55 + (hash(a.id + 'x') % 25)}%`,
                  '--walk-time': `${7 + (hash(a.id) % 5)}s`,
                  bottom: `${8 + i * 9}%`,
                  left: sleeping ? `${30 + i * 20}%` : undefined,
                } as CSSProperties;
                return (
                  <span key={a.id} className={'roompet' + (sleeping ? ' sleeping' : ' walking')} style={style} title={a.name}>
                    <span className="roompet-sprite"><AnimalAvatar animal={a} size={30} mood={sleeping ? 'sleep' : 'ok'} label={a.name} /></span>
                    {sleeping ? <span className="zzz" aria-hidden="true">z</span> : null}
                  </span>
                );
              })}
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

