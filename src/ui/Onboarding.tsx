import { useState } from 'react';
import type { AppState, HomeKind, PersonId } from '../engine/types';
import { HOME_KINDS, type Pet, setupState } from '../engine/actions';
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
 * Écran d'accueil : type de foyer, personnes, animaux, puis qui utilise cet appareil.
 * `onDone` reçoit le foyer préparé et la personne de l'appareil.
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
  const [pets, setPets] = useState<Pet[]>([]);
  const [examples, setExamples] = useState(true);
  const [petNames, setPetNames] = useState<Record<Pet, string>>({ chat: '', chien: '' });
  const [me, setMe] = useState(0);
  const filled = names.map((n) => n.trim()).filter(Boolean);

  const pickKind = (k: HomeKind) => {
    setKind(k);
    setNames(Array.from({ length: DEFAULT_PEOPLE[k] }, (_, i) => names[i] ?? ''));
    setHome(k === 'seul' ? 'Chez moi' : k === 'coloc' ? 'La coloc' : k === 'famille' ? 'La maison' : 'Notre foyer');
    setStep(1);
  };
  const togglePet = (p: Pet) => setPets(pets.includes(p) ? pets.filter((x) => x !== p) : [...pets, p]);
  const finish = () => {
    const animals = pets.flatMap((sp) => petNames[sp].split(/[,;]| et /).map((n) => n.trim()).filter(Boolean).map((name) => ({ name, species: sp })));
    const state = setupState(todayISO(), { kind, name: home, people: filled, pets, animals, examples });
    onDone(state, state.people[Math.min(me, state.people.length - 1)].id);
  };

  return (
    <div className="screen onboarding">
      <header className="head">
        <div className="head-text">
          <span className="sub">{step === 0 ? 'Bienvenue' : `Étape ${step} sur 3`}</span>
          <h1>{['Votre foyer', 'Qui vit ici ?', 'Les animaux', "Et vous ?"][step]}</h1>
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
          <span className="field-label">{kind === 'seul' ? 'Votre prénom' : 'Les personnes'}</span>
          <div className="col">
            {names.map((n, i) => (
              <div className="roomedit" key={i}>
                <input
                  className="input"
                  aria-label={'Prénom ' + (i + 1)}
                  placeholder={kind === 'famille' && i >= 2 ? 'Prénom (un enfant, par exemple)' : 'Prénom'}
                  value={n}
                  onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))}
                />
                {names.length > 1 ? (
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
            <button type="button" className="btn primary" disabled={!filled.length} onClick={() => setStep(2)}>Suivant</button>
          </div>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <p className="sub">Des animaux à nourrir ou promener ? On ajoutera leurs tâches.</p>
          <div className="grid2">
            {(['chat', 'chien'] as Pet[]).map((p) => (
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
            <button type="button" className="btn primary" onClick={() => (filled.length === 1 ? finish() : setStep(3))}>
              {filled.length === 1 ? 'Commencer' : 'Suivant'}
            </button>
          </div>
        </>
      ) : null}

      {step === 3 ? (
        <>
          <p className="sub">Qui utilise cet appareil ? Ses tâches cochées seront à son nom.</p>
          <div className="col">
            {filled.map((n, i) => (
              <button key={i} type="button" className={'btn' + (me === i ? ' picked' : '')} aria-pressed={me === i} onClick={() => setMe(i)}>
                <span>{n}</span>
              </button>
            ))}
          </div>
          <div className="grid2">
            <button type="button" className="btn" onClick={() => setStep(2)}>Retour</button>
            <button type="button" className="btn primary" onClick={finish}>Commencer</button>
          </div>
        </>
      ) : null}
    </div>
  );
}
