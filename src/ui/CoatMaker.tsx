import { type CSSProperties, useState } from 'react';
import type { Accessory, Coat, Species } from '../engine/types';
import { type CoatLook, EYES, EYE_IDS, HAIRS, MOTIFS, PATCHES, TINTS, TINT_IDS, type Tint, encodeCoat, isCustom, lookLabel, lookOf } from './coat';
import { Cat, Icon } from './sprites';

/** Une rangée de pastilles de couleur. */
function Swatches<T extends string>({ label, value, options, onPick }: { label: string; value: T | null; options: { id: T; label: string; fill: string }[]; onPick: (id: T) => void }) {
  return (
    <div className="col tight">
      <span className="field-label">{label}</span>
      <div className="swatches" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.id} type="button" className={'swatch' + (value === o.id ? ' on' : '')} aria-pressed={value === o.id} aria-label={o.label} title={o.label} style={{ '--fill': o.fill } as CSSProperties} onClick={() => onPick(o.id)} />
        ))}
      </div>
    </div>
  );
}

/** La teinte et son ombre, en deux moitiés : on voit ce que donnera le pelage. */
const fillOf = (t: Tint): string => `linear-gradient(135deg, ${TINTS[t].F} 0 62%, ${TINTS[t].D} 62%)`;
const TINT_OPTIONS = TINT_IDS.map((id) => ({ id, label: TINTS[id].label, fill: fillOf(id) }));

/**
 * Composer un pelage : le motif, les taches, le poil, puis les couleurs et les yeux.
 * Chaque choix montre l'animal tel qu'il serait ; on part du pelage en cours, tout fait ou déjà composé.
 */
export function CoatMaker({ fur, species, acc, onChange }: { fur: Coat; species: Species; acc: Accessory; onChange: (fur: Coat) => void }) {
  const [open, setOpen] = useState(isCustom(fur));
  const look = lookOf(fur);
  const set = (patch: Partial<CoatLook>) => onChange(encodeCoat({ ...look, ...patch }));
  const preview = (patch: Partial<CoatLook>) => <Cat species={species} fur={encodeCoat({ ...look, ...patch })} acc={acc} size={36} />;
  const motif = MOTIFS.find((m) => m.id === look.motif)!;
  // Tant qu'un modèle tout fait est choisi, rien n'est allumé ici : ni les motifs, ni les couleurs
  const custom = isCustom(fur);
  const lit = <T extends string>(v: T): T | null => (custom ? v : null);
  // Ni poil ni museau pour l'oiseau et la tortue : on ne propose que ce qui se voit
  const furry = species !== 'oiseau' && species !== 'tortue';

  if (!open) {
    return (
      <button type="button" className="btn with-icon center" aria-expanded="false" onClick={() => setOpen(true)}>
        <Icon name="paw" size={16} /> Composer son pelage
      </button>
    );
  }
  return (
    <div className="card col coatmaker" role="group" aria-label="Pelage sur mesure">
      {/* L'animal tel qu'il est en ce moment reste sous les yeux pendant qu'on descend dans les couleurs */}
      <div className="coat-live">
        <Cat species={species} fur={fur} acc={acc} size={48} />
        <span className="col tight grow">
          <span className="px">Pelage sur mesure</span>
          <span className="sub" role="status">{custom ? lookLabel(look) : 'Chaque choix part du modèle choisi au-dessus.'}</span>
        </span>
        <button type="button" className="linkbtn" aria-expanded="true" onClick={() => setOpen(false)}>Replier</button>
      </div>

      <span className="field-label">Motif</span>
      <div className="coat-opts" role="group" aria-label="Motif">
        {MOTIFS.map((m) => (
          <button key={m.id} type="button" className={'coat-opt' + (custom && look.motif === m.id ? ' on' : '')} aria-pressed={custom && look.motif === m.id} onClick={() => set({ motif: m.id })}>
            {preview({ motif: m.id })}
            <span>{m.label}</span>
          </button>
        ))}
      </div>

      <span className="field-label">Taches</span>
      <div className="coat-opts" role="group" aria-label="Taches">
        {PATCHES.map((p) => (
          <button key={p.id} type="button" className={'coat-opt' + (custom && look.patches === p.id ? ' on' : '')} aria-pressed={custom && look.patches === p.id} onClick={() => set({ patches: p.id })}>
            {preview({ patches: p.id })}
            <span>{p.label}</span>
          </button>
        ))}
      </div>

      {furry ? (
        <>
          <span className="field-label">Poil</span>
          <div className="coat-opts" role="group" aria-label="Poil">
            {HAIRS.map((h) => (
              <button key={h.id} type="button" className={'coat-opt' + (custom && look.hair === h.id ? ' on' : '')} aria-pressed={custom && look.hair === h.id} onClick={() => set({ hair: h.id })}>
                {preview({ hair: h.id })}
                <span>{h.label}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}

      <Swatches label="Couleur du fond" value={lit(look.base)} options={TINT_OPTIONS} onPick={(base) => set({ base })} />
      {look.motif !== 'uni' ? (
        <Swatches
          label={`Couleur du motif (${motif.marks.toLowerCase()})`}
          value={lit(look.marks)}
          options={[{ id: 'ombre' as const, label: 'Ton sur ton', fill: `linear-gradient(135deg, ${TINTS[look.base].F} 0 38%, ${TINTS[look.base].D} 38%)` }, ...TINT_OPTIONS]}
          onPick={(marks) => set({ marks })}
        />
      ) : null}
      {look.patches !== 'aucune' ? <Swatches label={look.patches === 'deux' ? 'Couleur de la première tache' : 'Couleur des taches'} value={lit(look.patch)} options={TINT_OPTIONS} onPick={(patch) => set({ patch })} /> : null}
      {look.patches === 'deux' ? <Swatches label="Couleur de la deuxième tache" value={lit(look.patch2)} options={TINT_OPTIONS} onPick={(patch2) => set({ patch2 })} /> : null}
      <Swatches
        label="Yeux"
        value={lit(look.eyes)}
        options={EYE_IDS.map((id) => ({ id, label: EYES[id].label, fill: EYES[id].right ? `linear-gradient(90deg, ${EYES[id].color} 50%, ${EYES[id].right} 50%)` : EYES[id].color }))}
        onPick={(eyes) => set({ eyes })}
      />
    </div>
  );
}
