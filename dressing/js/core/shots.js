// Photos studio des pièces : une vraie photo de boutique (fond gris très clair) à la place du
// modèle 3D, et la même pièce détourée pour composer les tenues.
// Champs d'une pièce : shot (photo), shotThumb (vignette), shotCut (détourée), shotMini (détourée, petite),
// shotH (hauteur de la pièce dans une tenue, en unités de compose.js, si elle diffère de son type).
// model (la pièce en vraie 3D, voir volume.js), pour le dressing virtuel et l'animation du matin.
// film et filmEnd : les anciennes vidéos, qui ne servent plus ; elles s'effacent à l'arrivée des modèles 3D.
// Les photos arrivent par un « pack » (fichier .json) importé depuis Profil › Sauvegarde et données :
// il n'ajoute que des images, sans toucher au reste du dressing.
// Module pur (sans DOM ni stockage), testé par tests/run.mjs.

export const SHOT_KEYS = ['shot', 'shotThumb', 'shotCut', 'shotMini', 'model'];
export const OLD_KEYS = ['film', 'filmEnd'];

const bare = (s) => !s.images?.shot && !s.images?.shotCut;
/** Un pack qui n'apporte que des modèles 3D : les photos et leur taille restent celles d'avant. */
export const onlyModels = (shots) => shots.length > 0 && shots.every((s) => s.images?.model && bare(s));
/** Un ancien pack de films, remplacé par les modèles 3D. */
export const onlyFilms = (shots) => shots.length > 0 && shots.every((s) => s.images?.film && !s.images.model && bare(s));

/**
 * Quel visuel montrer : 'shot' (photo studio), 'iso' (modèle 3D) ou 'own' (ta photo, sinon une illustration).
 * pref = réglage « Visuel des pièces » : 'shot' | '3d' | 'photo'. Ce qui n'existe pas laisse la place au suivant.
 */
export function visualOf(item, pref = 'shot') {
  const has = { shot: !!item?.shot, iso: !!item?.iso, own: !!(item?.cutout || item?.thumb) };
  const order = pref === 'photo' ? ['own', 'shot'] : pref === '3d' ? ['iso', 'shot', 'own'] : ['shot', 'iso', 'own'];
  return order.find((k) => has[k]) || 'own';
}

/** Les visuels disponibles pour une pièce, dans l'ordre du bouton de sa fiche. */
export function visualsOf(item) {
  return [['shot', !!item?.shot], ['3d', !!item?.iso], ['photo', !!(item?.cutout || item?.thumb)]].filter(([, ok]) => ok).map(([k]) => k);
}

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export const isPack = (data) => !!data && data.app === 'dressing' && data.kind === 'photos' && Array.isArray(data.shots);

/**
 * Relie chaque photo du pack à une pièce du dressing : d'abord par identifiant, puis par nom,
 * puis par mots clés (tous présents dans le nom, la marque ou le type). Une pièce ne sert qu'une fois.
 * Renvoie [{ shot, item | null }] dans l'ordre du pack.
 */
export function matchPack(items, shots) {
  const used = new Set();
  const out = shots.map((shot) => ({ shot, item: null }));
  const passes = [
    (s, it) => !!s.match?.id && s.match.id === it.id,
    (s, it) => !!s.match?.name && norm(s.match.name) === norm(it.name),
    (s, it) => {
      const words = s.match?.words || [];
      const hay = ` ${norm([it.name, it.brand, it.type].join(' '))} `;
      return words.length > 0 && words.every((w) => hay.includes(` ${norm(w)}`)) && (!s.match.category || s.match.category === it.category);
    },
  ];
  for (const ok of passes) {
    for (const m of out) {
      if (m.item) continue;
      const it = items.find((i) => !used.has(i.id) && !i.demo && ok(m.shot, i));
      if (it) {
        m.item = it;
        used.add(it.id);
      }
    }
  }
  return out;
}

/** Ce que l'import va faire : pièces illustrées, pièces ajoutées, photos sans pièce. */
export function packPlan(items, data) {
  const all = matchPack(items, data.shots);
  return {
    update: all.filter((m) => m.item),
    add: all.filter((m) => !m.item && m.shot.add),
    lost: all.filter((m) => !m.item && !m.shot.add),
  };
}

/** Images qui partent dans l'export des photos : la photo studio et sa version détourée (les vignettes se recréent d'elles). */
export const EXPORT_KEYS = ['shot', 'shotCut'];

/**
 * Répartit des éléments { size } en fichiers de `max` octets au plus, dans l'ordre.
 * Un élément plus gros que la limite part seul. Renvoie [[élément, …], …].
 */
export function splitBySize(list, max) {
  const out = [];
  let total = 0;
  for (const el of list) {
    if (!out.length || total + el.size > max) {
      out.push([]);
      total = 0;
    }
    out[out.length - 1].push(el);
    total += el.size;
  }
  return out;
}
