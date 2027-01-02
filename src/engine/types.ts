/** Identifiant d'une personne du foyer ('p1', 'p2' pour les foyers créés avant, sinon un identifiant unique). */
export type PersonId = string;

/** Date locale au format AAAA-MM-JJ. */
export type ISODate = string;

/** Pelage du chat qui représente la personne. */
/** Les pelages tout faits. */
export type PresetCoat = 'roux' | 'blanc' | 'noir' | 'gris' | 'smoking' | 'calico' | 'siamois' | 'ecaille' | 'bleu' | 'creme' | 'brun';
/** Un pelage composé à la main (motif, taches, couleurs, yeux), écrit en une courte chaîne : voir src/ui/coat.ts. */
export type CustomCoat = `c:${string}`;
export type Coat = PresetCoat | CustomCoat;
export type Accessory =
  | 'aucun' | 'noeud' | 'lunettes' | 'couronne' | 'fleur' | 'foulard' | 'bonnet'
  | 'casque' | 'soleil' | 'casquette' | 'hautdeforme' | 'papillon' | 'paille' | 'aureole' | 'pirate' | 'sorcier' | 'beret';
/** Son joué quand la personne valide une tâche. */
export type SoundId = 'aucun' | 'grelot' | 'clochette' | 'mrrp' | 'miaou' | 'ronron';
/** Ancien nom, gardé pour les données déjà enregistrées. */
export type FurColor = Coat;

export interface Person {
  id: PersonId;
  name: string;
  fur: Coat;
  acc?: Accessory;
  /** Photo pixelisée (petite image JPEG en data URL), affichée à la place du chat. */
  photo?: string | null;
  sound?: SoundId;
  /** Partie du foyer : gardée pour l'historique, mais plus dans la répartition. */
  left?: boolean;
  /** Les appareils où cette personne a activé les notifications (un nom au hasard par appareil) : le foyer voit qui en reçoit. */
  pushDevices?: string[];
}

export type HomeKind = 'seul' | 'couple' | 'coloc' | 'famille';

export interface Home {
  name: string;
  kind: HomeKind;
}

export type Species = 'chat' | 'chien' | 'lapin' | 'rongeur' | 'oiseau' | 'tortue';

/** Un animal du foyer, avec sa fiche. */
export interface Animal {
  id: string;
  name: string;
  species: Species;
  fur: Coat;
  acc?: Accessory;
  /** Photo réduite en petits pixels (data URL), à la place du dessin. */
  photo?: string | null;
  /** Date de naissance ou d'adoption, approximative si besoin. */
  born?: ISODate | null;
  notes?: string;
  /** Ses activités à soi : couper les griffes, toilettage, brossage... */
  activities?: AnimalActivity[];
}

/** Une activité propre à un animal, avec son rythme (en jours) si elle revient. */
export interface AnimalActivity {
  id: string;
  name: string;
  every: number | null;
}

/* ---------- Santé des animaux ---------- */

/** Pesée, vaccin, visite chez le vétérinaire, traitement (vermifuge, anti-puces...), sortie dehors. */
export type HealthKind = 'poids' | 'vaccin' | 'veto' | 'soin' | 'sortie' | 'activite';

export interface HealthEntry {
  id: string;
  animal: string;
  kind: HealthKind;
  date: ISODate;
  /** Poids, en grammes. */
  grams?: number;
  /** Nom du vaccin ou du traitement, motif de la visite. */
  name?: string;
  /** Prochain rappel (vaccin, traitement, contrôle chez le vétérinaire). */
  next?: ISODate | null;
  /** Durée d'une sortie. */
  minutes?: number;
  /** L'activité faite (pour une entrée « activite »). */
  activity?: string;
  /** Où : jardin, balade... ou le cabinet vétérinaire. */
  where?: string;
  /** Coût, dans la devise du foyer, et la dépense créée dans Finances. */
  cost?: number;
  expense?: string | null;
  note?: string;
  by: PersonId | null;
  at: number;
}

/* ---------- Vie à plusieurs : courses, envies, petits mots ---------- */

export type Aisle = 'frais' | 'fruits' | 'epicerie' | 'boissons' | 'surgeles' | 'hygiene' | 'maison' | 'animaux' | 'autre';

/** Un article de la liste de courses. */
export interface ShopItem {
  id: string;
  name: string;
  qty?: string;
  aisle: Aisle;
  by: PersonId | null;
  at: number;
  /** Acheté : quand et par qui. */
  doneAt?: number | null;
  doneBy?: PersonId | null;
  /** Rangé hors du panier (gardé pour les articles habituels). */
  cleared?: boolean;
  /** L'article du catalogue correspondant. */
  cat?: string;
  /** Prix payé pour cette ligne (toute la quantité), en centimes. */
  price?: number;
  /** La sorte : son type (« falafels ») et sa marque (« Garden Gourmet »), quand on en prend plusieurs. */
  type?: string;
  brand?: string;
}

/** Une section du catalogue de courses (« Alimentation »), ou une sous-section (« Fruits »). */
export interface CatSection {
  id: string;
  name: string;
  /** null pour une section, l'id de la section pour une sous-section. */
  parent: string | null;
  order: number;
}

/** Un article du catalogue (« Bananes »). */
export interface CatItem {
  id: string;
  name: string;
  /** La sous-section (ou la section) où il est rangé. */
  section: string;
  /** Combien de fois il a été mis sur la liste : sert pour les favoris. */
  uses: number;
  lastAt?: number;
  /** Prix noté au kilo ou au litre (sinon à la pièce). */
  per?: 'kg' | 'l';
  /** Place dans son rayon quand l'ordre est personnalisé (sans place : à la fin, par ordre alphabétique). */
  order?: number;
  /** Les derniers prix notés (prix d'une unité, dans la devise du foyer). */
  prices?: PricePoint[];
  /** Les sortes déjà prises, la plus récente d'abord. */
  sorts?: CatSort[];
  /** Sa photo (id d'une photo du foyer). */
  photo?: string;
}

/** Une sorte d'un article : un type (« falafels »), une marque (« Garden Gourmet »), ou les deux. */
export interface CatSort {
  type?: string;
  brand?: string;
  /** Sa photo (id d'une photo du foyer). */
  photo?: string;
}

/** Une petite photo (vignette JPEG ou WebP en data URL), partagée dans le foyer. */
export interface Photo {
  id: string;
  data: string;
  at: number;
}

export interface PricePoint {
  /** Prix d'une unité (pièce, kilo ou litre selon `per`), en centimes. */
  v: number;
  /** Au kilo ou au litre ; sans : à la pièce. */
  per?: 'kg' | 'l';
  /** Quantité achetée ce jour-là (pièces, kilos ou litres) : sert à estimer quand la liste ne dit pas combien. */
  amt?: number;
  at: number;
  /** L'article de la liste qui a donné ce prix (pour le corriger sans doublon). */
  shop?: string;
  /** La sorte achetée, s'il y en avait une. */
  type?: string;
  brand?: string;
}

export interface ShopPrefs {
  /** Nombre d'articles dans les favoris du catalogue. */
  favCount: number;
  /** Noter le prix des articles et estimer la liste (désactivé au départ). */
  prices?: boolean;
  /** Ordre des articles dans chaque rayon : alphabétique (par défaut) ou personnalisé. */
  itemSort?: 'alpha' | 'custom';
}

export type WishKind = 'sortie' | 'resto' | 'film' | 'voyage' | 'maison' | 'autre';

/** Une envie, une idée de sortie ou de projet. */
export interface Wish {
  id: string;
  text: string;
  kind: WishKind;
  by: PersonId | null;
  at: number;
  /** Ceux qui ont dit « moi aussi ». */
  likes: PersonId[];
  doneAt?: number | null;
}

/** Un petit mot laissé aux autres (ou à une personne). */
export interface Note {
  id: string;
  from: PersonId;
  to: PersonId | null;
  text: string;
  at: number;
  readBy: PersonId[];
  /** Un cœur en retour. */
  hearts?: PersonId[];
}

/* ---------- Finances ---------- */

/** Une étiquette de dépense : un nom, une image (icône en pixels ou petite photo) et une couleur. */
export interface Tag {
  id: string;
  name: string;
  /** Nom d'une icône en pixels, ou image (data URL). */
  icon: string;
  color: string;
}

/** `foyer` : suit la règle de répartition du foyer (50/50, pourcentage fixe ou selon les revenus). */
export type SplitMode = 'egal' | 'pourcent' | 'montant' | 'foyer';

export interface Split {
  mode: SplitMode;
  /** Pour qui était la dépense. */
  people: PersonId[];
  /** En pourcentage : centièmes de pour cent (10000 = 100 %). En montants : centimes de la devise. */
  values?: Record<PersonId, number>;
}

/** Une dépense, ou un remboursement d'une personne à une autre. */
export interface Expense {
  id: string;
  kind: 'depense' | 'remboursement';
  name: string;
  date: ISODate;
  /** En plus petite unité de la devise (centimes). */
  amount: number;
  currency: string;
  /** 1 unité de la devise vaut `rate` unités de la devise du foyer. */
  rate: number;
  paidBy: PersonId;
  tag: string | null;
  /** Pour un remboursement : la personne remboursée seule. */
  split: Split;
  by: PersonId | null;
  at: number;
  /** Ajoutée par l'import d'un compte partagé (Tricount). */
  source?: 'tricount';
  /** Ce qu'il y avait dans le panier, quand la dépense vient de la liste de courses. */
  items?: string[];
  /** Les lignes de la liste achetées dans ce passage en caisse (pour savoir où un prix a été payé). */
  lines?: string[];
  /** Créée automatiquement par une dépense récurrente (loyer, abonnement...). */
  recurring?: string;
}

/* ---------- Répartition selon les revenus ---------- */

export type ShareMode = 'egal' | 'fixe' | 'revenus';
/** Sur quoi se calcule la part de chacun : le mois, le trimestre, ou les 3, 6 ou 12 derniers mois (lissé). */
export type SharePeriod = 'mois' | 'trimestre' | 'glissant' | 'glissant6' | 'glissant12';
/**
 * L'objectif, selon les revenus : au prorata (chacun paie la même part de ses revenus), le même reste
 * pour chacun, ou un écart choisi (celui qui gagne le plus garde `gap` % de plus).
 */
export type ShareGoal = 'prorata' | 'reste' | 'ecart';

/** Le rappel pour mettre à jour ses revenus : tous les `every` mois, à une date ou un jour de la semaine. */
export interface IncomeReminder {
  every: 1 | 2 | 3 | 6 | 12;
  /** « date » : le `day` du mois ; « jour » : le `nth` `weekday` du mois. */
  kind: 'date' | 'jour';
  /** 1 à 28, ou 31 pour le dernier jour du mois. */
  day: number;
  /** 1 à 4, ou -1 pour le dernier. */
  nth: 1 | 2 | 3 | 4 | -1;
  /** 0 = lundi … 6 = dimanche. */
  weekday: number;
  /** Un mois où le rappel tombe (« 2026-12 ») : il donne le rythme quand ce n'est pas tous les mois. */
  start: string;
}

export interface ShareRule {
  mode: ShareMode;
  /** Pourcentage fixe : centièmes de pour cent par personne (10000 = 100 %). */
  fixed?: Record<PersonId, number>;
  /** Ancien réglage (curseur) : 0 = au prorata des revenus, 100 = le même reste. Remplacé par `goal`. */
  blend: number;
  /** Selon les revenus : l'objectif visé (absent : l'ancien curseur `blend`). */
  goal?: ShareGoal;
  /** Objectif « écart » : celui qui gagne le plus garde ce pourcentage de plus que celui qui gagne le moins. */
  gap?: number;
  /** Rappel pour mettre à jour les revenus (absent : pas de rappel). */
  reminder?: IncomeReminder | null;
  period: SharePeriod;
  /** Étiquettes dont les nouvelles dépenses suivent la règle (null : toutes). */
  tags: string[] | null;
  /** Revenus de l'autre masqués dans l'app (seule la part qui en sort est montrée). */
  hidden?: boolean;
}

/** Revenus nets (après impôt) d'une personne pour un mois, dans la devise du foyer. */
export interface Income {
  id: string;
  person: PersonId;
  /** « 2026-12 » */
  month: string;
  amount: number;
  at: number;
}

/** Impôt sur le revenu d'une année, réparti sur ses 12 mois. */
export interface TaxYear {
  id: string;
  person: PersonId;
  /** « 2026 » */
  year: string;
  amount: number;
  at: number;
}

export type RecurEvery = 'mois' | 'trimestre' | 'annee';

/** Une dépense qui revient (loyer, abonnement, assurance...) : elle s'ajoute toute seule à chaque échéance. */
export interface RecurringExpense {
  id: string;
  name: string;
  /** Dans la devise du foyer. */
  amount: number;
  tag: string | null;
  paidBy: PersonId;
  split: Split;
  every: RecurEvery;
  /** Première échéance ; les suivantes tombent le même jour du mois. */
  start: ISODate;
  end?: ISODate | null;
  /** Dernière échéance déjà ajoutée aux dépenses. */
  upTo?: ISODate | null;
  paused?: boolean;
  at: number;
}

export interface FinanceSettings {
  /** Devise du foyer, dans laquelle les comptes sont faits. */
  currency: string;
  /** Version des étiquettes de départ (pour ajouter les nouvelles une seule fois). */
  tagsVersion?: number;
  /** Répartition des dépenses communes (absente : 50/50). */
  rule?: ShareRule;
  /**
   * Les règles d'avant : chacune vaut jusqu'au mois `until` compris. Changer de règle ne réécrit pas les mois
   * passés, leurs dépenses « Foyer » gardent leur partage.
   */
  ruleHistory?: { until: string; rule: ShareRule }[];
}

export interface Room {
  id: string;
  name: string;
  /** Genre de pièce choisi (chambre, cuisine...) ; sinon deviné d'après le nom. */
  kind?: string | null;
}

export type Cycle =
  /** Jours fixes de la semaine, 0 = lundi ... 6 = dimanche. */
  | { kind: 'weekdays'; days: number[] }
  /** Tous les N jours après la dernière fois où la tâche a été faite. */
  | { kind: 'interval'; every: number }
  /** Tâche ponctuelle prévue à une date. */
  | { kind: 'once'; date: ISODate }
  /** Jamais planifiée, se coche quand on la fait. */
  | { kind: 'ondemand' }
  /**
   * À la suite d'une autre tâche : à faire `delay` minutes après chaque fois où celle-ci est faite
   * (0 : juste après ; un multiple de 1 440 : des jours entiers, « le lendemain »).
   */
  | { kind: 'after'; task: string; delay: number };

export type Assign =
  | { kind: 'fixed'; person: PersonId }
  | { kind: 'alternate' }
  | { kind: 'auto' }
  /** Pour une tâche « à la suite » : la personne qui a fait la tâche d'avant. */
  | { kind: 'same' };

/**
 * Quand tout le foyer est en vacances : `pause` (elle ne se salit que si on est là), `grow` (elle s'accumule, à faire
 * au retour), `do` (à faire quand même, par qui passe). `pets-…` : seulement si des animaux restent, sinon en pause.
 */
export type AwayMode = 'pause' | 'grow' | 'do' | 'pets-grow' | 'pets-do';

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
  /** Tâches d'autres pièces que celle-ci remplace ; ne sert que si elle est dans la pièce prioritaire (`coversOf`). */
  covers: string[];
  /** Tâches qu'elle remplacerait d'office (`autoCovers` : l'aspirateur pour les balais) mais qu'on a décochées. */
  uncovers?: string[] | null;
  /** Faite, elle remet à zéro le compteur de celles qu'elle remplace. Absent = oui ; false : elles sautent seulement ce jour-là. */
  resetCovers?: boolean | null;
  /** Dernières durées chronométrées, en minutes. */
  measures: number[];
  /** Condition : jamais pour ces personnes (une seule dans les anciennes données). */
  never?: PersonId[] | PersonId | null;
  /** Ajoutée à la main à la journée de ce jour-là (elle attendait un jour moins chargé), et par qui. */
  pulled?: { date: ISODate; by: PersonId | null } | null;
  /**
   * Condition : seulement une fois une autre tâche faite (depuis la dernière fois). Avec plusieurs tâches,
   * l'une d'elles suffit (le sol après le balai OU l'aspirateur), sauf si `afterAll`.
   * Une seule tâche, sans liste, dans les anciennes données.
   */
  after?: string[] | string | null;
  /** Avec plusieurs tâches dans `after` : il les faut toutes. */
  afterAll?: boolean | null;
  /** Saison : mois où la tâche est active (0 = janvier). Hors saison, elle est en pause. */
  months?: number[] | null;
  /** Animaux concernés par la tâche (repas, litière...). */
  animals?: string[] | null;
  /** Pendant les vacances de tout le foyer. Absent : deviné d'après le nom et le groupe (`guessAway`). */
  away?: AwayMode | null;
  /** « Repartir à neuf » : replanifiée au jour `date`, tant qu'elle n'a pas été faite depuis `from`. */
  later?: { date: ISODate; from: ISODate } | null;
  /** Jour où on a proposé un autre rythme, ou changé son cycle : on n'en reparle pas avant un moment. */
  paceAsked?: ISODate | null;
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
  /** Points au total, partagés à parts égales entre les personnes de `by`. Avec un chrono : selon le temps réel. */
  points: number;
  minutes: number | null;
  /** Avec un chrono ou un temps saisi : ce que la tâche pesait au moment de la cocher (son estimation d'alors). */
  est?: number;
  /** La durée a été saisie à la main (« elle m'a pris une heure »), pas mesurée au chrono. */
  typed?: boolean;
  /** L'heure locale « HH:MM » où elle a été cochée, quand une autre tâche doit suivre après un délai. */
  clock?: string;
  /** Imprévu déclaré après coup, hors planning. */
  oneOff: boolean;
  /** Entrée créée automatiquement parce qu'une tâche globale a été faite. */
  coveredBy: string | null;
  /** Instant du dernier merci reçu. */
  thankedAt?: number | null;
  /** Qui a dit merci. */
  thanks?: PersonId[];
  /** « Pas besoin cette fois » : elle repart pour un tour, sans points ni personne. */
  skip?: boolean;
  /** Repris d'une ancienne app : sert pour la date de dernière fois, sans points ni personne. */
  imported?: boolean;
}

/** Période où une personne n'est pas là : ses tâches passent à l'autre. */
export interface Absence {
  id: string;
  /** Une personne, ou `HOUSEHOLD` : tout le foyer est en vacances. */
  person: PersonId;
  from: ISODate;
  to: ISODate;
  /** Tout le foyer : les animaux qui restent (`*` : des animaux sans fiche). Aucun : ils sont partis aussi. */
  stay?: string[];
  /** Tout le foyer : quelqu'un passe, ou dort sur place. */
  visit?: 'passe' | 'dort' | null;
  /** Tout le foyer : les consignes pour qui passe. */
  note?: string;
}

/** Proposition de confier une tâche du jour à l'autre. */
export interface Swap {
  id: string;
  taskId: string;
  date: ISODate;
  from: PersonId;
  to: PersonId;
  status: 'pending' | 'accepted' | 'declined';
  at: number;
}

/** Qui avait quoi un jour donné : une tâche pas faite reste à cette personne les jours suivants. */
export interface DayOwners {
  date: ISODate;
  by: Record<string, PersonId>;
}

export type Caps = Record<PersonId, number[]>;

export interface Chrono {
  id: string;
  /** La tâche chronométrée ; vide pour une tâche ponctuelle, décrite dans `oneOff`. */
  taskId: string | null;
  startedAt: number;
  oneOff?: { name: string; roomId: string | null; hardness: number };
}

export interface AppState {
  version: 1;
  createdOn: ISODate;
  home: Home;
  people: Person[];
  rooms: Room[];
  tasks: Task[];
  log: LogEntry[];
  /** Points que chacun prend, par jour de la semaine (lundi en premier). */
  caps: Caps;
  /** Capacités figées par semaine (clé = lundi), pour le calcul des médailles. */
  weekCaps: Record<ISODate, Caps>;
  /** Les chronos en cours (plusieurs à la fois possible). */
  chronos: Chrono[];
  absences: Absence[];
  swaps: Swap[];
  /** À qui revenaient les tâches des derniers jours, tel qu'affiché ce jour-là. */
  owners?: DayOwners[];
  /** Groupes créés (en plus de ceux déjà utilisés par les tâches). */
  groups: string[];
  rules: Rules;
  animals: Animal[];
  shop: ShopItem[];
  catSections: CatSection[];
  catItems: CatItem[];
  shopPrefs: ShopPrefs;
  wishes: Wish[];
  notes: Note[];
  expenses: Expense[];
  health: HealthEntry[];
  /** Revenus et impôts de chacun (répartition selon les revenus). */
  incomes: Income[];
  taxes: TaxYear[];
  /** Dépenses récurrentes. */
  recurring: RecurringExpense[];
  /** Photos des articles de courses. */
  photos?: Photo[];
  tags: Tag[];
  finance: FinanceSettings;
}

/** Règles générales de répartition. */
export interface Rules {
  /** Nombre maximum de tâches par jour et par personne (hors tâches à heure fixe), ou null. */
  maxPerDay: number | null;
  /**
   * Étaler le retard : quand la journée déborde des points que chacun s'est donnés pour ce jour,
   * les tâches en retard les moins pressées attendent les jours suivants. Celles prévues
   * pour aujourd'hui restent. Absent = oui.
   */
  spread?: boolean;
  /**
   * Une tâche pas faite le jour prévu reste à la personne qui l'avait ce jour-là, les jours suivants,
   * au lieu d'être redistribuée selon la charge. Absent = oui.
   */
  keepLate?: boolean;
  /**
   * La pièce prioritaire : ses tâches remplacent, le même jour, celles qu'elles englobent dans les autres pièces.
   * Absent = tout l'appartement ; null = aucune.
   */
  priorityRoom?: string | null;
}

export type Level = 'ok' | 'todo' | 'urgent';
