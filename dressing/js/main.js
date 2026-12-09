// Démarrage de l'application.
import { init } from './core/store.js';
import { mount } from './ui/app.js';

const preview = !!window.__DRESSING_PREVIEW__;
if (!preview && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () =>
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update())
      .catch(() => {}),
  );
  // Une nouvelle version vient de s'installer : on recharge une fois pour l'afficher.
  let reloading = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
}

mount(document.getElementById('app'));
init();
