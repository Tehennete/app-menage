import { useState } from 'react';
import type { AppState, ShopItem } from '../engine/types';
import { lineLabel } from '../engine/together';
import { formatMoney, isMoneySum, moneyInput, parseMoney } from '../engine/finance';
import { basisOf, basisSuffix, lastLinePrice, lineUnit, normalizeAmount, parseQty, setLinePrice, setLineQty } from '../engine/prices';
import { update } from '../store';

/* Les champs du prix d'une ligne achetée : dans le panier, et dans la dépense du passage en caisse. */

/** Sous le nom d'une ligne payée : son prix à la pièce, au kilo ou au litre. */
export function UnitHint({ state, item }: { state: AppState; item: ShopItem }) {
  const home = state.finance.currency;
  const cat = state.catItems.find((i) => i.id === item.cat);
  const b = basisOf(cat);
  const u = lineUnit(state, item);
  if (u) return <span className="sub unitprice">{formatMoney(u.v, home)}{u.per === 'piece' ? ' la pièce' : basisSuffix(u.per)}</span>;
  if (b !== 'piece' && item.price && parseQty(item.qty).basis !== b) return <span className="sub unitprice warn">{b === 'kg' ? 'Poids ?' : 'Volume ?'} pour le prix {b === 'kg' ? 'au kilo' : 'au litre'}</span>;
  return null;
}

/** Pour un article au kilo (ou au litre) : le poids pesé, s'il n'est pas déjà dans la quantité. */
export function AmountInput({ state, item }: { state: AppState; item: ShopItem }) {
  const cat = state.catItems.find((i) => i.id === item.cat);
  const b = basisOf(cat);
  const q = parseQty(item.qty);
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  if (b === 'piece' || q.basis === b) return null;
  const commit = () => {
    if (!text.trim()) return setBad(false);
    const v = normalizeAmount(text, b);
    if (!v) return setBad(true);
    setBad(false);
    update((s) => setLineQty(s, item.id, v, Date.now()));
  };
  return (
    <input
      className={'input small amountinput' + (bad ? ' bad' : '')}
      inputMode="decimal"
      aria-label={(b === 'kg' ? 'Poids : ' : 'Volume : ') + lineLabel(item)}
      placeholder={b === 'kg' ? 'g / kg' : 'cl / L'}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

/**
 * Le prix payé pour une ligne achetée : on le tape, il rejoint l'historique de l'article. Sans prix, le champ
 * montre le dernier prix noté (en pâle) : le toucher le reprend tel quel, prêt à corriger, et le confirme.
 */
export function PriceInput({ state, item }: { state: AppState; item: ShopItem }) {
  const home = state.finance.currency;
  const [text, setText] = useState(item.price ? moneyInput(item.price, home) : '');
  const [touched, setTouched] = useState(!!item.price);
  const last = item.price ? null : lastLinePrice(state, item);
  const proposed = !touched && last ? moneyInput(last, home) : '';
  const commit = () => {
    if (!touched) return;
    const v = text.trim() ? parseMoney(text, home) : null;
    if (v !== null && Number.isNaN(v)) return;
    if (v !== null && v > 0 && isMoneySum(text)) setText(moneyInput(v, home));
    if ((v ?? 0) === (item.price ?? 0)) return;
    update((s) => setLinePrice(s, item.id, v, Date.now()));
  };
  return (
    <input
      className={'input small priceinput' + (proposed ? ' proposed' : '')}
      inputMode="decimal"
      aria-label={'Prix payé : ' + lineLabel(item)}
      title={proposed ? 'Dernier prix noté : touchez pour le garder ou le corriger' : undefined}
      placeholder="Prix"
      value={proposed || text}
      onFocus={(e) => {
        if (touched) return;
        setTouched(true);
        if (proposed) {
          setText(proposed);
          const el = e.target;
          requestAnimationFrame(() => el.select());
        }
      }}
      onChange={(e) => {
        setTouched(true);
        setText(e.target.value);
      }}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}
