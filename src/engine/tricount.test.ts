import { describe, expect, it } from 'vitest';
import { balances, settle } from './finance';
import { applyImport, guessPeople, guessTag, parseCsv, planImport, readSharedCsv, removeImported } from './tricount';
import type { AppState } from './types';

const base = (): AppState =>
  ({ people: [{ id: 'h', name: 'Hugo' }, { id: 'j', name: 'Jennifer' }], expenses: [], tags: [], finance: { currency: 'EUR' } }) as unknown as AppState;

const SIMPLE = `date,type,description,category,paid_by,total,Le Chaton,La Chachat
2026-12-04,expense,Froumaï,UNCATEGORIZED,La Chachat,23.91,11.96,11.95
2026-11-29,expense,Légumes,UNCATEGORIZED,La Chachat,22.6,2.6,20
2026-11-06,expense,Véto Sushi,Animaux 🐱,La Chachat,245,122.5,122.5
2026-09-03,expense,Remboursement,UNCATEGORIZED,Le Chaton,300,,300
2022-11-30,expense,"Chinois, nouilles et riz et soja",GROCERIES,Le Chaton,33,16.5,16.5
2021-08-17,expense,Le centime d'amour ❤️,UNCATEGORIZED,Le Chaton,0.01,0.01,
`;

describe('import Tricount', () => {
  it('lit le CSV, guillemets et virgules compris', () => {
    expect(parseCsv('a,"b, c",d\n1,"x ""y""",3\n')).toEqual([['a', 'b, c', 'd'], ['1', 'x "y"', '3']]);
    const f = readSharedCsv(SIMPLE)!;
    expect(f.people).toEqual(['Le Chaton', 'La Chachat']);
    expect(f.rows).toHaveLength(6);
    expect(f.rows[4].name).toBe('Chinois, nouilles et riz et soja');
    expect(f.rows[0]).toMatchObject({ date: '2026-12-04', total: 2391, paidBy: 'La Chachat', shares: { 'Le Chaton': 1196, 'La Chachat': 1195 } });
  });

  it('garde les parts exactes, reconnaît les remboursements, et le solde tombe au centime', () => {
    const f = readSharedCsv(SIMPLE)!;
    const who = guessPeople(f, [{ id: 'h', name: 'Hugo' }, { id: 'j', name: 'Jennifer' }]);
    expect(who).toEqual({ 'Le Chaton': 'h', 'La Chachat': 'j' });
    const plan = planImport(base(), f, who, 1);
    const byName = Object.fromEntries(plan.expenses.map((e) => [e.name, e]));
    expect(byName['Froumaï'].split).toEqual({ mode: 'egal', people: ['h', 'j'] });
    expect(byName['Légumes'].split).toEqual({ mode: 'montant', people: ['h', 'j'], values: { h: 260, j: 2000 } });
    expect(byName['Remboursement']).toMatchObject({ kind: 'remboursement', paidBy: 'h', split: { people: ['j'] }, tag: null });
    expect(byName['Véto Sushi'].tag).toBe('tag-animaux');
    expect(byName['Froumaï'].tag).toBe('tag-courses');
    // Le même calcul que Tricount, à la main
    let h = 0;
    for (const r of f.rows) {
      if (r.paidBy === 'Le Chaton') h += r.total;
      h -= r.shares['Le Chaton'] ?? 0;
    }
    const s = applyImport(base(), plan);
    expect(balances(s).h).toBe(h);
    expect(settle(balances(s))).toEqual([{ from: 'j', to: 'h', amount: h }]);
  });

  it("un second import n'ajoute rien, et on peut retirer l'import", () => {
    const f = readSharedCsv(SIMPLE)!;
    const who = { 'Le Chaton': 'h', 'La Chachat': 'j' };
    const s = applyImport(base(), planImport(base(), f, who, 1));
    const again = planImport(s, f, who, 2);
    expect(again.expenses).toHaveLength(0);
    expect(again.already).toBe(6);
    expect(removeImported(s).expenses).toHaveLength(0);
  });

  it("lit aussi l'export de l'app Tricount (une colonne « Impacted to » par personne)", () => {
    const csv = `"Title","Amount","Currency","Exchange rate","Amount in default currency","Paid by","Paid for Jen","Paid for Hugo","Impacted to Jen","Impacted to Hugo","Date & time","Category","Transaction type"
"Courses","42.00","EUR","1","42.00","Hugo","21.00","21.00","21.00","21.00","2025-01-03 12:00:00","Groceries","Normal"
"Virement","10.00","EUR","1","10.00","Jen","10.00","0.00","0.00","10.00","2025-01-04 09:00:00","","Money transfer"`;
    const f = readSharedCsv(csv)!;
    expect(f.people).toEqual(['Jen', 'Hugo']);
    const plan = planImport(base(), f, guessPeople(f, [{ id: 'h', name: 'Hugo' }, { id: 'j', name: 'Jennifer' }]), 1);
    expect(plan.expenses.map((e) => [e.kind, e.paidBy, e.split.people])).toEqual([['depense', 'h', ['j', 'h']], ['remboursement', 'j', ['h']]]);
  });

  it('devine les étiquettes', () => {
    expect(guessTag('Glam rock', 'UNCATEGORIZED')).toBe('tag-fastfood');
    expect(guessTag('Mcdo Jen', 'FOOD_AND_DRINK')).toBe('tag-fastfood');
    expect(guessTag('Sushi', 'FOOD_AND_DRINK')).toBe('tag-resto');
    expect(guessTag('Soirée rock RC', 'UNCATEGORIZED')).toBe('tag-danse');
    expect(guessTag('Loyer + autre', 'TRAVEL')).toBe('tag-logement');
    expect(guessTag('Essence', 'UNCATEGORIZED')).toBe('tag-transport');
    expect(guessTag('Œuf Et Feta', 'UNCATEGORIZED')).toBe('tag-courses');
    expect(guessTag('Truc', 'UNCATEGORIZED')).toBeNull();
  });

  it('refuse un fichier qui ne ressemble pas à un compte partagé', () => {
    expect(readSharedCsv('a,b\n1,2')).toBeNull();
  });
});
