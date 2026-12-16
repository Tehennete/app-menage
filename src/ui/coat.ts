/*
 * Le pelage sur mesure d'un animal : un motif, des taches, un poil, des couleurs et des yeux.
 *
 * Il tient dans une courte chaîne, par exemple « c:tigre:roux:ombre:museau:blanc:noir:vert:c », rangée dans
 * `fur`, là où les pelages tout faits rangent leur nom. Une ancienne version de l'app, qui ne connaît pas
 * cette écriture, affiche un gris tigré à la place : rien ne casse pendant qu'un appareil attend sa mise à jour.
 */
import type { Coat, CustomCoat, PresetCoat } from '../engine/types';

export type Motif = 'uni' | 'tigre' | 'tachete' | 'point' | 'ecaille';
export type Patches = 'aucune' | 'museau' | 'plastron' | 'oeil' | 'cote' | 'deux';
export type Hair = 'court' | 'long';
export type Tint =
  | 'blanc' | 'creme' | 'sable' | 'roux' | 'caramel' | 'brun' | 'chocolat' | 'perle' | 'gris' | 'bleu' | 'anthracite' | 'noir'
  | 'jaune' | 'vert' | 'ciel' | 'rose';
/** La couleur du motif peut aussi être « ton sur ton » : l'ombre de la couleur de fond. */
export type MarkTint = Tint | 'ombre';
export type Eyes = 'sombre' | 'or' | 'ambre' | 'vert' | 'bleu' | 'vairons';

export interface CoatLook {
  motif: Motif;
  /** La couleur de fond. */
  base: Tint;
  /** La couleur des rayures, des taches du motif, des pointes ou des mouchetures. */
  marks: MarkTint;
  patches: Patches;
  /** La couleur des taches, et de la deuxième quand il y en a deux. */
  patch: Tint;
  patch2: Tint;
  eyes: Eyes;
  hair: Hair;
}

export const MOTIFS: { id: Motif; label: string; marks: string }[] = [
  { id: 'uni', label: 'Lisse', marks: '' },
  { id: 'tigre', label: 'Tigré', marks: 'Rayures' },
  { id: 'tachete', label: 'Tacheté', marks: 'Petites taches' },
  { id: 'point', label: 'Pointes', marks: 'Oreilles et masque' },
  { id: 'ecaille', label: 'Écaille', marks: 'Mouchetures' },
];
export const PATCHES: { id: Patches; label: string }[] = [
  { id: 'aucune', label: 'Aucune' },
  { id: 'museau', label: 'Museau' },
  { id: 'plastron', label: 'Museau et front' },
  { id: 'oeil', label: "Tour de l'œil" },
  { id: 'cote', label: 'Un côté' },
  { id: 'deux', label: 'Deux côtés' },
];
export const HAIRS: { id: Hair; label: string }[] = [
  { id: 'court', label: 'Poil court' },
  { id: 'long', label: 'Poil long' },
];

/** Les couleurs de pelage : la teinte et son ombre. */
export const TINTS: Record<Tint, { label: string; F: string; D: string }> = {
  blanc: { label: 'Blanc', F: '#F4F0FF', D: '#CFC6EA' },
  creme: { label: 'Crème', F: '#F7D9A8', D: '#DDB57A' },
  sable: { label: 'Sable', F: '#E3C08A', D: '#C29B62' },
  roux: { label: 'Roux', F: '#F2994A', D: '#C96F23' },
  caramel: { label: 'Caramel', F: '#C98A4A', D: '#9C6430' },
  brun: { label: 'Brun', F: '#9A6A45', D: '#74492C' },
  chocolat: { label: 'Chocolat', F: '#6B4A3A', D: '#4E3428' },
  perle: { label: 'Gris perle', F: '#CFCBE0', D: '#A9A4C4' },
  gris: { label: 'Gris', F: '#A7A2C2', D: '#7C7799' },
  bleu: { label: 'Gris bleu', F: '#8FA3C8', D: '#6F83A8' },
  anthracite: { label: 'Anthracite', F: '#5E5878', D: '#46415E' },
  noir: { label: 'Noir', F: '#3A3550', D: '#2A2640' },
  jaune: { label: 'Jaune', F: '#FFE066', D: '#E0BC3A' },
  vert: { label: 'Vert', F: '#8FD98A', D: '#5FAE62' },
  ciel: { label: 'Bleu ciel', F: '#7FC8F0', D: '#55A0CC' },
  rose: { label: 'Rose', F: '#FFB7D0', D: '#E88AAA' },
};
export const TINT_IDS = Object.keys(TINTS) as Tint[];

/** Les yeux : la couleur de l'œil gauche et, pour les yeux vairons, celle du droit. */
export const EYES: Record<Eyes, { label: string; color: string; right?: string }> = {
  sombre: { label: 'Sombres', color: '#1A1626' },
  or: { label: 'Dorés', color: '#FFD34D' },
  ambre: { label: 'Ambre', color: '#F2994A' },
  vert: { label: 'Verts', color: '#8FE0A0' },
  bleu: { label: 'Bleus', color: '#4FA8FF' },
  vairons: { label: 'Vairons', color: '#4FA8FF', right: '#FFD34D' },
};
export const EYE_IDS = Object.keys(EYES) as Eyes[];

export const DEFAULT_LOOK: CoatLook = { motif: 'tigre', base: 'gris', marks: 'ombre', patches: 'aucune', patch: 'blanc', patch2: 'noir', eyes: 'sombre', hair: 'court' };

/** Les pelages tout faits, décrits avec les mêmes mots : le point de départ quand on en personnalise un. */
const PRESET_LOOKS: Record<PresetCoat, Partial<CoatLook>> = {
  roux: { motif: 'tigre', base: 'roux', patches: 'museau' },
  blanc: { motif: 'uni', base: 'blanc' },
  noir: { motif: 'uni', base: 'noir', eyes: 'or' },
  gris: { motif: 'tigre', base: 'gris' },
  smoking: { motif: 'uni', base: 'noir', patches: 'plastron', eyes: 'vert' },
  calico: { motif: 'uni', base: 'blanc', patches: 'deux', patch: 'roux', patch2: 'noir' },
  siamois: { motif: 'point', base: 'creme', marks: 'chocolat', eyes: 'bleu' },
  ecaille: { motif: 'ecaille', base: 'noir', marks: 'roux', eyes: 'or' },
  bleu: { motif: 'uni', base: 'bleu', eyes: 'vert' },
  creme: { motif: 'tigre', base: 'creme' },
  brun: { motif: 'uni', base: 'brun', patches: 'museau', patch: 'chocolat', eyes: 'ambre' },
};

export const isCustom = (coat: string): coat is CustomCoat => coat.startsWith('c:');

/** Écrit un pelage sur mesure dans sa chaîne. */
export function encodeCoat(l: CoatLook): CustomCoat {
  return ['c', l.motif, l.base, l.marks, l.patches, l.patch, l.patch2, l.eyes, l.hair === 'long' ? 'l' : 'c'].join(':') as CustomCoat;
}

const oneOf = <T extends string>(list: readonly T[], v: string | undefined, fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);

/** Relit un pelage sur mesure ; un mot inconnu (version plus récente, donnée abîmée) est remplacé par le réglage de base. */
export function parseCoat(code: string): CoatLook | null {
  if (!isCustom(code)) return null;
  const [, motif, base, marks, patches, patch, patch2, eyes, hair] = code.split(':');
  const d = DEFAULT_LOOK;
  return {
    motif: oneOf(MOTIFS.map((m) => m.id), motif, d.motif),
    base: oneOf(TINT_IDS, base, d.base),
    marks: TINT_IDS.includes(marks as Tint) ? (marks as Tint) : 'ombre',
    patches: oneOf(PATCHES.map((p) => p.id), patches, d.patches),
    patch: oneOf(TINT_IDS, patch, d.patch),
    patch2: oneOf(TINT_IDS, patch2, d.patch2),
    eyes: oneOf(EYE_IDS, eyes, d.eyes),
    hair: hair === 'l' ? 'long' : 'court',
  };
}

/** La description d'un pelage, tout fait ou sur mesure, pour commencer à le personnaliser. */
export function lookOf(coat: Coat): CoatLook {
  return parseCoat(coat) ?? { ...DEFAULT_LOOK, ...(PRESET_LOOKS[coat as PresetCoat] ?? {}) };
}

/** La couleur du motif : celle choisie, ou l'ombre du fond pour le ton sur ton. */
export const marksColor = (l: CoatLook): string => (l.marks === 'ombre' ? TINTS[l.base].D : TINTS[l.marks].F);

const lum = (hex: string): number => 0.3 * parseInt(hex.slice(1, 3), 16) + 0.59 * parseInt(hex.slice(3, 5), 16) + 0.11 * parseInt(hex.slice(5, 7), 16);
/** Une couleur est-elle sombre ? (le creux des oreilles et la truffe s'éclaircissent alors, pour rester visibles) */
export const isDark = (hex: string): boolean => lum(hex) < 105;

/** Le pelage en quelques mots : « Tigré roux, museau blanc, yeux verts ». */
export function lookLabel(l: CoatLook): string {
  const motif = MOTIFS.find((m) => m.id === l.motif)!.label;
  const parts = [`${motif} ${TINTS[l.base].label.toLowerCase()}`];
  if (l.patches !== 'aucune') {
    const where = { museau: 'museau', plastron: 'museau et front', oeil: "tour de l'œil", cote: 'un côté', deux: 'taches' }[l.patches];
    parts.push(l.patches === 'deux' ? `${where} ${TINTS[l.patch].label.toLowerCase()} et ${TINTS[l.patch2].label.toLowerCase()}` : `${where} ${TINTS[l.patch].label.toLowerCase()}`);
  }
  if (l.hair === 'long') parts.push('poil long');
  if (l.eyes !== 'sombre') parts.push(`yeux ${EYES[l.eyes].label.toLowerCase()}`);
  return parts.join(', ');
}
