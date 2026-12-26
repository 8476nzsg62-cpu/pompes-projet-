// Clair ou sombre, posé avant le premier affichage (script classique : il passe avant la feuille de style).
// La suite (changement de réglage, passage au mode sombre de l'iPhone) est dans core/themes.js.
(function () {
  var theme = 'auto';
  try {
    theme = localStorage.getItem('dressing-theme') || theme;
  } catch (e) {
    /* stockage indisponible : on suit l'iPhone */
  }
  var dark = theme === 'sombre' || (theme !== 'clair' && !!window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.mode = dark ? 'dark' : 'light';
})();
