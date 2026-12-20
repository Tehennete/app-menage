import { useRef, useState } from 'react';
import type React from 'react';

/** Charge une image (photo prise ou choisie) pour la dessiner. */
async function decode(file: Blob): Promise<{ img: CanvasImageSource; w: number; h: number; close: () => void }> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { img: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
  } catch {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    await img.decode();
    return { img, w: img.naturalWidth, h: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  }
}

/**
 * Réduit une photo en vignette (240 px au plus grand côté, WebP ou JPEG) : quelques kilo-octets,
 * pour qu'elle se synchronise vite et ne remplisse pas le téléphone.
 */
export async function shrinkPhoto(file: Blob, max = 240): Promise<string> {
  const { img, w, h, close } = await decode(file);
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  close();
  let url = c.toDataURL('image/webp', 0.72);
  if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/jpeg', 0.75);
  return url;
}

/** Une vignette carrée. */
export function Thumb({ src, size = 36, faded = false, alt = '' }: { src: string; size?: number; faded?: boolean; alt?: string }) {
  return <img className={'thumb' + (faded ? ' faded' : '')} src={src} alt={alt} width={size} height={size} style={{ width: size, height: size }} draggable={false} />;
}

/**
 * Deux boutons : l'appareil photo (capture, l'objectif de dos) et la galerie. Sur Android, un seul champ
 * « image » n'ouvre souvent que la galerie : l'appareil photo a besoin de son propre champ.
 */
export function PhotoButton({ label, onPhoto, className = 'btn small' }: { label: string; onPhoto: (data: string) => void; className?: string }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const read = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError(false);
    try {
      onPhoto(await shrinkPhoto(file));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <span className="photobtns">
        <button type="button" className={className} disabled={busy} onClick={() => camera.current?.click()}>
          {busy ? 'Photo…' : label}
        </button>
        <button type="button" className={className} disabled={busy} aria-label={'Galerie : ' + label} title="Choisir dans la galerie" onClick={() => gallery.current?.click()}>
          Galerie
        </button>
      </span>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label={label} onChange={read} />
      <input ref={gallery} type="file" accept="image/*" hidden aria-label={'Galerie : ' + label} onChange={read} />
      {error ? <span className="hint warnline">Cette image n’a pas pu être lue.</span> : null}
    </>
  );
}
