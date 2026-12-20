import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/pixelify-sans/latin-400.css';
import '@fontsource/pixelify-sans/latin-600.css';
import '@fontsource/pixelify-sans/latin-700.css';
import '@fontsource/m-plus-rounded-1c/latin-400.css';
import '@fontsource/m-plus-rounded-1c/latin-500.css';
import '@fontsource/m-plus-rounded-1c/latin-700.css';
import './styles.css';
import { preloadPhotos } from './photoStore';
import { UPDATE_EVENT } from './ui/UpdateBar';

// Pas de zoom à deux doigts (Safari sur iPhone ignore la consigne de la page)
document.addEventListener('gesturestart', (e) => e.preventDefault());

// Les photos (rangées à part, dans IndexedDB) sont lues avant les données de l'app, qui en ont besoin
void (async () => {
  await preloadPhotos();
  const [{ App }, { initSync, requestHousehold }] = await Promise.all([import('./App'), import('./sync/manager')]);
  initSync();
  // Une notification d'un autre foyer, touchée : l'app ouvre ce foyer (au lancement par l'adresse, sinon par un message)
  try {
    const url = new URL(location.href);
    const foyer = url.searchParams.get('foyer');
    if (foyer) {
      requestHousehold(foyer);
      url.searchParams.delete('foyer');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  } catch {
    /* adresse illisible : rien à faire */
  }
  navigator.serviceWorker?.addEventListener('message', (e: MessageEvent) => {
    if (e.data?.type === 'foyer' && typeof e.data.id === 'string') requestHousehold(e.data.id);
  });
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
})();

// Service worker : rend l'app installable et utilisable hors ligne.
// Ignoré quand l'app est affichée dans un cadre (aperçu) ou si le navigateur le refuse.
// Une nouvelle version mise en ligne prend la main : l'app propose de recharger (sans couper une saisie).
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.top === window) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) window.dispatchEvent(new Event(UPDATE_EVENT));
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        // Certains navigateurs (ou un mode privé) ne rendent rien : pas de mise à jour à surveiller
        if (!reg) return;
        // Une app installée reste ouverte longtemps : on regarde s'il y a du nouveau au retour sur l'app et toutes les heures
        const check = () => void reg.update().catch(() => {});
        document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
        setInterval(check, 60 * 60 * 1000);
      })
      .catch(() => {});
  });
}
