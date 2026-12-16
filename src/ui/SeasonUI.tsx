import { useEffect } from 'react';
import type { ISODate } from '../engine/types';
import { Icon, Pixels } from './sprites';
import { ARENA_ORDER, DECOS, type DecoChoice, SEASONS, type Season, type SeasonChoice, seasonDates, seasonDef, seasonFor, seasonOn, setDecoChoice, setSeasonArena, setSeasonChoice, useDecoChoice, useSeasonArena, useSeasonChoice } from './season';

type Art = { rows: string[]; pal: Record<string, string> };
/** Ce qui flotte derrière les cartes, en haut de l'écran. */
const DRIFT: Record<Season, { art: Art[]; n: number }> = {
  noel: { art: [{ rows: ['.w.', 'www', '.w.'], pal: { w: '#ffffff' } }, { rows: ['w'], pal: { w: '#dfe9fb' } }, { rows: ['w.w', '.w.', 'w.w'], pal: { w: '#eef4ff' } }], n: 12 },
  valentin: { art: [{ rows: ['h.h', 'hhh', '.h.'], pal: { h: '#ff6b9a' } }, { rows: ['h.h', 'hhh', '.h.'], pal: { h: '#ffb3c7' } }], n: 8 },
  printemps: { art: [{ rows: ['pp', '.p'], pal: { p: '#ffb7d0' } }, { rows: ['p'], pal: { p: '#ffd9e6' } }, { rows: ['p.', 'pp'], pal: { p: '#ff9ec4' } }], n: 10 },
  automne: { art: [{ rows: ['ab', '.a'], pal: { a: '#d9822b', b: '#b85c1e' } }, { rows: ['a.', 'ba'], pal: { a: '#c9a227', b: '#a8741a' } }, { rows: ['.a', 'ab'], pal: { a: '#e8a04a', b: '#b85c1e' } }], n: 9 },
  ete: { art: [{ rows: ['y'], pal: { y: '#ffe98a' } }, { rows: ['y'], pal: { y: '#d6ff8a' } }], n: 9 },
  halloween: { art: [{ rows: ['k...k', 'kk.kk', '.kkk.'], pal: { k: '#6a5490' } }], n: 3 },
};

/** Le ciel de saison : quelques flocons, pétales, feuilles, cœurs, lucioles ou chauves-souris, derrière les cartes. */
export function SeasonSky({ season }: { season: Season | null }) {
  // Les couleurs du thème sont posées sur la page entière, et la barre du téléphone suit le fond
  useEffect(() => {
    const root = document.documentElement;
    if (season) root.dataset.season = season;
    else delete root.dataset.season;
    const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
    if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
  }, [season]);
  // Le décor des cadres : dessiné à la demande, rangé dans une feuille de style à part, retiré hors saison
  const deco = useDecoChoice();
  useEffect(() => {
    const root = document.documentElement;
    if (!season || deco === 'off') {
      delete root.dataset.deco;
      document.getElementById('season-deco')?.remove();
      return;
    }
    let live = true;
    void import('./seasonDeco').then(({ decoCss }) => {
      if (!live) return;
      let sheet = document.getElementById('season-deco');
      if (!sheet) {
        sheet = document.createElement('style');
        sheet.id = 'season-deco';
        document.head.appendChild(sheet);
      }
      sheet.textContent = decoCss(season, deco);
      root.dataset.deco = deco;
    });
    return () => {
      live = false;
    };
  }, [season, deco]);
  if (!season) return null;
  const { art, n } = DRIFT[season];
  const drift = seasonDef(season).drift;
  return (
    <div className={'season-sky ' + drift} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => {
        const a = art[i % art.length];
        const style = {
          '--x': `${(i * 37 + 9) % 97}%`,
          '--y': `${8 + ((i * 53) % 150)}px`,
          '--d': `${drift === 'fly' ? 17 + i * 6 : drift === 'twinkle' ? 4 + (i % 4) : 10 + ((i * 7) % 9)}s`,
          '--w': `${-(i * 2.3).toFixed(1)}s`,
          '--sway': `${((i % 3) - 1) * 16}px`,
        } as React.CSSProperties;
        return (
          <span key={season + i} style={style}>
            <Pixels id={`saison-${season}-${i % art.length}`} make={() => a} width={a.rows[0].length * 3} />
          </span>
        );
      })}
    </div>
  );
}

const choiceLabel = (c: SeasonChoice, today: ISODate): [string, string] => {
  if (c === 'off') return ['Sans thème', 'les couleurs habituelles'];
  if (c === 'auto') {
    const now = seasonOn(today);
    return ['Selon la date', now ? `en ce moment : ${seasonDef(now).label}` : 'aucun thème en ce moment'];
  }
  return [seasonDef(c).label, seasonDates(seasonDef(c))];
};

/** L'arène : une barre pour passer d'un thème et d'un décor à l'autre en se promenant dans l'app, le temps de les comparer. */
export function SeasonArena({ today }: { today: ISODate }) {
  const on = useSeasonArena();
  const choice = useSeasonChoice();
  const deco = useDecoChoice();
  // Tant que l'arène est ouverte, les pages gardent de la place en bas pour qu'elle ne cache pas leur fin
  useEffect(() => {
    if (!on) return;
    document.documentElement.dataset.arena = '1';
    return () => {
      delete document.documentElement.dataset.arena;
    };
  }, [on]);
  if (!on) return null;
  const themed = seasonFor(choice, today) !== null;
  const decoNow = DECOS.find((d) => d.id === deco);
  const i = ARENA_ORDER.indexOf(choice);
  const go = (d: number) => setSeasonChoice(ARENA_ORDER[(i + d + ARENA_ORDER.length) % ARENA_ORDER.length]);
  const [label, sub] = choiceLabel(choice, today);
  return (
    <div className="arenabar" role="group" aria-label="Arène des thèmes de saison">
      <div className="arenabar-line">
        <button type="button" className="sq" aria-label="Thème précédent" onClick={() => go(-1)}>‹</button>
        <span className="arenabar-text" role="status">
          <b className="px">{label}</b>
          <span className="sub">{sub} · {i + 1}/{ARENA_ORDER.length}</span>
        </span>
        <button type="button" className="sq" aria-label="Thème suivant" onClick={() => go(1)}>›</button>
        <button type="button" className="sq small" aria-label="Fermer l'arène" onClick={() => { setSeasonChoice('auto'); setSeasonArena(false); }}><Icon name="close" size={12} /></button>
      </div>
      {themed ? (
        <div className="arenabar-line" role="group" aria-label="Décor des cadres">
          {DECOS.map((d) => (
            <button key={d.id} type="button" className={'pill arenabar-deco' + (deco === d.id ? ' on' : '')} aria-pressed={deco === d.id} aria-label={`Décor ${d.letter} : ${d.label}`} onClick={() => setDecoChoice(d.id)}>{d.letter}</button>
          ))}
          <span className="arenabar-text sub" role="status">{decoNow ? <><b>{decoNow.label}</b>{decoNow.about}</> : 'Sans décor sur les cadres'}</span>
        </div>
      ) : null}
    </div>
  );
}

/** Réglages : le thème de saison et le décor des cadres sur cet appareil, et l'entrée de l'arène. */
export function SeasonSettings({ today, onArena }: { today: ISODate; onArena: () => void }) {
  const choice = useSeasonChoice();
  const deco = useDecoChoice();
  return (
    <div className="col tight">
      <label className="col tight">
        <span className="field-label">Thème de saison (sur cet appareil)</span>
        <select className="input" aria-label="Thème de saison" value={choice} onChange={(e) => setSeasonChoice(e.target.value as SeasonChoice)}>
          <option value="auto">Selon la date</option>
          <option value="off">Jamais</option>
          {SEASONS.map((s) => <option key={s.id} value={s.id}>Toujours {s.label}</option>)}
        </select>
      </label>
      <span className="hint">{choice === 'auto' ? `Six thèmes dans l'année, deux à trois semaines chacun : ${SEASONS.map((s) => `${s.label} (${seasonDates(s)})`).join(', ')}.` : choiceLabel(choice, today)[1] + '.'}</span>
      {choice !== 'off' ? (
        <label className="col tight">
          <span className="field-label">Décor des cadres pendant un thème</span>
          <select className="input" aria-label="Décor des cadres" value={deco} onChange={(e) => setDecoChoice(e.target.value as DecoChoice)}>
            {DECOS.map((d) => <option key={d.id} value={d.id}>{d.label} : {d.about}</option>)}
            <option value="off">Aucun : seulement les couleurs</option>
          </select>
        </label>
      ) : null}
      <button type="button" className="btn with-icon center" onClick={() => { setSeasonArena(true); onArena(); }}>
        <Icon name="today" size={16} /> Essayer les thèmes et les décors
      </button>
    </div>
  );
}
