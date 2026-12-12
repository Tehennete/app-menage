/*
 * Import d'un compte partagé exporté en CSV (Tricount, et les exports qui lui ressemblent).
 *
 * Deux formes sont reconnues :
 * - « date, type, description, category, paid_by, total, <une colonne par personne> » ;
 * - l'export de l'app Tricount : « Title, Amount, Currency, ..., Paid by, Impacted to <nom>, Date & time, Category »
 *   (ou ses intitulés en français : « Titre, Montant, Payé par, Impacté à <nom>, Date et heure, Catégorie »).
 *
 * Chaque ligne garde exactement les parts du fichier, pour que les soldes tombent au centime près.
 */
import type { AppState, Expense, PersonId, Split, Tag } from './types';
import { apportion, ensureTags, isFastFood } from './finance';

export interface ImportRow {
  line: number;
  date: string;
  name: string;
  category: string;
  /** Nom tel qu'écrit dans le fichier. */
  paidBy: string;
  /** En centimes. */
  total: number;
  shares: Record<string, number>;
}

export interface ImportFile {
  /** Les personnes du fichier, dans l'ordre des colonnes. */
  people: string[];
  rows: ImportRow[];
  /** Lignes ignorées, avec la raison. */
  skipped: { line: number; why: string }[];
}

/* ---------- Lecture du CSV ---------- */

/** Découpe un CSV (virgules ou points-virgules, guillemets, retours à la ligne dans les guillemets). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.slice(0, src.indexOf('\n') === -1 ? undefined : src.indexOf('\n'));
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((x) => x.trim() !== '')) out.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== '')) out.push(row);
  return out;
}

/** « 12,5 », « 12.50 », « -3 », « 1 234,56 » → centimes ; vide → 0. */
const cents = (s: string | undefined): number | null => {
  const t = (s ?? '').replace(/[\s €$£]/g, '');
  if (!t) return 0;
  const n = Number(t.includes(',') && !t.includes('.') ? t.replace(',', '.') : t.replace(/,/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};

/** « 2024-01-03 », « 2024-01-03 12:00:00 », « 03/01/2024 » → « 2024-01-03 ». */
const isoDate = (s: string): string | null => {
  const t = s.trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
};

const norm = (s: string) => s.replace(/œ/gi, 'oe').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Lit le fichier ; renvoie null si ce n'est pas un compte partagé reconnu. */
export function readSharedCsv(text: string): ImportFile | null {
  const table = parseCsv(text);
  if (table.length < 1) return null;
  const head = table[0].map((h) => h.trim());
  const low = head.map(norm);
  const col = (...names: RegExp[]) => low.findIndex((h) => names.some((n) => n.test(h)));

  let people: string[];
  let shareCols: number[];
  let cDate: number, cName: number, cCat: number, cPaid: number, cTotal: number, cType: number;

  const simplePaid = low.indexOf('paid_by');
  if (simplePaid >= 0 && low.includes('total')) {
    // date, type, description, category, paid_by, total, <personnes...>
    cDate = low.indexOf('date');
    cType = low.indexOf('type');
    cName = low.indexOf('description');
    cCat = low.indexOf('category');
    cPaid = simplePaid;
    cTotal = low.indexOf('total');
    const known = new Set([cDate, cType, cName, cCat, cPaid, cTotal]);
    shareCols = head.map((_, i) => i).filter((i) => !known.has(i) && head[i] !== '');
    people = shareCols.map((i) => head[i]);
  } else {
    // Export Tricount : « Impacted to Jen » / « Impacté à Jen »
    shareCols = low.map((h, i) => (/^(impacted to|impacte a|impacte pour) /.test(h) ? i : -1)).filter((i) => i >= 0);
    if (!shareCols.length) return null;
    people = shareCols.map((i) => head[i].replace(/^\S+\s+\S+\s+/, '').trim());
    cDate = col(/^date/);
    cName = col(/^title$/, /^titre$/, /^description$/);
    cCat = col(/^category$/, /^categorie$/);
    cPaid = col(/^paid by$/, /^paye par$/);
    cTotal = col(/^amount in default currency$/, /^montant dans la devise par defaut$/, /^amount$/, /^montant$/);
    cType = col(/^transaction type$/, /^type de transaction$/, /^type$/);
  }
  if (cDate < 0 || cPaid < 0 || cTotal < 0 || !people.length) return null;

  const rows: ImportRow[] = [];
  const skipped: ImportFile['skipped'] = [];
  table.slice(1).forEach((r, i) => {
    const line = i + 2;
    const date = isoDate(r[cDate] ?? '');
    const paidBy = (r[cPaid] ?? '').trim();
    const total = cents(r[cTotal]);
    if (!date) return skipped.push({ line, why: 'date illisible' });
    if (total === null) return skipped.push({ line, why: 'montant illisible' });
    if (!people.includes(paidBy)) return skipped.push({ line, why: `payé par « ${paidBy} », inconnu` });
    const shares: Record<string, number> = {};
    for (const [k, c] of shareCols.entries()) {
      const v = cents(r[c]);
      if (v === null) return skipped.push({ line, why: 'part illisible' });
      if (v) shares[people[k]] = Math.abs(v);
    }
    const sum = Object.values(shares).reduce((a, b) => a + b, 0);
    const abs = Math.abs(total);
    if (!abs) return skipped.push({ line, why: 'montant nul' });
    if (!sum) return skipped.push({ line, why: 'personne dans la division' });
    // Petit écart d'arrondi : on recale les parts sur le total
    if (sum !== abs) {
      if (Math.abs(sum - abs) > Object.keys(shares).length) return skipped.push({ line, why: 'les parts ne font pas le total' });
      const names = Object.keys(shares);
      apportion(abs, names.map((n) => shares[n])).forEach((v, j) => (shares[names[j]] = v));
    }
    // Un montant négatif (remboursement noté à l'envers) : celui qui « paie » est en fait celui qui reçoit
    const type = cType >= 0 ? norm(r[cType] ?? '') : '';
    rows.push({ line, date, name: (r[cName] ?? '').trim(), category: cCat >= 0 ? (r[cCat] ?? '').trim() : '', paidBy, total: abs, shares, ...(type && /transfer|virement|transfert/.test(type) ? { category: 'Argent' } : {}) });
  });
  return { people, rows, skipped };
}

/* ---------- Étiquettes ---------- */

/** Étiquettes ajoutées par l'import quand il n'y a rien d'équivalent dans le foyer. */
export const EXTRA_TAGS: Tag[] = [
  { id: 'tag-danse', name: 'Danse', icon: 'music', color: '#e3a3ff' },
  { id: 'tag-sport', name: 'Sport', icon: 'dumbbell', color: '#8cc8ff' },
  { id: 'tag-encas', name: 'Encas et cafés', icon: 'coffee', color: '#f7d9a8' },
];

/** Mots du nom, du plus précis au plus vague. « Véto Sushi » est pour le chat, pas un resto. */
const KEYWORDS: [string, RegExp][] = [
  ['tag-animaux', /\b(veto|vaccin|sterilisation|croquette|animalis|animalys|maxi ?zoo|litiere|feliway|pate filles|gamelle|vermifuge|kida|milo|chat\b|chats\b|chattes)/],
  ['tag-logement', /\b(loyer|loyers|charges|caf|taxe poubelle|matelas)\b/],
  ['tag-factures', /\b(electricite|elec|ilek|internet|telephone|cheque energie|mensu)\b/],
  ['tag-abonnements', /\b(netflix|opodo|spotify|deezer|abonnement)\b/],
  ['tag-sante', /\b(medecin|pharma|pharmacie|osteo|visite medicale|dentiste|mutuelle|baume)/],
  ['tag-sport', /\b(whey|whei|salle de sport|keepcool|bulk)\b/],
  ['tag-danse', /\b(swing|wcs|(?<!glam ?)rock|savoy|jnj|danse|rolling|la plagne|bal)\b/],
  ['tag-voyages', /\b(hotel|airbnb|avion|vacances|lisbonne|auberge|taxe de sejour)\b/],
  ['tag-transport', /\b(essence|plein|peage|peages|parking|parkings|tunnel|autoroute|roulement voiture)\b/],
  ['tag-cadeaux', /\b(cadeau|cadeaux|cagnotte|bebelle|anniv|anniversaire|chocolats noel)\b/],
  ['tag-maison', /\b(weldom|weldoum|casto|brico|truffaut|gamm vert|plante|plantes|draps|gazebo|ventilo|ventilateur|eponges|piles|tournevis|aimants|rallonge|pouffe|poang|jardinage|lombricompost|chaise|sacs poubelle)/],
  ['tag-sorties', /\b(cine|cinema|escape|bowling|soiree|concert|mucem|grottes|crypte du jeu|fiesta|laser|jeu)\b/],
  ['tag-courses', /\b(courses|course|cpurses|inter|intermarche|casino|carrefour|froumai|fromage|fromages|fromagerie|terre de mars|zoumai|zouzou|panier|naturalia|biocoop|biocop|so ?bio|biocbon|legumes|pain|boulangerie|marche|primeur|spar|monoprix|flink|thiriet|oeufs|savons|savon|maxi ?co?ffee|miel|charcut|geant|leclerc|eleclerc|china marquet|yves rocher|aromazone|aroma-zone|shampoing|chips|patisserie|boucherie|pq\b|vin\b|cidre|boisson|orientissimo|paris store|oeuf|truite)/],
  ['tag-encas', /\b(starbucks|matcha|cafe|cafes|ca phe|glace|glaces|holistea|holis'tea|milkshake|daifuku|bubble|roule cannelle|pancakes|colombus|the|thes|luciole|spok|amorino|o ?h? ?faon|ofan|teavora|pralus|macarons|cannele|cookie|grignotage|mambocha)\b/],
  ['tag-resto', /\b(mcdo|mc ?do|macdo|domac|do mac|deumac|subway|sub|kebab|keb|burger|burgers|bk|kfc|pizza|pizzas|resto|restaurant|sushi|poke|ramen|deliveroo|delivroo|delivero|uber|bao|baobao|tacos|mexicain|coreen|thai|brasserie|bar|brunch|bieres|biere|donburi|yakisoba|wokyo|gimmy|daeyon|dayeon|pitaya|coogee|mokam|falafel|nouilles|udon|crousty|chikin|iwao|koishi|ko-ishi|pho|padthai|pokawa|quick|shawarmax|poulpito|limon|vapiano|glam|authentique|babke|yori|warung|fiancee|eclectique|eklektik|mok1m|carry|berliner|naandis|escalie|tarpin|tarip|robato|raviolis|pasta|domino|chinois|ta ?& ?co|tchou?c?k|blum|pizzouille|flam|eggplant|elephant rose|obell|pasino)/],
];

/** Catégories du fichier → étiquettes du foyer. Les vagues (« sans catégorie », « voyage » pour un loyer…) passent par les mots. */
const CATEGORIES: [RegExp, string][] = [
  [/^groceries|courses|alimentation/, 'tag-courses'],
  [/^junkfood|fast/, 'tag-fastfood'],
  [/^food_and_drink|uber|deliveroo|resto/, 'tag-resto'],
  [/^encas|snack|cafe/, 'tag-encas'],
  [/^animaux|animals|pets/, 'tag-animaux'],
  [/^transport/, 'tag-transport'],
  [/^cadeaux|gifts?|merci/, 'tag-cadeaux'],
  [/^travaux|plantes|maison|home/, 'tag-maison'],
  [/^sport/, 'tag-sport'],
  [/^danse/, 'tag-danse'],
  [/^healthcare|sante/, 'tag-sante'],
  [/^entertainment|sorties|loisirs/, 'tag-sorties'],
  [/^electricite|rent_and_utilities|factures/, 'tag-factures'],
  [/^vacances/, 'tag-voyages'],
  [/^shopping/, 'tag-maison'],
];

/** L'étiquette la plus probable : d'abord la catégorie quand elle est précise, puis les mots du nom. */
export function guessTag(name: string, category: string): string | null {
  const cat = norm(category);
  const vague = !cat || /^(uncategorized|sans categorie|travel|argent|other|autre)/.test(cat);
  if (!vague)
    for (const [re, id] of CATEGORIES)
      if (re.test(cat)) return id === 'tag-resto' && isFastFood(name) ? 'tag-fastfood' : id;
  if (isFastFood(name)) return 'tag-fastfood';
  const n = norm(name);
  for (const [id, re] of KEYWORDS) if (re.test(n)) return id;
  if (/^(travel|voyage)/.test(cat)) return 'tag-voyages';
  return null;
}

/* ---------- Transformation en dépenses ---------- */

const MONEY_WORDS = /\b(rembours|avance|virement|dette|equilibre|regul|depannage|sous\b|lydia|aide\b|appoint|bascule|transfert|annulation|caf\b)/;

/** Une empreinte courte et stable, pour qu'un second import ne crée pas de doublons. */
const fingerprint = (s: string): string => {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619);
    h2 = Math.imul(h2 ^ s.charCodeAt(i), 2246822507);
  }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
};

export interface ImportPlan {
  expenses: Expense[];
  /** Déjà là (même ligne importée avant). */
  already: number;
  transfers: number;
  untagged: number;
  newTags: Tag[];
  from: string;
  to: string;
}

/**
 * Prépare l'import : `who` dit quelle personne du foyer correspond à chaque nom du fichier.
 * Une ligne où une seule personne, autre que celle qui paie, porte tout le montant, et qui parle
 * d'argent (avance, remboursement, virement…), devient un remboursement ; le reste, des dépenses
 * avec les parts exactes du fichier.
 */
export function planImport(state: AppState, file: ImportFile, who: Record<string, PersonId>, now: number): ImportPlan {
  const home = state.finance.currency;
  const have = new Set(state.expenses.map((e) => e.id));
  const tagIds = new Set(ensureTags(state).tags.map((t) => t.id));
  const usedTags = new Set<string>();
  const seen = new Map<string, number>();
  const expenses: Expense[] = [];
  let already = 0;
  let transfers = 0;
  let untagged = 0;
  for (const r of file.rows) {
    const base = [r.date, r.name, r.total, r.paidBy, ...Object.entries(r.shares).flat()].join('|');
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const id = 'tc-' + fingerprint(base + '#' + n);
    if (have.has(id)) {
      already++;
      continue;
    }
    const paidBy = who[r.paidBy];
    // Deux noms du fichier peuvent désigner la même personne : leurs parts s'additionnent
    const byPerson = new Map<PersonId, number>();
    for (const [name, v] of Object.entries(r.shares)) byPerson.set(who[name], (byPerson.get(who[name]) ?? 0) + v);
    const people = [...byPerson.keys()];
    const only = people.length === 1 ? people[0] : null;
    const cat = norm(r.category);
    const transfer = !!only && only !== paidBy && (/^argent|^transfer|^virement/.test(cat) || MONEY_WORDS.test(norm(r.name)));
    let split: Split;
    if (transfer) split = { mode: 'egal', people: [only!] };
    else {
      const even = apportion(r.total, people.map(() => 1));
      split = people.every((p, i) => byPerson.get(p) === even[i])
        ? { mode: 'egal', people }
        : { mode: 'montant', people, values: Object.fromEntries(byPerson) };
    }
    let tag = transfer ? null : guessTag(r.name, r.category);
    if (tag && !tagIds.has(tag)) {
      if (EXTRA_TAGS.some((t) => t.id === tag)) usedTags.add(tag);
      else tag = null;
    }
    if (transfer) transfers++;
    else if (!tag) untagged++;
    expenses.push({
      id,
      kind: transfer ? 'remboursement' : 'depense',
      name: r.name || (transfer ? 'Remboursement' : 'Dépense'),
      date: r.date,
      amount: r.total,
      currency: home,
      rate: 1,
      paidBy,
      tag,
      split,
      by: null,
      at: now + expenses.length,
      source: 'tricount',
    });
  }
  const dates = file.rows.map((r) => r.date).sort();
  return {
    expenses,
    already,
    transfers,
    untagged,
    newTags: EXTRA_TAGS.filter((t) => usedTags.has(t.id)),
    from: dates[0] ?? '',
    to: dates[dates.length - 1] ?? '',
  };
}

export function applyImport(state: AppState, plan: ImportPlan): AppState {
  const s = ensureTags(state);
  return { ...s, tags: [...s.tags, ...plan.newTags.filter((t) => !s.tags.some((x) => x.id === t.id))], expenses: [...s.expenses, ...plan.expenses] };
}

/** Retire tout ce qui vient d'un import (les dépenses saisies dans l'app restent). */
export const removeImported = (state: AppState): AppState => ({ ...state, expenses: state.expenses.filter((e) => e.source !== 'tricount') });

/** Devine qui est qui : même prénom, sinon dans l'ordre. */
export function guessPeople(file: ImportFile, persons: { id: PersonId; name: string }[]): Record<string, PersonId> {
  const out: Record<string, PersonId> = {};
  const free = [...persons];
  for (const name of file.people) {
    const i = free.findIndex((p) => norm(p.name) === norm(name) || norm(name).includes(norm(p.name)));
    if (i >= 0) out[name] = free.splice(i, 1)[0].id;
  }
  for (const name of file.people) if (!out[name]) out[name] = (free.shift() ?? persons[0]).id;
  return out;
}
