export type PersonId = 'p1' | 'p2';
export const PERSON_IDS: PersonId[] = ['p1', 'p2'];

/** Date locale au format AAAA-MM-JJ. */
export type ISODate = string;

/** Pelage du chat qui représente la personne. */
export type Coat = 'roux' | 'blanc' | 'noir' | 'gris' | 'smoking' | 'calico' | 'siamois' | 'ecaille' | 'bleu' | 'creme' | 'brun';
export type Accessory = 'aucun' | 'noeud' | 'lunettes' | 'couronne' | 'fleur' | 'foulard';
/** Ancien nom, gardé pour les données déjà enregistrées. */
export type FurColor = Coat;

export interface Person {
  id: PersonId;
  name: string;
  fur: Coat;
  acc?: Accessory;
}

export interface Room {
  id: string;
  name: string;
}

export type Cycle =
  /** Jours fixes de la semaine, 0 = lundi ... 6 = dimanche. */
  | { kind: 'weekdays'; days: number[] }
  /** Tous les N jours après la dernière fois où la tâche a été faite. */
  | { kind: 'interval'; every: number }
  /** Tâche ponctuelle prévue à une date. */
  | { kind: 'once'; date: ISODate }
  /** Jamais planifiée, se coche quand on la fait. */
  | { kind: 'ondemand' };

export type Assign =
  | { kind: 'fixed'; person: PersonId }
  | { kind: 'alternate' }
  | { kind: 'auto' };

export interface Task {
  id: string;
  name: string;
  /** null = tout l'appartement (tâche globale). */
  roomId: string | null;
  group: string;
  minutes: number;
  /** Pénibilité de 1 à 5. */
  hardness: number;
  cycle: Cycle;
  /** Heure fixe "HH:MM", ou null. */
  time: string | null;
  assign: Assign;
  /** Tâches spécifiques englobées par cette tâche globale. */
  covers: string[];
  /** Dernières durées chronométrées, en minutes. */
  measures: number[];
  /** Date de la première échéance (pour une tâche jamais faite). */
  startOn: ISODate;
  updatedAt: number;
}

export interface LogEntry {
  id: string;
  taskId: string | null;
  name: string;
  roomId: string | null;
  date: ISODate;
  at: number;
  /** Une personne, ou les deux si la tâche a été faite à deux. */
  by: PersonId[];
  /** Points au total, partagés à parts égales entre les personnes de `by`. */
  points: number;
  minutes: number | null;
  /** Imprévu déclaré après coup, hors planning. */
  oneOff: boolean;
  /** Entrée créée automatiquement parce qu'une tâche globale a été faite. */
  coveredBy: string | null;
}

export type Caps = Record<PersonId, number[]>;

export interface Chrono {
  taskId: string;
  startedAt: number;
}

export interface AppState {
  version: 1;
  createdOn: ISODate;
  people: Person[];
  rooms: Room[];
  tasks: Task[];
  log: LogEntry[];
  /** Points que chacun prend, par jour de la semaine (lundi en premier). */
  caps: Caps;
  /** Capacités figées par semaine (clé = lundi), pour le calcul des médailles. */
  weekCaps: Record<ISODate, Caps>;
  chrono: Chrono | null;
}

export type Level = 'ok' | 'todo' | 'urgent';
