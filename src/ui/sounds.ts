import type { SoundId } from '../engine/types';

/**
 * Sons de validation, synthétisés en direct (aucun fichier audio) :
 * clochette, grelot de collier, petits miaulements et ronron.
 * Le choix du son est enregistré par personne ; le volume et la coupure, par appareil.
 */

export const SOUNDS: { id: SoundId; label: string }[] = [
  { id: 'aucun', label: 'Aucun' },
  { id: 'grelot', label: 'Grelot' },
  { id: 'clochette', label: 'Clochette' },
  { id: 'mrrp', label: 'Mrrp' },
  { id: 'miaou', label: 'Miaou' },
  { id: 'ronron', label: 'Ronron' },
];

const PREFS_KEY = 'menage.sound.v1';

export interface SoundPrefs {
  on: boolean;
  volume: number;
}

export function loadPrefs(): SoundPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as SoundPrefs | null;
    if (p && typeof p.on === 'boolean' && typeof p.volume === 'number') return p;
  } catch {
    /* valeurs par défaut */
  }
  return { on: true, volume: 0.7 };
}

export function savePrefs(p: SoundPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* tant pis : le réglage ne durera que le temps de la session */
  }
}

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio(): AudioContext | null {
  try {
    if (!ctx) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function noiseBuffer(c: BaseAudioContext): AudioBuffer {
  if (!noise) {
    noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}

/** Enveloppe : montée rapide puis décroissance exponentielle. */
function envelope(c: BaseAudioContext, out: AudioNode, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(out);
  return g;
}

/** Une frappe de cloche : quelques partiels inharmoniques. */
function bell(c: BaseAudioContext, out: AudioNode, t: number, f: number, amp: number, decay: number) {
  const partials: [number, number][] = [[1, 1], [2.76, 0.5], [5.4, 0.25], [8.93, 0.12]];
  for (const [ratio, level] of partials) {
    // Un partiel au-delà de ce que l'appareil peut jouer serait écrêté (sifflement) : on le laisse de côté
    if (f * ratio >= c.sampleRate * 0.45) continue;
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = f * ratio;
    o.connect(envelope(c, out, t, amp * level, 0.003, decay / ratio ** 0.4));
    o.start(t);
    o.stop(t + decay + 0.1);
  }
}

function clochette(c: BaseAudioContext, out: AudioNode, t: number) {
  bell(c, out, t, 1568, 0.35, 1.2);
  bell(c, out, t + 0.12, 2093, 0.2, 1);
}

/** Grelot de collier : une série de petits chocs métalliques qui s'amortit. */
function grelot(c: BaseAudioContext, out: AudioNode, t: number) {
  let at = t;
  for (let i = 0; i < 9; i++) {
    const amp = 0.28 * (1 - i / 11);
    bell(c, out, at, 2900 + Math.random() * 900, amp, 0.18);
    const src = c.createBufferSource();
    src.buffer = noiseBuffer(c);
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 6000;
    bp.Q.value = 3;
    src.connect(bp);
    bp.connect(envelope(c, out, at, amp * 0.4, 0.001, 0.04));
    src.start(at, Math.random() * 0.5, 0.06);
    at += 0.045 + Math.random() * 0.05;
  }
}

/** Voix de chat : une dent de scie qui glisse, filtrée par une "bouche" qui s'ouvre et se ferme. */
function voice(c: BaseAudioContext, out: AudioNode, t: number, pitch: [number, number][], mouth: [number, number][], dur: number, amp: number, trill = 0) {
  const o = c.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(pitch[0][1], t);
  for (const [at, f] of pitch.slice(1)) o.frequency.linearRampToValueAtTime(f, t + at);
  const formant = c.createBiquadFilter();
  formant.type = 'bandpass';
  formant.Q.value = 2.2;
  formant.frequency.setValueAtTime(mouth[0][1], t);
  for (const [at, f] of mouth.slice(1)) formant.frequency.linearRampToValueAtTime(f, t + at);
  const soft = c.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.value = 3200;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(amp, t + 0.04);
  g.gain.setValueAtTime(amp, t + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(formant);
  formant.connect(soft);
  soft.connect(g);
  if (trill) {
    // Roulement du "rrr" : le volume oscille vite
    const lfo = c.createOscillator();
    const depth = c.createGain();
    lfo.frequency.value = trill;
    depth.gain.value = amp * 0.6;
    lfo.connect(depth);
    depth.connect(g.gain);
    lfo.start(t);
    lfo.stop(t + dur);
  }
  g.connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function mrrp(c: BaseAudioContext, out: AudioNode, t: number) {
  voice(c, out, t, [[0, 420], [0.1, 560], [0.22, 640]], [[0, 700], [0.22, 1500]], 0.26, 0.5, 32);
}

function miaou(c: BaseAudioContext, out: AudioNode, t: number) {
  voice(c, out, t, [[0, 520], [0.14, 820], [0.32, 760], [0.55, 520]], [[0, 900], [0.16, 1800], [0.4, 1300], [0.55, 700]], 0.6, 0.45);
}

function ronron(c: BaseAudioContext, out: AudioNode, t: number) {
  const dur = 1.1;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 480;
  // Le ronron : un souffle grave qui pulse environ 25 fois par seconde
  const g = c.createGain();
  g.gain.value = 0.55;
  const lfo = c.createOscillator();
  lfo.frequency.value = 25;
  const depth = c.createGain();
  depth.gain.value = 0.45;
  lfo.connect(depth);
  depth.connect(g.gain);
  const shape = envelope(c, out, t, 3.2, 0.15, dur);
  src.connect(lp);
  lp.connect(g);
  g.connect(shape);
  src.start(t, 0, dur + 0.2);
  lfo.start(t);
  lfo.stop(t + dur + 0.2);
}

const SYNTHS: Record<Exclude<SoundId, 'aucun'>, (c: BaseAudioContext, out: AudioNode, t: number) => void> = { grelot, clochette, mrrp, miaou, ronron };

/** Joue un son. `force` ignore la coupure de l'appareil (pour l'écoute dans les réglages). */
export function playSound(id: SoundId | undefined, force = false) {
  if (!id || id === 'aucun') return;
  const prefs = loadPrefs();
  if (!prefs.on && !force) return;
  const c = audio();
  if (!c) return;
  try {
    const master = c.createGain();
    master.gain.value = Math.max(0, Math.min(1, prefs.volume));
    master.connect(c.destination);
    SYNTHS[id](c, master, c.currentTime + 0.02);
  } catch {
    /* le navigateur refuse : pas de son, rien de grave */
  }
}

/** Dessine un son dans un contexte donné (sert aussi aux essais hors ligne). */
export function renderSound(c: BaseAudioContext, id: Exclude<SoundId, 'aucun'>, out: AudioNode = c.destination) {
  SYNTHS[id](c, out, c.currentTime + 0.02);
}
