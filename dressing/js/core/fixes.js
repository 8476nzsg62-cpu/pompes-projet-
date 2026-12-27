// Corrections de fiches demandées par leur propriétaire, faites une seule fois au démarrage.
// La pièce est reconnue par son identifiant : aucun autre dressing n'est concerné.
// Module pur (sans DOM ni stockage), testé par tests/run.mjs.
import { suggestOccasions } from './taxonomy.js';

const FIXES = [
  {
    key: 'pantalon-noir',
    id: '077b6b07-d18d-47d4-ab61-27372ac77ce5',
    // rien à faire si la fiche a déjà été corrigée à la main
    when: (it) => it.type === 'Pantalon de costume',
    // un pantalon à pinces de tous les jours, pas un bas de costume
    patch: (it) => {
      const next = { ...it, type: 'Pantalon', formality: 3, styles: (it.styles || []).filter((s) => s !== 'Business') };
      if (it.name === 'Pantalon de costume noir') next.name = 'Pantalon noir à pinces';
      // il va maintenant partout où va un pantalon, en plus des occasions déjà notées
      next.occasions = [...new Set([...suggestOccasions(next), ...(it.occasions || [])])];
      return next;
    },
  },
];

/** Renvoie les pièces à réenregistrer (déjà corrigées), ou [] s'il n'y a rien à faire. */
export function pendingFixes(items) {
  const out = [];
  for (const f of FIXES) {
    const it = items.find((i) => i.id === f.id);
    if (!it || (it.fixed || []).includes(f.key) || !f.when(it)) continue;
    out.push({ ...f.patch(it), fixed: [...(it.fixed || []), f.key] });
  }
  return out;
}
