// Vérifications rapides, sans dépendance : node dressing/tests/run.mjs
process.env.TZ = 'Europe/Paris';
const here = new URL('..', import.meta.url);
const { recommend, learn, emptyMemory, repeatBlocks, weatherPlan } = await import(new URL('js/core/engine.js', here));
const Q = await import(new URL('js/core/questions.js', here));
const { demoItems } = await import(new URL('js/core/demo.js', here));
const { manualWeather } = await import(new URL('js/core/weather.js', here));
const { eventsOn } = await import(new URL('js/core/ics.js', here));
const { evaluatePurchase, wardrobeGaps, hideEntry } = await import(new URL('js/core/shopping.js', here));
const W = await import(new URL('notifier/worker.js', here));
const { styleAnalysis } = await import(new URL('js/core/style.js', here));
const { parseRef, splitRefs } = await import(new URL('js/core/refs.js', here));
const R = await import(new URL('js/core/rating.js', here));
const I = await import(new URL('js/core/ideas.js', here));

let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + detail}`);
  if (!ok) failed++;
};

// Moteur de tenues
const items = demoItems();
const base = { date: '2026-11-26', season: 'automne', items, history: [], memory: emptyMemory(), prefs: {} };
const cats = (o) => o.items.map((i) => i.category);
const coldWork = recommend({ ...base, weather: manualWeather('cold'), occasion: 'work' })[0];
check('Froid au bureau : un manteau chaud', coldWork.slots.outer && coldWork.slots.outer.warmth >= 4, coldWork.items.map((i) => i.name).join(' + '));
check('Froid au bureau : tenue complète', ['bottom', 'shoes'].every((c) => cats(coldWork).includes(c)));
const hot = recommend({ ...base, weather: manualWeather('hot'), occasion: 'casual' })[0];
check('Grosse chaleur : pas de manteau ni de pull', !hot.slots.outer && !hot.slots.knit, hot.items.map((i) => i.name).join(' + '));
const rain = recommend({ ...base, weather: manualWeather('rain'), occasion: 'work' })[0];
check('Pluie : pièce de dessus imperméable', !!rain.slots.outer?.rainOk, rain.slots.outer?.name);
const sport = recommend({ ...base, weather: manualWeather('mild'), occasion: 'sport' })[0];
check('Sport : tenue de sport', sport.items.some((i) => i.type === 'Jogging' || i.type === 'Running'), sport.items.map((i) => i.name).join(' + '));
const byId = Object.fromEntries(items.map((i) => [i.id, i]));
const first = recommend({ ...base, weather: manualWeather('cool'), occasion: 'casual' })[0];
const mem = learn(emptyMemory(), { type: 'dislike', ids: first.ids }, byId);
const after = recommend({ ...base, weather: manualWeather('cool'), occasion: 'casual', memory: mem })[0];
check('Apprentissage : une tenue rejetée n’est pas reproposée', after.key !== first.key);
const wornYesterday = recommend({ ...base, weather: manualWeather('cool'), occasion: 'casual', history: [{ date: '2026-11-25', ids: first.ids, status: 'worn' }] })[0];
check('Variété : pas la même tenue que la veille', wornYesterday.key !== first.key);

// Jamais le même vêtement deux jours de suite (vestes, chaussures et accessoires exceptés)
const CLOTHES = ['top', 'knit', 'bottom', 'dress'];
for (const wx of ['cold', 'cool', 'warm']) {
  const yest = recommend({ ...base, date: '2026-11-25', weather: manualWeather(wx), occasion: 'work' })[0];
  const hist = [{ date: '2026-11-25', ids: yest.ids, status: 'worn' }];
  const clothesY = yest.items.filter((i) => CLOTHES.includes(i.category)).map((i) => i.id);
  const picks = ['casual', 'work', 'date'].flatMap((occasion) => [0, 1, 2, 3].flatMap((variant) => recommend({ ...base, weather: manualWeather(wx), occasion, variant, history: hist }, { count: 3 })));
  const bad = picks.find((o) => o.ids.some((id) => clothesY.includes(id)));
  check(`Règle (${wx}) : aucun vêtement porté la veille n’est reproposé`, !bad, bad?.items.map((i) => i.name).join(' + '));
  if (wx === 'cold') {
    const same = picks.some((o) => (yest.slots.outer && o.slots.outer?.id === yest.slots.outer.id) || o.slots.shoes?.id === yest.slots.shoes?.id);
    check('Règle : la veste ou les chaussures de la veille restent possibles', same);
  }
}
const oneBottom = items.filter((i) => i.category !== 'bottom' || i.id === 'demo-jean-raw');
const forcedRec = recommend({ ...base, items: oneBottom, weather: manualWeather('cool'), occasion: 'casual', history: [{ date: '2026-11-25', ids: ['demo-jean-raw', 'demo-tee-white'], status: 'worn' }] })[0];
check('Règle : un seul pantalon → repris, avec une explication', forcedRec.slots.bottom?.id === 'demo-jean-raw' && forcedRec.tips.some((t) => /tenue d'hier/.test(t)) && !forcedRec.ids.includes('demo-tee-white'), JSON.stringify(forcedRec.tips));
const blocks = repeatBlocks([{ date: '2026-11-25', ids: ['demo-tee-white', 'demo-coat', 'demo-sneakers'], status: 'worn' }, { date: '2026-11-27', ids: ['demo-chino', 'demo-belt'], status: 'worn' }], '2026-11-26', items);
check('Calendrier : la veille et le lendemain bloquent les vêtements, pas la veste ni les chaussures', blocks.get('demo-tee-white') === 'prev' && blocks.get('demo-chino') === 'next' && !blocks.has('demo-coat') && !blocks.has('demo-sneakers') && !blocks.has('demo-belt'));

// Questions du profil
const mine = items.map((i) => ({ ...i, demo: false }));
const qs = Q.nextQuestions({ items: mine, outfits: [], profile: { answers: {} } }, 5);
check('Questions : 5 questions, ton style d’abord, puis une sur une pièce', qs.length === 5 && qs[0].id === 'styles' && qs.filter((q) => q.kind === 'item').length === 1);
const st1 = { items: mine, outfits: [], profile: { likedStyles: [], dislikedStyles: ['Casual'], answers: {} } };
const pa = Q.answerPatch(st1, Q.PROFILE_QUESTIONS[0], ['Casual', 'Minimaliste']);
check('Questions : la réponse « styles » met à jour tes goûts', pa.profile.likedStyles.includes('Casual') && !pa.profile.dislikedStyles.includes('Casual') && pa.profile.answers.styles);
const wq = Q.allQuestions(st1).find((q) => q.id === 'w:demo-hoodie');
const pw = Q.answerPatch(st1, wq, 1);
check('Questions : la chaleur d’une pièce se règle en répondant', pw.item.warmth === 1 && pw.profile.answers['w:demo-hoodie'] === 1);
const st2 = { items: mine, outfits: [], profile: { answers: Object.fromEntries(Q.PROFILE_QUESTIONS.map((q) => [q.id, 'x'])), skipped: [] } };
check('Questions : une fois le profil rempli, place aux pièces', Q.nextQuestions(st2, 5).every((q) => q.kind === 'item'));
const frileux = { answers: { thermal: 'cold' } };
check('Réponses : frileux → la température ressentie baisse', weatherPlan(manualWeather('cool'), frileux).t < weatherPlan(manualWeather('cool'), {}).t);
const warmAvg = (prefs) => {
  const os = [0, 1, 2, 3].flatMap((variant) => recommend({ ...base, weather: manualWeather('cool'), occasion: 'casual', variant, prefs }, { count: 3 }));
  return os.reduce((a, o) => a + o.warmth, 0) / os.length;
};
check('Réponses : frileux → tenues plus chaudes', warmAvg(frileux) > warmAvg({}) + 0.3, `${warmAvg(frileux).toFixed(2)} vs ${warmAvg({}).toFixed(2)}`);
const wide = { id: 'wide', name: 'Pantalon large gris', type: 'Pantalon', category: 'bottom', colors: [{ name: 'Gris' }], fit: 'Ample', warmth: 3, formality: 2, rating: 3, seasons: [], occasions: ['casual', 'work'], styles: [], status: 'active' };
const wideCount = (prefs) => [0, 1, 2, 3, 4, 5].flatMap((variant) => recommend({ ...base, items: [...items, wide], weather: manualWeather('cool'), occasion: 'casual', variant, prefs }, { count: 3 })).filter((o) => o.slots.bottom?.id === 'wide').length;
check('Réponses : pantalons larges préférés → proposés plus souvent', wideCount({ answers: { fitBottom: 'wide' } }) > wideCount({ answers: { fitBottom: 'slim' } }));
const fAvg = (prefs) => {
  const os = [0, 1, 2, 3].flatMap((variant) => recommend({ ...base, weather: manualWeather('cool'), occasion: 'work', variant, prefs }, { count: 3 }));
  const fs = os.flatMap((o) => o.items.filter((i) => i.category !== 'accessory').map((i) => i.formality));
  return fs.reduce((a, b) => a + b, 0) / fs.length;
};
check('Réponses : bureau décontracté → tenues de bureau moins habillées', fAvg({ answers: { workDress: 'casual' } }) < fAvg({ answers: { workDress: 'formal' } }) - 0.3, `${fAvg({ answers: { workDress: 'casual' } }).toFixed(2)} vs ${fAvg({ answers: { workDress: 'formal' } }).toFixed(2)}`);
const fewAcc = [0, 1, 2].flatMap((variant) => recommend({ ...base, weather: manualWeather('cold'), occasion: 'casual', variant, prefs: { answers: { accessories: 'rarely' } } }, { count: 3 }));
check('Réponses : accessoires « rarement » → un seul au plus', fewAcc.every((o) => o.accessories.length <= 1));

// Chaleur de chaque pièce cohérente avec le temps
const linen = { id: 'lin', name: 'Pantalon en lin', type: 'Pantalon', category: 'bottom', colors: [{ name: 'Beige' }], material: 'Lin', warmth: 2, formality: 3, rating: 5, seasons: [], occasions: ['casual', 'work'], styles: [], status: 'active' };
const thin = { id: 'fin', name: 'Sweat zippé très fin', type: 'Sweat', category: 'knit', colors: [{ name: 'Kaki' }], material: 'Coton', warmth: 1, formality: 2, rating: 5, seasons: [], occasions: ['casual', 'work'], styles: [], status: 'active' };
const withThin = { ...base, items: [...items, linen, thin] };
const coldPicks = ['casual', 'work'].flatMap((occasion) => [0, 1, 2].flatMap((variant) => recommend({ ...withThin, weather: manualWeather('cold'), occasion, variant }, { count: 3 })));
check('Froid : jamais de pantalon en lin', !coldPicks.some((o) => o.ids.includes('lin')));
check('Froid : jamais de sweat très fin', !coldPicks.some((o) => o.ids.includes('fin')));
const thin2 = { ...thin, id: 'fin2', warmth: 2 };
const coolPicks = ['casual', 'work'].flatMap((occasion) => [0, 1, 2].flatMap((variant) => recommend({ ...base, items: [...items, thin2], weather: manualWeather('cold'), occasion, variant }, { count: 3 })));
check('Froid : un sweat noté 2 (plus fin qu’un sweat normal) est écarté', !coolPicks.some((o) => o.ids.includes('fin2')));
const warmPicks = [0, 1, 2, 3].flatMap((variant) => recommend({ ...withThin, weather: manualWeather('warm'), occasion: 'casual', variant }, { count: 3 }));
check('Temps doux : le pantalon en lin revient', warmPicks.some((o) => o.ids.includes('lin')));

// Règles de style
const P = (type, category, color, extra = {}) => ({ type, category, colors: [{ name: color }], ...extra });
const sa = (c) => styleAnalysis(c, { date: '2026-12-11' }).score;
const tee = P('T-shirt', 'top', 'Blanc'), navyTee = P('T-shirt', 'top', 'Marine');
check('Style : marine + camel mieux que marine + noir', sa({ top: navyTee, bottom: P('Chino', 'bottom', 'Camel') }) > sa({ top: navyTee, bottom: P('Pantalon', 'bottom', 'Noir') }) + 0.8);
check('Style : pas de chaussures habillées avec un jogging', sa({ top: tee, bottom: P('Jogging', 'bottom', 'Gris'), shoes: P('Derbies', 'shoes', 'Marron') }) < sa({ top: tee, bottom: P('Jogging', 'bottom', 'Gris'), shoes: P('Baskets', 'shoes', 'Blanc') }));
check('Style : chaussures marron et pantalon noir déconseillés', sa({ top: tee, bottom: P('Pantalon', 'bottom', 'Noir'), shoes: P('Derbies', 'shoes', 'Marron') }) < sa({ top: tee, bottom: P('Pantalon', 'bottom', 'Noir'), shoes: P('Derbies', 'shoes', 'Noir') }));
check('Style : haut net + pantalon large mieux que tout ample', sa({ top: P('T-shirt', 'top', 'Blanc', { fit: 'Ajustée' }), bottom: P('Pantalon large', 'bottom', 'Gris') }) > sa({ top: P('Hoodie', 'top', 'Blanc', { fit: 'Oversize' }), bottom: P('Pantalon large', 'bottom', 'Gris', { fit: 'Oversize' }) }) + 0.3);
check('Style : denim sur denim de même délavage évité', sa({ outer: P('Veste en jean', 'outer', 'Denim'), top: tee, bottom: P('Jean', 'bottom', 'Denim') }) < sa({ outer: P('Veste en jean', 'outer', 'Denim'), top: tee, bottom: P('Chino', 'bottom', 'Beige') }));

// Ajout par référence
const refs = splitRefs('New balance 2002r grise, Nike killshot 2 blanche avec le logo Nike bleu marine, derby noir en cuir, adidas gazelle grise avec lacet blanc').map(parseRef);
check('Référence : 4 fiches reconnues', refs.length === 4 && refs.every((r) => r.ok), JSON.stringify(refs.map((r) => r.item?.name)));
check('Référence : 2002R grise', refs[0].item.brand === 'New Balance' && refs[0].item.colors[0].name === 'Gris' && refs[0].item.mesh.model === 'runner');
check('Référence : logo bleu marine sur la Killshot', refs[1].item.colors[0].name === 'Blanc' && refs[1].item.mesh.accentColor === refs[1].item.colors[1].hex && refs[1].item.colors[1].name === 'Marine');
check('Référence : derbies noires en cuir', refs[2].item.type === 'Derbies' && refs[2].item.material === 'Cuir' && refs[2].item.colors[0].name === 'Noir', refs[2].item.name);
const pp = parseRef('New Balance 2002R Protection Pack Rain Cloud');
check('Référence : coloris Protection Pack Rain Cloud', pp.item.name === 'New Balance 2002R Protection Pack Rain Cloud' && pp.item.mesh.layered && pp.item.colors[0].name === 'Gris', pp.item.name);
check('Référence : lacets blancs sur la Gazelle', refs[3].item.colors.length === 1 && !!refs[3].item.mesh.laces && refs[3].item.mesh.accent === 'stripes');

// Note des tenues
{
  const S = (o) => Object.fromEntries(['top', 'knit', 'bottom', 'dress', 'outer', 'shoes'].map((k) => [k, o[k] ? byId[o[k]] : null]));
  const rctx = (w, occasion = 'casual') => ({ date: '2026-11-26', weather: w ? manualWeather(w) : null, occasion, prefs: {} });
  const recos = ['cold', 'cool', 'mild', 'hot'].map((w) => [w, recommend({ ...base, weather: manualWeather(w), occasion: 'casual' })[0]]);
  const notes = recos.map(([w, o]) => [w, R.rateOutfit(rctx(w), o.slots).note]);
  check('Note : les tenues proposées ont au moins 8/10', notes.every(([, n]) => n >= 8), notes.map((x) => x.join(' ')).join(', '));
  const navyBlack = R.rateOutfit(rctx('cool'), S({ knit: 'demo-merino', top: 'demo-tee-white', bottom: 'demo-trousers', shoes: 'demo-derbies' }));
  const colors = navyBlack.parts.find((p) => p.key === 'colors');
  check('Note : marine + noir pénalisé sur les couleurs', colors.note <= 6 && navyBlack.better.length > 0, `${colors.note} · ${navyBlack.better[0] || ''}`);
  const summerInWinter = R.rateOutfit(rctx('cold'), S({ top: 'demo-linen', bottom: 'demo-shorts', shoes: 'demo-sneakers' }));
  check('Note : lin + short par grand froid < 4', summerInWinter.note < 4, `${summerInWinter.note} ${summerInWinter.verdict}`);
  const lazyWork = R.rateOutfit(rctx('mild', 'work'), S({ top: 'demo-tee-grey', knit: 'demo-hoodie', bottom: 'demo-jogger', shoes: 'demo-derbies' }));
  check('Note : hoodie + jogging au bureau ≤ 5', lazyWork.note <= 5 && lazyWork.better.some((t) => t.includes('décontracté')), `${lazyWork.note}`);
  const noWx = R.rateOutfit(rctx(null), recos[1][1].slots);
  check('Note : sans météo, pas de note météo', !noWx.weatherKnown && !noWx.parts.some((p) => p.key === 'weather'), noWx.parts.map((p) => p.key).join(','));
  const swap = R.bestSwap({ ...rctx('cool'), items, history: [] }, S({ knit: 'demo-merino', top: 'demo-tee-white', bottom: 'demo-trousers', shoes: 'demo-derbies' }), navyBlack);
  check('Note : une meilleure pièce est suggérée', !!swap && swap.note >= navyBlack.note + 1, swap ? `${swap.to.name} → ${swap.note}` : 'aucune');
  const yesterday = [{ id: 'y', date: '2026-11-25', status: 'worn', ids: swap ? [swap.to.id] : [] }];
  const swap2 = R.bestSwap({ ...rctx('cool'), items, history: yesterday }, S({ knit: 'demo-merino', top: 'demo-tee-white', bottom: 'demo-trousers', shoes: 'demo-derbies' }), navyBlack);
  check('Note : la suggestion respecte « pas deux jours de suite »', !swap || ['outer', 'shoes'].includes(swap.to.category) || swap2?.to.id !== swap.to.id, swap2 ? swap2.to.name : 'aucune');
}

// Shopping
const bold = evaluatePurchase({ type: 'Pantalon', category: 'bottom', colors: ['Fuchsia'], pattern: 'Imprimé' }, items, {});
check('Achat audacieux hors palette : pas « Fonce »', bold.verdict !== 'Fonce', `${bold.score} ${bold.verdict}`);
const dup = evaluatePurchase({ type: 'T-shirt', category: 'top', colors: ['Blanc'] }, items, {});
const casualGaps = wardrobeGaps(items.filter((i) => i.category !== 'outer' || i.warmth >= 4), { likedStyles: ['Casual', 'Minimaliste'], occasions: ['casual', 'work'] });
check('Conseils : pas de blazer pour un style décontracté', !casualGaps.some((g) => g.type === 'Blazer'), casualGaps.map((g) => g.title).join(', '));
const smartGaps = wardrobeGaps(items.filter((i) => i.category !== 'outer' || i.warmth >= 4), { likedStyles: ['Business'], occasions: ['work', 'meeting'] });
check('Conseils : blazer proposé à qui s’habille', smartGaps.some((g) => g.type === 'Blazer'), smartGaps.map((g) => g.title).join(', '));
check('Doublon détecté', dup.redundant.some((i) => i.name === 'T-shirt blanc'));
check('Manques : dressing minimal → chaussures', wardrobeGaps(items.filter((i) => i.category === 'top'), {}).some((g) => g.category === 'shoes'));

// Conseils supprimés
{
  const few = items.filter((i) => !['knit'].includes(i.category) && (i.category !== 'outer' || i.warmth < 4));
  const prefs0 = { likedStyles: ['Casual'], occasions: ['casual'] };
  const g0 = wardrobeGaps(few, prefs0);
  const coat = g0.find((g) => g.type === 'Manteau');
  const knit = g0.find((g) => g.category === 'knit');
  const now = new Date(2026, 11, 11, 12);
  const hid = (entries) => ({ ...prefs0, shopHidden: entries });
  const g1 = wardrobeGaps(few, hid([hideEntry(coat, 'useless', { now })]));
  check('Conseil supprimé : il disparaît', !!coat && !g1.some((g) => g.id === coat.id), g0.map((g) => g.title).join(', '));
  const later = hideEntry(coat, 'later', { now });
  check('« Pas maintenant » : caché un mois, puis revient', later.until === '2027-01-10' && !wardrobeGaps(few, hid([later])).some((g) => g.id === coat.id), later.until);
  const expired = { ...later, until: '2026-01-01' };
  check('« Pas maintenant » expiré : le conseil revient', wardrobeGaps(few, hid([expired])).some((g) => g.id === coat.id));
  const partial = wardrobeGaps(few, hid([hideEntry(coat, 'color', { colors: ['Camel'], now })])).find((g) => g.id === coat.id);
  check('« Pas ces couleurs » (une seule) : conseil gardé sans elle', !!partial && !partial.colors.includes('Camel') && partial.colors.length === coat.colors.length - 1, partial?.colors.join(','));
  const allCol = wardrobeGaps(few, hid([hideEntry(coat, 'color', { colors: coat.colors, now })]));
  check('« Pas ces couleurs » (toutes) : conseil retiré', !allCol.some((g) => g.id === coat.id));
  const styled = wardrobeGaps(few, hid([hideEntry({ ...knit, id: 'autre-pull' }, 'style', { now })]));
  check('« Pas mon style » : plus de conseil du même genre', !!knit && !styled.some((g) => g.type === knit.type && g.category === 'knit'), knit?.title);
}

// Idées pour toi (Actualiser)
{
  const now = new Date(2026, 11, 11, 12);
  const prefs = { likedStyles: ['Casual', 'Minimaliste'], occasions: ['casual', 'work'] };
  const lots = [];
  let st = { round: 0, seen: [] };
  for (let r = 0; r < 8; r++) {
    const b = I.shoppingIdeas(items, prefs, { round: st.round, seen: st.seen, now });
    lots.push(b);
    st = I.nextIdeasState(st, b);
  }
  check('Idées : toujours 4 idées, même après 8 actualisations', lots.every((b) => b.length === 4), lots.map((b) => b.length).join(','));
  check('Idées : chaque lot est nouveau', lots.every((b, i) => !i || !b.some((a) => lots[i - 1].some((x) => x.kind === a.kind))));
  check('Idées : variées dans un même lot', lots.every((b) => new Set(b.map((a) => a.kind)).size === 4));
  const winter = lots.slice(0, 3).flat().map((a) => a.kind);
  check('Idées : pas de pièces d’été en décembre', !winter.some((k) => ['espadrilles', 'shorts', 'linen'].includes(k)), winter.join(','));
  const cands = I.ideaCandidates(items, prefs, { now });
  check('Idées : pas de baskets blanches si tu en as déjà', !cands.some((c) => c.kind === 'whitesneakers'));
  const noBrown = [0, 1, 2, 3].flatMap((r) => I.shoppingIdeas(items, { ...prefs, dislikedColors: ['Marron'] }, { round: r, now }));
  check('Idées : jamais une couleur que tu n’aimes pas', !noBrown.some((a) => a.colors.includes('Marron')));
  const neutral = [0, 1, 2].flatMap((r) => I.shoppingIdeas(items, { ...prefs, answers: { colors: 'neutral', patterns: 'plain' } }, { round: r, now }));
  check('Idées : « que des neutres » et « uni » respectés', neutral.every((a) => a.kind !== 'flannel' && ['Noir', 'Anthracite', 'Gris', 'Gris clair', 'Blanc', 'Écru', 'Beige', 'Camel', 'Marron', 'Chocolat', 'Marine', 'Denim', 'Kaki', 'Olive', 'Argenté', 'Doré'].includes(a.colors[0])), neutral.map((a) => a.colors[0]).join(','));
  const first = lots[0][0];
  const hid = I.ideaCandidates(items, { ...prefs, shopHidden: [hideEntry(first, 'useless', { now })] }, { now });
  check('Idées : une idée supprimée ne revient pas (toutes couleurs)', !hid.some((c) => c.kind === first.kind), first.title);
  const fav = items.map((i) => (i.id === 'demo-chino' ? { ...i, rating: 5 } : i));
  check('Idées : ta pièce préférée proposée dans une autre couleur', I.ideaCandidates(fav, prefs, { now }).some((c) => c.kind === 'fav:demo-chino'));
  check('Idées : accord des couleurs', I.colorAdj('Blanc', 'f', true) === 'blanches' && I.colorAdj('Marine', 'f') === 'marine' && I.colorAdj('Écru', 'f') === 'écrue');
}

// Agenda
const ics = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART;TZID=Europe/Paris:20260901T080000\nRRULE:FREQ=WEEKLY;BYDAY=MO,TH\nSUMMARY:Salle de sport\nEND:VEVENT\nBEGIN:VEVENT\nDTSTART:20261126T183000Z\nSUMMARY:Apéro\nEND:VEVENT\nEND:VCALENDAR';
const ev = eventsOn(ics, new Date(2026, 10, 26, 9));
check('Agenda : répétition hebdomadaire + fuseau', ev.length === 2 && ev[0].time === '08:00' && ev[1].time === '19:30', JSON.stringify(ev));

// Chiffrement des notifications : vecteur de test officiel (RFC 8291, annexe A)
const pub = W.b64urlDecode('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
const jwk = { kty: 'EC', crv: 'P-256', d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', x: W.b64url(pub.slice(1, 33)), y: W.b64url(pub.slice(33)), ext: true };
const serverKeys = {
  privateKey: await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']),
  publicKey: await crypto.subtle.importKey('raw', pub, { name: 'ECDH', namedCurve: 'P-256' }, true, []),
};
const out = await W.encryptPayload(W.b64urlDecode('V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24'), 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', { salt: W.b64urlDecode('DGv6ra1nlYgDCS1FRnbzlw'), serverKeys });
check('Notifications : chiffrement conforme à la RFC 8291', W.b64url(out) === 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');

console.log(failed ? `\n${failed} échec(s)` : '\nTout est bon.');
process.exit(failed ? 1 : 0);
