import { useEffect, useState } from 'react';
import { CURRENT, type Release, fetchNews, newsSince } from './news';

/** Lancé quand une nouvelle version de l'app est prête (voir main.tsx). */
export const UPDATE_EVENT = 'menage-update-ready';

/** La liste des nouveautés, version par version. */
export function NewsList({ releases }: { releases: Release[] }) {
  return (
    <ul className="newslist">
      {releases.flatMap((r) => r.items.map((it, i) => <li key={r.id + '-' + i}>{it}</li>))}
    </ul>
  );
}

/** « Nouvelle version prête » : un toucher recharge l'app, au moment choisi ; le bouton « i » dit ce qui change. */
export function UpdateBar() {
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  // undefined : en cours de lecture ; null : illisible (hors ligne) ; sinon ce qui est nouveau
  const [news, setNews] = useState<Release[] | null | undefined>(undefined);
  useEffect(() => {
    const on = () => {
      setReady(true);
      void fetchNews().then((all) => setNews(all ? newsSince(all, CURRENT) : null));
    };
    window.addEventListener(UPDATE_EVENT, on);
    return () => window.removeEventListener(UPDATE_EVENT, on);
  }, []);
  if (!ready) return null;
  return (
    <div className="updatebar" role="status">
      {open ? (
        <div className="updatenews" role="region" aria-label="Nouveautés de cette version">
          <span className="px">Ce qui change</span>
          {news === undefined ? <span className="sub">Lecture des nouveautés...</span> : null}
          {news === null ? <span className="sub">La liste des nouveautés n'a pas pu être lue (pas de connexion ?). Vous la retrouverez dans Réglages, onglet Moi.</span> : null}
          {news && news.length === 0 ? <span className="sub">Des corrections et de petites améliorations.</span> : null}
          {news && news.length ? <NewsList releases={news} /> : null}
        </div>
      ) : null}
      <div className="updatebar-row">
        <span className="grow">Nouvelle version prête.</span>
        {/* Le « i » : un vrai bouton, en relief, qui s'enfonce quand la liste est ouverte */}
        <button type="button" className={'infobtn' + (open ? ' on' : '')} aria-expanded={open} aria-label="Quoi de neuf dans cette version ?" title="Quoi de neuf ?" onClick={() => setOpen(!open)}>i</button>
        <button type="button" className="btn small ok" onClick={() => location.reload()}>Recharger</button>
        <button type="button" className="sq small" aria-label="Plus tard" onClick={() => setReady(false)}>✕</button>
      </div>
    </div>
  );
}
