import { useEffect, useState } from 'react';

/** Lancé quand une nouvelle version de l'app est prête (voir main.tsx). */
export const UPDATE_EVENT = 'menage-update-ready';

/** « Nouvelle version prête » : un toucher recharge l'app, au moment choisi. */
export function UpdateBar() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const on = () => setReady(true);
    window.addEventListener(UPDATE_EVENT, on);
    return () => window.removeEventListener(UPDATE_EVENT, on);
  }, []);
  if (!ready) return null;
  return (
    <div className="updatebar" role="status">
      <span className="grow">Nouvelle version de l'app prête.</span>
      <button type="button" className="btn small ok" onClick={() => location.reload()}>Recharger</button>
      <button type="button" className="sq small" aria-label="Plus tard" onClick={() => setReady(false)}>✕</button>
    </div>
  );
}
/* v2 */
