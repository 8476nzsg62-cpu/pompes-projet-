// Démarrage de l'application.
import { init } from './core/store.js';
import { mount } from './ui/app.js';

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

mount(document.getElementById('app'));
init();
