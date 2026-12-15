/*
 * Ce que fait un animal dans une pièce, image par image : il choisit un but (aller quelque part,
 * sauter sur le canapé, chasser un mouton de poussière, dormir), puis l'enchaîne avec des
 * mouvements naturels : il accélère et ralentit, ses pattes suivent la distance parcourue
 * (pas de glissade), il se ramasse avant de sauter et amortit en retombant, et il ne refait
 * jamais exactement la même chose au même rythme.
 */
import type { Level } from '../engine/types';
import type { WordStyle } from './pixelWords';
import { FLOOR_WALK, type Perch } from './roomHD';
import type { Species } from './petSmall';

/** Ce que chacun dit quand il est fâché. */
const ANGRY: Record<Species, string> = { chat: 'pfff !', chien: 'grrr', lapin: 'tap tap !', rongeur: 'couic !', oiseau: 'cui !', tortue: '...' };

export interface Sound {
  text: string;
  style: WordStyle;
}

export interface World {
  perches: Perch[];
  level: Level | null;
  night: boolean;
  /** Où sont les autres animaux, pour ne pas s'empiler. */
  others: () => { x: number; y: number }[];
}

export interface View {
  x: number;
  y: number;
  dir: 1 | -1;
  name: string;
  k: number;
  sound: Sound | null;
  /** Change à chaque nouveau bruit, pour relancer l'animation des lettres. */
  soundKey: number;
  prop: { x: number; y: number; k: number } | null;
  /** Posé sur un meuble (ou en l'air), pour l'ordre d'affichage. */
  up: boolean;
}

type Frame = [string, number, number]; // pose, phase, durée (ms)

type Step =
  | { t: 'anim'; frames: Frame[]; sound?: Sound; soundFrom?: number; back?: number }
  | { t: 'go'; to: [number, number]; run?: boolean; sniff?: boolean }
  | { t: 'jump'; to: [number, number]; perch: number | null; small?: boolean }
  | { t: 'face'; dir: 1 | -1 }
  | { t: 'prop'; x: number; y: number }
  | { t: 'kick' };

const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);

export class Brain {
  x: number;
  y: number;
  dir: 1 | -1;
  perch: number | null = null;
  private queue: Step[] = [];
  private step: Step | null = null;
  private t = 0;
  private name = 'debout';
  private k = 0;
  private sound: Sound | null = null;
  private soundKey = 0;
  private prop: { x: number; y: number; k: number; vx: number; life: number } | null = null;
  // Trajet en cours
  private from: [number, number] = [0, 0];
  private dur = 0;
  private dist = 0;
  private sleeping = false;
  private sinceDecision = 0;

  constructor(
    readonly species: Species,
    private world: World,
    private rand: () => number,
    start: { x: number; y: number },
  ) {
    this.x = start.x;
    this.y = start.y;
    this.dir = rand() < 0.5 ? 1 : -1;
  }

  /** Grimpe partout (chat, oiseau) ; les autres restent au sol ou sur les meubles bas. */
  private get climber(): boolean {
    return this.species === 'chat' || this.species === 'oiseau';
  }

  /** Ce meuble lui est-il accessible ? (La tortue et le hamster restent par terre.) */
  private canUse(p: Perch): boolean {
    if (this.species === 'tortue' || this.species === 'rongeur') return false;
    return this.climber || p.dog;
  }

  setWorld(w: World) {
    const changed = w.level !== this.world.level || w.night !== this.world.night;
    this.world = w;
    // L'état de la pièce change : il réagit sans attendre la fin de ce qu'il fait (sauf en plein saut)
    if (changed && this.step?.t !== 'jump') {
      this.queue = [];
      this.step = null;
    }
  }

  view(): View {
    return {
      x: Math.round(this.x),
      y: Math.round(this.y),
      dir: this.dir,
      name: this.name,
      k: this.k,
      sound: this.sound,
      soundKey: this.soundKey,
      prop: this.prop ? { x: Math.round(this.prop.x), y: Math.round(this.prop.y), k: this.prop.k } : null,
      up: this.perch !== null || this.step?.t === 'jump',
    };
  }

  /** On le touche : il réagit tout de suite. */
  touch() {
    if (this.step?.t === 'jump') return;
    this.queue = [];
    this.step = null;
    const dog = !this.climber;
    if (this.sleeping) {
      this.sleeping = false;
      this.plan([
        { t: 'anim', frames: [['pain', 2, 500], ['pain', 0, 400], ['pain', 2, 300]] },
        { t: 'anim', frames: [['etire', 0, 650], ['etire', 1, 500]], sound: dog ? undefined : { text: 'miaou', style: 'miaou' } },
        ...this.idle(),
      ]);
      return;
    }
    const r = this.rand();
    if (dog) {
      this.plan([
        { t: 'anim', frames: this.loop([['salut', 0, 140], ['salut', 1, 140]], 6), sound: { text: 'ouaf !', style: 'ouaf' } },
        ...(r < 0.5 ? this.zoomies() : [{ t: 'anim', frames: this.loop([['dos', 0, 260], ['dos', 1, 260]], 5), sound: { text: '♥', style: 'tendresse' } } as Step]),
      ]);
    } else if (r < 0.55) {
      this.plan([
        { t: 'anim', frames: [['assis', 3, 220], ['pain', 2, 200]] },
        { t: 'anim', frames: this.loop([['dos', 0, 320], ['dos', 1, 320]], 5), sound: { text: 'prrr ♥', style: 'tendresse' } },
        { t: 'anim', frames: [['pain', 2, 300], ['assis', 3, 500]] },
      ]);
    } else {
      this.plan([{ t: 'anim', frames: this.loop([['petrit', 0, 220], ['petrit', 1, 220]], 7), sound: { text: 'prrr', style: 'ronron' } }, { t: 'anim', frames: [['assis', 3, 600], ['assis', 0, 400]] }]);
    }
  }

  tick(dt: number) {
    let budget = Math.min(dt, 250);
    while (budget > 0) {
      if (!this.step) this.next();
      const s = this.step!;
      const used = this.run(s, budget);
      budget -= used;
      if (used === 0) break;
    }
    if (this.prop) {
      this.prop.life -= dt;
      this.prop.x += this.prop.vx * (dt / 1000);
      this.prop.vx *= Math.pow(0.12, dt / 1000);
      if (Math.abs(this.prop.vx) > 2) this.prop.k = (this.prop.k + 1) % 4;
      if (this.prop.life <= 0) this.prop = null;
    }
  }

  /* ---------- Exécution d'une étape ---------- */

  private run(s: Step, budget: number): number {
    switch (s.t) {
      case 'face':
        this.dir = s.dir;
        this.finish();
        return 1;
      case 'prop':
        this.prop = { x: s.x, y: s.y, k: 0, vx: 0, life: 6000 };
        this.finish();
        return 1;
      case 'kick':
        if (this.prop) {
          this.prop.vx = this.dir * (26 + this.rand() * 14);
          this.prop.life = 1800;
        }
        this.finish();
        return 1;
      case 'anim': {
        const total = s.frames.reduce((a, f) => a + f[2], 0);
        const left = total - this.t;
        const use = Math.min(budget, left);
        this.t += use;
        let acc = 0;
        let idx = 0;
        for (; idx < s.frames.length; idx++) {
          acc += s.frames[idx][2];
          if (this.t < acc) break;
        }
        const f = s.frames[Math.min(idx, s.frames.length - 1)];
        this.name = f[0];
        this.k = f[1];
        if (s.back) this.x = Math.max(FLOOR_WALK.x0, Math.min(FLOOR_WALK.x1, this.x - this.dir * s.back * (use / total)));
        this.sound = s.sound && idx >= (s.soundFrom ?? 0) ? s.sound : null;
        if (this.t >= total) this.finish();
        return use || 1;
      }
      case 'go': {
        if (this.t === 0) {
          this.from = [this.x, this.y];
          const dx = s.to[0] - this.x;
          const dy = s.to[1] - this.y;
          this.dist = Math.hypot(dx, dy);
          const speed = (s.run ? 38 : s.sniff ? 7 : 13 + this.rand() * 3) * (this.species === 'tortue' ? 0.35 : 1);
          // Un peu plus long que la vitesse de croisière : on démarre et on s'arrête en douceur
          this.dur = (this.dist / speed) * 1000 * (s.run ? 1.15 : 1.3);
          if (Math.abs(dx) > 0.5) this.dir = dx > 0 ? 1 : -1;
          if (this.dist < 0.5) {
            this.finish();
            return 1;
          }
        }
        const use = Math.min(budget, this.dur - this.t);
        this.t += use;
        const u = Math.min(1, this.t / this.dur);
        const e = s.run ? Math.min(1, u * 1.1) ** 0.9 : ease(u);
        this.x = this.from[0] + (s.to[0] - this.from[0]) * e;
        this.y = this.from[1] + (s.to[1] - this.from[1]) * e;
        // Les pattes avancent avec la distance parcourue : pas de glissade
        const travelled = this.dist * e;
        if (s.sniff) {
          this.name = 'renifle';
          this.k = Math.floor(travelled / 1.5) % 2;
        } else {
          this.name = s.run ? 'trot' : 'marche';
          this.k = Math.floor(travelled / (s.run ? 3.2 : 1.6)) % 4;
        }
        this.sound = null;
        if (u >= 1) {
          this.name = 'debout';
          this.k = 0;
          this.finish();
        }
        return use || 1;
      }
      case 'jump': {
        const crouch = s.small ? 140 : 300;
        const dy = s.to[1] - this.y;
        const flight = (s.small ? 260 : 330) + Math.abs(this.t === 0 ? dy : s.to[1] - this.from[1]) * 9;
        const land = 170;
        if (this.t === 0) {
          this.from = [this.x, this.y];
          if (Math.abs(s.to[0] - this.x) > 0.5) this.dir = s.to[0] > this.x ? 1 : -1;
        }
        const total = crouch + flight + land;
        const use = Math.min(budget, total - this.t);
        this.t += use;
        if (this.t < crouch) {
          this.name = 'guette';
          this.k = 0;
        } else if (this.t < crouch + flight) {
          const u = (this.t - crouch) / flight;
          const [x0, y0] = this.from;
          const [x1, y1] = s.to;
          // En montant : juste au-dessus de l'arrivée ; en descendant : un petit élan au départ.
          // Jamais assez haut pour sortir du cadre.
          const peak = Math.max(13, s.small ? Math.min(y0, y1) - 3 : y1 < y0 ? y1 - 3 : y0 - 2);
          // Parabole passant par le départ, le sommet et l'arrivée
          const yMid = peak;
          const a = 2 * y0 - 4 * yMid + 2 * y1;
          const b = -3 * y0 + 4 * yMid - y1;
          this.x = x0 + (x1 - x0) * u;
          this.y = y0 + b * u + a * u * u;
          this.name = 'bond';
          this.k = 0;
          this.perch = null;
        } else {
          this.x = s.to[0];
          this.y = s.to[1];
          this.perch = s.perch;
          this.name = 'atterrit';
          this.k = 0;
        }
        this.sound = null;
        if (this.t >= total) {
          this.name = 'debout';
          this.finish();
        }
        return use || 1;
      }
    }
  }

  private finish() {
    this.step = this.queue.shift() ?? null;
    this.t = 0;
    if (this.step?.t === 'anim' && this.step.sound) this.soundKey++;
  }

  private plan(steps: Step[]) {
    this.queue.push(...steps);
    if (!this.step) this.finish();
  }

  /* ---------- Choisir quoi faire ---------- */

  private next() {
    this.sinceDecision++;
    const w = this.world;
    const dog = !this.climber;
    const sleepy = w.night || w.level === null;
    this.sleeping = false;
    if (sleepy) return this.plan(this.goSleep());
    const pick = (table: [() => Step[], number][]) => {
      let r = this.rand() * table.reduce((a, [, wgt]) => a + wgt, 0);
      for (const [f, wgt] of table) if ((r -= wgt) < 0) return f();
      return table[0][0]();
    };
    if (this.perch !== null) {
      // Sur un meuble : on profite un moment, puis on redescend
      const cozy = w.perches[this.perch]?.cozy;
      return this.plan(
        pick([
          [() => this.jumpDown(), 3],
          [() => this.idle(), 3],
          [() => this.shortWalk(), 1.5],
          [() => this.nap(), cozy ? 2 : 0.5],
          [() => (dog ? this.idle() : this.knead()), cozy && !dog ? 1.5 : 0],
          [() => (dog ? this.idle() : this.groom()), 1.5],
        ]),
      );
    }
    const level = w.level ?? 'ok';
    if (dog) {
      const table: Record<Level, [() => Step[], number][]> = {
        ok: [[() => this.wander(), 4], [() => this.sniffAround(), 3], [() => this.idle(), 2], [() => this.nap(), 1.5], [() => this.playBow(), 1], [() => this.shake(), 1], [() => this.bark(), 0.8], [() => this.climb(), 1]],
        todo: [[() => this.sniffAround(), 4], [() => this.bark(), 2], [() => this.wander(), 2], [() => this.idle(), 1]],
        urgent: [[() => this.growl(), 3], [() => this.bark(), 2], [() => this.wander(true), 2]],
      };
      return this.plan(pick(table[level]));
    }
    const table: Record<Level, [() => Step[], number][]> = {
      ok: [[() => this.wander(), 4], [() => this.idle(), 3], [() => this.groom(), 2], [() => this.loaf(), 1.5], [() => this.climb(), 3], [() => this.nap(), 1], [() => this.stretch(), 1], [() => this.meow(), 0.8], [() => this.zoomies(), 0.6], [() => this.itch(), 1]],
      todo: [[() => this.pounce(), 4], [() => this.wander(), 2], [() => this.idle(), 1], [() => this.itch(), 1], [() => this.climb(), 1]],
      urgent: [[() => this.hiss(), 3], [() => this.climb(), 2], [() => this.wander(true), 1.5], [() => this.meow(), 1]],
    };
    this.plan(pick(table[level]));
  }

  /* ---------- Les comportements ---------- */

  private between = (a: number, b: number) => a + this.rand() * (b - a);
  private loop = (frames: Frame[], n: number): Frame[] => Array.from({ length: n }, () => frames).flat();

  /** Un endroit libre au sol, loin des autres. */
  private floorSpot(): [number, number] {
    const others = this.world.others();
    let best: [number, number] = [this.x, this.y];
    let score = -1;
    for (let i = 0; i < 4; i++) {
      const c: [number, number] = [Math.round(this.between(FLOOR_WALK.x0 + 6, FLOOR_WALK.x1 - 6)), Math.round(this.between(FLOOR_WALK.y0, FLOOR_WALK.y1))];
      const d = Math.min(99, ...others.map((o) => Math.hypot(o.x - c[0], (o.y - c[1]) * 2)));
      const far = Math.abs(c[0] - this.x);
      const sc = d + (far > 10 ? 5 : 0);
      if (sc > score) {
        score = sc;
        best = c;
      }
    }
    return best;
  }

  /** De petites attentes, différentes à chaque fois : clignement, queue qui bouge, regard en l'air. */
  idle(): Step[] {
    const sit = this.rand() < 0.65;
    const frames: Frame[] = [];
    const n = Math.round(this.between(4, 9));
    for (let i = 0; i < n; i++) {
      const r = this.rand();
      if (sit) frames.push(r < 0.15 ? ['assis', 3, 180] : r < 0.25 ? ['assis', 4, 900] : [ 'assis', Math.floor(this.rand() * 3), this.between(350, 900)]);
      else frames.push(r < 0.18 ? ['debout', 2, 160] : ['debout', r < 0.5 ? 1 : 0, this.between(300, 800)]);
    }
    return [{ t: 'anim', frames }];
  }

  private wander(nervous = false): Step[] {
    const to = this.floorSpot();
    const turn: Step[] = (to[0] - this.x) * this.dir < -1 ? [{ t: 'anim', frames: [['debout', 2, 120]] }] : [];
    return [...turn, { t: 'go', to, run: nervous }, ...(nervous ? [] : this.rand() < 0.5 ? this.idle() : [])];
  }

  private shortWalk(): Step[] {
    const p = this.world.perches[this.perch!];
    const x = Math.round(this.between(p.x0, p.x1));
    return [{ t: 'go', to: [x, p.y] }, ...this.idle()];
  }

  private groom(): Step[] {
    return [
      { t: 'anim', frames: [['assis', 0, 300]] },
      { t: 'anim', frames: this.loop([['toilette', 0, 240], ['toilette', 1, 200]], Math.round(this.between(4, 8))), sound: this.species === 'chat' ? { text: 'prrr', style: 'ronron' } : undefined, soundFrom: 2 },
      { t: 'anim', frames: [['assis', 3, 200], ['assis', 0, 500]] },
    ];
  }

  private itch(): Step[] {
    return [{ t: 'anim', frames: [['assis', 0, 250], ...this.loop([['gratte', 0, 70], ['gratte', 1, 70]], Math.round(this.between(6, 12))), ['assis', 3, 200], ['assis', 0, 400]] }];
  }

  private loaf(): Step[] {
    return [{ t: 'anim', frames: [['pain', 0, this.between(1200, 2200)], ['pain', 2, 200], ['pain', 0, this.between(1500, 3000)], ['pain', 2, 200]] }];
  }

  private nap(): Step[] {
    this.sleeping = true;
    return [
      { t: 'anim', frames: [['pain', 0, 700], ['pain', 2, 300]] },
      { t: 'anim', frames: this.loop([['dodo', 0, 900], ['dodo', 1, 900]], Math.round(this.between(4, 9))), sound: { text: 'zzZ', style: 'dodo' }, soundFrom: 2 },
      { t: 'anim', frames: [['pain', 2, 500], ['etire', 0, 600], ['etire', 1, 450]] },
    ];
  }

  private knead(): Step[] {
    return [{ t: 'anim', frames: this.loop([['petrit', 0, 230], ['petrit', 1, 230]], Math.round(this.between(6, 10))), sound: { text: 'prrr', style: 'ronron' } }, ...this.nap()];
  }

  private stretch(): Step[] {
    return [{ t: 'anim', frames: [['etire', 0, 800], ['etire', 0, 300], ['etire', 1, 600], ['debout', 2, 200]] }];
  }

  private meow(): Step[] {
    return [{ t: 'anim', frames: [['debout', 0, 250], ['debout', 3, 700], ['debout', 0, 400]], sound: { text: 'miaou', style: 'miaou' }, soundFrom: 1 }];
  }

  /** Les « zoomies » : il file d'un bout à l'autre, saute, et revient. */
  private zoomies(): Step[] {
    const far = this.x < 32 ? FLOOR_WALK.x1 - 4 : FLOOR_WALK.x0 + 4;
    const back = this.x < 32 ? FLOOR_WALK.x0 + 10 : FLOOR_WALK.x1 - 10;
    const y = Math.round(this.between(FLOOR_WALK.y0 + 1, FLOOR_WALK.y1));
    const mid = Math.round((far + back) / 2);
    return [{ t: 'go', to: [far, y], run: true }, { t: 'jump', to: [mid, y], perch: null, small: true }, { t: 'go', to: [back, y], run: true }, { t: 'anim', frames: [['debout', 2, 200], ['assis', 0, 600]] }];
  }

  /** Monter sur un meuble : marcher jusqu'en dessous, se ramasser, sauter. */
  private climb(): Step[] {
    const ok = this.world.perches.map((p, i) => ({ p, i })).filter(({ p }) => this.canUse(p));
    if (!ok.length) return this.wander();
    const { p, i } = ok[Math.floor(this.rand() * ok.length)];
    const x = Math.round(this.between(p.x0, p.x1));
    const below: [number, number] = [Math.max(FLOOR_WALK.x0, Math.min(FLOOR_WALK.x1, x + (this.x < x ? -8 : 8))), Math.max(FLOOR_WALK.y0, Math.round(this.y))];
    return [{ t: 'go', to: below }, { t: 'anim', frames: [['debout', 5, 450]] }, { t: 'jump', to: [x, p.y], perch: i }, ...(p.cozy && this.rand() < 0.5 ? this.loaf() : this.idle())];
  }

  private jumpDown(): Step[] {
    const to = this.floorSpot();
    to[0] = Math.round(this.x + (to[0] > this.x ? 1 : -1) * this.between(8, 14));
    to[0] = Math.max(FLOOR_WALK.x0, Math.min(FLOOR_WALK.x1, to[0]));
    return [{ t: 'anim', frames: [['debout', 0, 300]] }, { t: 'jump', to, perch: null }, ...this.idle()];
  }

  /** La pièce est à faire : un mouton de poussière ! Il le fixe, se dandine, bondit, l'envoie rouler. */
  private pounce(): Step[] {
    const side = this.x < 32 ? 1 : -1;
    const tx = Math.round(this.x + side * this.between(12, 18));
    const y = Math.round(this.y);
    return [
      { t: 'face', dir: side as 1 | -1 },
      { t: 'prop', x: tx, y },
      { t: 'anim', frames: [['debout', 0, 300]], sound: { text: '!', style: 'surprise' } },
      { t: 'anim', frames: [['guette', 0, 500], ...this.loop([['guette', 1, 110], ['guette', 0, 110]], Math.round(this.between(3, 6))), ['guette', 0, 250]] },
      { t: 'jump', to: [tx - side * 5, y], perch: null, small: true },
      { t: 'kick' },
      { t: 'anim', frames: [['assis', 4, 700], ['assis', 0, 500]] },
    ];
  }

  private hiss(): Step[] {
    return [
      { t: 'anim', frames: [['herisse', 0, 260], ['herisse', 1, 900]], sound: { text: ANGRY[this.species], style: 'colere' }, soundFrom: 1 },
      { t: 'anim', frames: [['herisse', 1, 300], ['herisse', 1, 300], ['herisse', 1, 300]], back: 4 },
      { t: 'anim', frames: [['debout', 2, 300]] },
    ];
  }

  private goSleep(): Step[] {
    this.sleeping = true;
    const cozy = this.world.perches.map((p, i) => ({ p, i })).filter(({ p }) => p.cozy && this.canUse(p));
    const pre: Step[] = [];
    if (this.perch === null && cozy.length && this.rand() < 0.7) pre.push(...this.climb().slice(0, 3));
    return [...pre, { t: 'anim', frames: [['pain', 0, 800]] }, { t: 'anim', frames: this.loop([['dodo', 0, 1100], ['dodo', 1, 1100]], 12), sound: { text: 'zzZ', style: 'dodo' }, soundFrom: 1 }];
  }

  /* Le chien */
  private sniffAround(): Step[] {
    const to = this.floorSpot();
    return [{ t: 'go', to, sniff: true }, { t: 'anim', frames: this.loop([['renifle', 0, 200], ['renifle', 1, 200]], 3) }];
  }

  private playBow(): Step[] {
    return [{ t: 'anim', frames: this.loop([['salut', 0, 130], ['salut', 1, 130]], 6), sound: { text: 'ouaf !', style: 'ouaf' }, soundFrom: 2 }, ...this.zoomies()];
  }

  private shake(): Step[] {
    return [{ t: 'anim', frames: [['debout', 0, 200], ...this.loop([['ebroue', 0, 60], ['ebroue', 1, 60]], 8), ['debout', 2, 300]] }];
  }

  private bark(): Step[] {
    return [{ t: 'anim', frames: [['debout', 0, 200], ['debout', 3, 260], ['debout', 0, 200], ['debout', 3, 260], ['debout', 4, 700]], sound: { text: 'ouaf !', style: 'ouaf' }, soundFrom: 1 }];
  }

  private growl(): Step[] {
    return [{ t: 'anim', frames: [['herisse', 0, 300], ['herisse', 1, 1200]], sound: { text: 'grrr', style: 'colere' }, soundFrom: 1 }];
  }
}
