import { useState } from 'react';
import type { AppState, HomeKind, PersonId } from '../engine/types';
import { HOME_KINDS, setupState } from '../engine/actions';

/** Au démarrage, on ne propose que chats et chien ; les autres animaux s'ajoutent ensuite dans Foyer. */
type StartPet = 'chat' | 'chien';
import { todayISO } from '../engine/dates';
import { Field } from './common';
import { Cat, Icon } from './sprites';

const DEFAULT_PEOPLE: Record<HomeKind, number> = { seul: 1, couple: 2, coloc: 3, famille: 3 };
const KIND_CATS: Record<HomeKind, ('roux' | 'blanc' | 'noir' | 'calico' | 'siamois')[]> = {
  seul: ['roux'],
  couple: ['roux', 'blanc'],
  coloc: ['noir', 'calico', 'siamois'],
  famille: ['roux', 'blanc', 'calico'],
};

/**
 * Écran d'accueil : type de foyer, son pseudo puis ceux des autres, animaux.
 * La personne qui remplit est celle de l'appareil (la première) ; `onDone` reçoit le foyer et son identifiant.
 */
export function Onboarding({ onDone, onJoin, onCancel }: {
  onDone: (state: AppState, me: PersonId) => void;
  /** Rejoindre un foyer existant (proposé seulement si la synchronisation est disponible). */
  onJoin?: () => void;
  onCancel?: () => void;
}) {
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<HomeKind>('couple');
  const [home, setHome] = useState('');
  const [names, setNames] = useState<string[]>(['', '']);
  const [pets, setPets] = useState<StartPet[]>([]);
  const [examples, setExamples] = useState(true);
  const [petNames, setPetNames] = useState<Record<StartPet, string>>({ chat: '', chien: '' });
  const mine = names[0]?.trim() ?? '';
  const filled = names.map((n) => n.trim()).filter(Boolean);

  const pickKind = (k: HomeKind) => {
    setKind(k);
    setNames(Array.from({ length: DEFAULT_PEOPLE[k] }, (_, i) => names[i] ?? ''));
    setHome(k === 'seul' ? 'Chez moi' : k === 'coloc' ? 'La coloc' : k === 'famille' ? 'La maison' : 'Notre foyer');
    setStep(1);
  };
  const togglePet = (p: StartPet) => setPets(pets.includes(p) ? pets.filter((x) => x !== p) : [...pets, p]);
  const finish = () => {
    const animals = pets.flatMap((sp) => petNames[sp].split(/[,;]| et /).map((n) => n.trim()).filter(Boolean).map((name) => ({ name, species: sp })));
    const state = setupState(todayISO(), { kind, name: home, people: filled, pets, animals, examples });
    // Son pseudo est le premier : c'est la personne de cet appareil
    onDone(state, state.people[0].id);
  };

  return (
    <div className="screen onboarding">
      <header className="head">
        <div className="head-text">
          <span className="sub">{step === 0 ? 'Bienvenue' : `Étape ${step} sur 2`}</span>
          <h1>{['Votre foyer', 'Qui vit ici ?', 'Les animaux'][step]}</h1>
        </div>
        {onCancel ? (
          <button type="button" className="iconbtn" aria-label="Annuler" onClick={onCancel}><Icon name="close" size={16} /></button>
        ) : null}
      </header>

      {step === 0 ? (
        <>
          <p className="sub">Pour commencer, quel genre de foyer ? Tout reste modifiable ensuite.</p>
          <div className="col">
            {HOME_KINDS.map((k) => (
              <button key={k.id} type="button" className="card kindcard" onClick={() => pickKind(k.id)}>
                <span className="cats">{KIND_CATS[k.id].map((c, i) => <Cat key={i} fur={c} size={30} />)}</span>
                <span className="col tight grow">
                  <span className="px kind-name">{k.label}</span>
                  <span className="sub">{k.hint}</span>
                </span>
              </button>
            ))}
          </div>
          {onJoin ? (
            <button type="button" className="btn" onClick={onJoin}>J'ai un code pour rejoindre un foyer</button>
          ) : null}
        </>
      ) : null}

      {step === 1 ? (
        <>
          <Field label="Nom du foyer">
            <input className="input" aria-label="Nom du foyer" value={home} onChange={(e) => setHome(e.target.value)} />
          </Field>
          <Field label="Votre pseudo" hint="Votre nom dans l'app : prénom, surnom, ce que vous voulez. C'est vous sur cet appareil.">
            <input className="input" aria-label="Votre pseudo" placeholder="Votre pseudo" value={names[0] ?? ''} autoComplete="nickname" onChange={(e) => setNames(names.map((x, j) => (j === 0 ? e.target.value : x)))} />
          </Field>
          {kind !== 'seul' ? <span className="field-label">{names.length > 2 ? 'Les autres personnes' : "L'autre personne"}</span> : null}
          <div className="col">
            {names.map((n, i) => i === 0 ? null : (
              <div className="roomedit" key={i}>
                <input
                  className="input"
                  aria-label={'Pseudo ' + (i + 1)}
                  placeholder={kind === 'famille' && i >= 2 ? 'Son pseudo (un enfant, par exemple)' : 'Son pseudo'}
                  value={n}
                  onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))}
                />
                {names.length > 2 ? (
                  <button type="button" className="sq" aria-label={'Retirer la personne ' + (i + 1)} onClick={() => setNames(names.filter((_, j) => j !== i))}>
                    <Icon name="close" size={12} />
                  </button>
                ) : null}
              </div>
            ))}
            {kind !== 'seul' ? (
              <button type="button" className="btn small" onClick={() => setNames([...names, ''])}>+ Ajouter une personne</button>
            ) : null}
          </div>
          {kind === 'famille' ? (
            <span className="hint">Chacun pourra avoir son compte ou non : les plus jeunes peuvent être gérés par les adultes.</span>
          ) : null}
          <div className="grid2">
            <button type="button" className="btn" onClick={() => setStep(0)}>Retour</button>
            <button type="button" className="btn primary" disabled={!mine} onClick={() => setStep(2)}>Suivant</button>
          </div>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <p className="sub">Des animaux à nourrir ou promener ? On ajoutera leurs tâches.</p>
          <div className="grid2">
            {(['chat', 'chien'] as StartPet[]).map((p) => (
              <button key={p} type="button" className={'btn' + (pets.includes(p) ? ' picked' : '')} aria-pressed={pets.includes(p)} onClick={() => togglePet(p)}>
                <Cat fur={p === 'chat' ? 'gris' : 'roux'} species={p} size={26} />
                <span>{p === 'chat' ? 'Des chats' : 'Un chien'}</span>
              </button>
            ))}
          </div>
          {pets.map((p) => (
            <Field key={p} label={p === 'chat' ? 'Leurs prénoms (facultatif)' : 'Son prénom (facultatif)'} hint={p === 'chat' ? 'Séparés par des virgules. Chacun aura sa fiche.' : 'Il aura sa fiche, avec ses promenades et ses repas.'}>
              <input className="input" aria-label={p === 'chat' ? 'Prénoms des chats' : 'Prénom du chien'} placeholder={p === 'chat' ? 'Mimi, Pixel' : 'Rex'} value={petNames[p]} onChange={(e) => setPetNames({ ...petNames, [p]: e.target.value })} />
            </Field>
          ))}
          <label className="checkline">
            <input type="checkbox" checked={examples} onChange={(e) => setExamples(e.target.checked)} />
            <span>Commencer avec des pièces et des tâches courantes (à adapter ensuite)</span>
          </label>
          <div className="grid2">
            <button type="button" className="btn" onClick={() => setStep(1)}>Retour</button>
            <button type="button" className="btn primary" onClick={finish}>Commencer</button>
          </div>
        </>
      ) : null}

    </div>
  );
}
