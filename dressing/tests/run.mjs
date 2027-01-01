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
const { parseRef, splitRefs, refMeshUpdate } = await import(new URL('js/core/refs.js', here));
const ISO = await import(new URL('js/core/iso.js', here));
const R = await import(new URL('js/core/rating.js', here));
const I = await import(new URL('js/core/ideas.js', here));
const C = await import(new URL('js/core/compose.js', here));
const { summarize } = await import(new URL('js/core/weather.js', here));
const T = await import(new URL('js/core/taxonomy.js', here));
const CL = await import(new URL('js/core/colorimetry.js', here));
const M = await import(new URL('js/core/morpho.js', here));
const B = await import(new URL('js/core/brands.js', here));
const L = await import(new URL('js/core/links.js', here));
const WG = await import(new URL('js/core/widget.js', here));
const WEAR = await import(new URL('js/core/wear.js', here));
const SH = await import(new URL('js/core/shots.js', here));
const PAL = new Set((await import(new URL('js/core/colors.js', here))).PALETTE.map((c) => c.name));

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
{ // tes étoiles sur une tenue portée
  const ids = first.ids, duo = Object.keys(learn(emptyMemory(), { type: 'like', ids: ids.slice(0, 2) }, byId).pair)[0], give = (...n) => n.reduce((m, stars, i) => learn(m, { type: 'stars', ids, stars, was: i ? n[i - 1] : 0 }, byId), emptyMemory());
  const pair = (m) => m.pair[duo] || 0, piece = (m) => m.item[ids[0]] || 0;
  check('Étoiles d’une tenue : 5 la fait revenir, 1 sépare les pièces, 3 ne change rien', pair(give(5)) > pair(give(4)) && pair(give(4)) > 0 && pair(give(3)) === 0 && pair(give(2)) < 0 && pair(give(1)) < pair(give(2)) && piece(give(1)) > -piece(give(5)));
  check('Étoiles d’une tenue : changer d’avis remplace la note, l’enlever l’efface', Math.abs(pair(give(1, 5)) - pair(give(5))) < 0.05 && Math.abs(pair(give(5, 0))) < 0.05 && Math.abs(piece(give(5, 4, 2, 0))) < 0.05, `${pair(give(1, 5))} ${pair(give(5, 0))}`);
  const low = recommend({ ...base, weather: manualWeather('cool'), occasion: 'casual', memory: give(1) })[0];
  check('Étoiles d’une tenue : une tenue à 1 étoile n’est plus proposée en premier', low.key !== first.key);
}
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
  // plusieurs dates : sur une seule, le tirage du jour pèse plus que la réponse
  const os = ['02', '04', '07', '09', '12', '14', '17', '19', '22', '24', '27'].flatMap((d) => [0, 1, 2].flatMap((variant) => recommend({ ...base, date: `2026-11-${d}`, weather: manualWeather('cool'), occasion: 'casual', variant, prefs }, { count: 3 })));
  return os.reduce((a, o) => a + o.warmth, 0) / os.length;
};
const warmth = { cold: warmAvg(frileux), plain: warmAvg({}) };
check('Réponses : frileux → tenues plus chaudes', warmth.cold > warmth.plain + 0.3, `${warmth.cold.toFixed(2)} vs ${warmth.plain.toFixed(2)}`);
const wide = { id: 'wide', name: 'Pantalon large gris', type: 'Pantalon', category: 'bottom', colors: [{ name: 'Gris' }], fit: 'Ample', warmth: 3, formality: 2, rating: 3, seasons: [], occasions: ['casual', 'work'], styles: [], status: 'active' };
// mesuré sur le score de la pièce à tenue égale : au tirage, ce pantalon ne sort presque jamais, quelle que soit la réponse
const { alternativesFor } = await import(new URL('js/core/engine.js', here));
const wideRank = (fitBottom) => {
  const ctx = { ...base, items: [...items, wide], weather: manualWeather('cool'), occasion: 'casual', prefs: { answers: { fitBottom } } };
  const outfit = { slots: { outer: items.find((i) => i.id === 'demo-coat'), knit: items.find((i) => i.id === 'demo-merino'), top: items.find((i) => i.id === 'demo-tee-white'), bottom: items.find((i) => i.id === 'demo-jean-raw'), shoes: items.find((i) => i.id === 'demo-boots') } };
  const list = alternativesFor(ctx, outfit, 'bottom');
  const mine = list.find((a) => a.item.id === 'wide').score;
  return { edge: mine - Math.max(...list.filter((a) => a.item.id !== 'wide').map((a) => a.score)), rank: list.findIndex((a) => a.item.id === 'wide') };
};
const wr = [wideRank('wide'), wideRank('slim')];
check('Réponses : pantalons larges préférés → mieux classés face aux autres', wr[0].edge > wr[1].edge + 0.05 && wr[0].rank <= wr[1].rank, JSON.stringify(wr));
const fAvg = (prefs) => {
  const os = [0, 1, 2, 3].flatMap((variant) => recommend({ ...base, weather: manualWeather('cool'), occasion: 'work', variant, prefs }, { count: 3 }));
  const fs = os.flatMap((o) => o.items.filter((i) => i.category !== 'accessory').map((i) => i.formality));
  return fs.reduce((a, b) => a + b, 0) / fs.length;
};
check('Réponses : bureau décontracté → tenues de bureau moins habillées', fAvg({ answers: { workDress: 'casual' } }) < fAvg({ answers: { workDress: 'formal' } }) - 0.15, `${fAvg({ answers: { workDress: 'casual' } }).toFixed(2)} vs ${fAvg({ answers: { workDress: 'formal' } }).toFixed(2)}`);
const fewAcc = [0, 1, 2].flatMap((variant) => recommend({ ...base, weather: manualWeather('cold'), occasion: 'casual', variant, prefs: { answers: { accessories: 'rarely' } } }, { count: 3 }));
check('Réponses : accessoires « rarement » → un seul au plus (hors ceinture)', fewAcc.every((o) => o.accessories.filter((a) => a.type !== 'Ceinture').length <= 1));

// Ceinture : toujours là avec un pantalon, en plus des autres accessoires
{
  const { describeOutfit, isBelt, beltFor } = await import(new URL('js/core/engine.js', here));
  const acc = (id, type, color) => ({ id, name: type, type, category: 'accessory', colors: [{ name: color }], warmth: 0, formality: 2, rating: 5, seasons: [], occasions: ['casual', 'work', 'school', 'date'], styles: [], status: 'active' });
  const black = acc('cn', 'Ceinture', 'Noir'), brown = acc('cm', 'Ceinture', 'Marron');
  const own = [...items.filter((i) => i.category !== 'accessory'), acc('mo', 'Montre', 'Noir'), acc('br', 'Bracelet', 'Argenté')];
  const run = (list, over = {}) => ['casual', 'work', 'school', 'sport', 'date', 'evening', 'home'].flatMap((occasion) => ['hot', 'cool', 'cold'].flatMap((w) => recommend({ ...base, items: list, weather: manualWeather(w), occasion, prefs: { answers: { accessories: 'often' } }, ...over }, { count: 3 })));
  const loops = (o) => o.slots.bottom && !['Jogging', 'Legging'].includes(o.slots.bottom.type);
  const all = run([...own, black]);
  check('Ceinture : dans toutes les tenues avec pantalon', all.length > 30 && all.filter(loops).every((o) => o.accessories.filter(isBelt).length === 1 && o.ids.includes('cn')), `${all.filter((o) => loops(o) && !o.accessories.some(isBelt)).length} sans, sur ${all.length}`);
  check('Ceinture : jamais avec un jogging', all.filter((o) => !loops(o)).every((o) => !o.accessories.some(isBelt)));
  check('Ceinture : s’ajoute à la montre et au bracelet', all.some((o) => o.accessories.length === 3) && all.every((o) => o.accessories.length <= 3));
  check('Ceinture : même « rarement » d’accessoires', run([...own, black], { prefs: { answers: { accessories: 'rarely' } } }).filter(loops).every((o) => o.accessories.some(isBelt)));
  check('Ceinture : ne change pas les pièces choisies', run(own).map((o) => o.key).join() === all.map((o) => o.key).join());
  const jean = items.find((i) => i.id === 'demo-jean-raw'), tee = items.find((i) => i.id === 'demo-tee-white');
  const shoes = (name) => ({ id: 'sh', name: 'Chaussures', type: 'Derbies', category: 'shoes', colors: [{ name }], warmth: 2, formality: 4 });
  check('Ceinture : accordée aux chaussures', beltFor({ bottom: jean, shoes: shoes('Noir') }, [brown, black]).id === 'cn' && beltFor({ bottom: jean, shoes: shoes('Marron') }, [black, brown]).id === 'cm');
  const dctx = { ...base, items: [...own, black, jean, tee], weather: manualWeather('cool'), occasion: 'casual', prefs: {} };
  const slots = { top: tee, bottom: jean, knit: null, outer: null, dress: null, shoes: null };
  check('Ceinture : ajoutée à une tenue composée, sauf si on l’enlève', describeOutfit(dctx, slots, []).accessories[0]?.id === 'cn' && !describeOutfit({ ...dctx, noBelt: true }, slots, []).accessories.length);
}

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

// Modèles 3D revus d'après de vraies photos (pièces déjà ajoutées)
{
  const old = {
    gazelle: { ref: 'adidas gazelle grise avec lacet blanc', colors: [{ name: 'Gris', hex: '#8a8b8f' }], mesh: { model: 'sneaker', soleH: 0.05, accent: 'stripes', accentColor: '#f6f5f1', laces: '#f6f5f1', sole: '#f1efe9' } },
    killshot: { ref: 'Nike killshot 2 blanche avec le logo Nike bleu marine', colors: [{ name: 'Blanc' }, { name: 'Marine' }], mesh: { model: 'sneaker', soleH: 0.058, sole: 'gum', accent: 'swoosh', accentColor: '#1f2a44', laces: '#f4f3ef' } },
    nb: { ref: 'New Balance 2002R Protection Pack Rain Cloud', colors: [{ name: 'Gris' }], mesh: { model: 'runner', layered: true, base: '#6e6c68', overlayColor: '#86817a', darkColor: '#55534f', mid: '#d6d4cd', sole: '#47474a', accent: 'nlogo', accentColor: '#7f8285', accentOutline: '#3b3b3d', pod: '#2c6f6a', stripe: '#7a4652', laces: '#e9e6de' } },
  };
  const g = refMeshUpdate(old.gazelle), k = refMeshUpdate(old.killshot), n = refMeshUpdate(old.nb);
  check('Modèle revu : Gazelle gris foncé, lacets noirs, patte de talon blanche et nom doré', g?.meshRev === 2 && g.mesh.laces === '#1f2023' && g.mesh.heelTab && g.mesh.text?.[0]?.t === 'GAZELLE' && g.mesh.serrated, JSON.stringify(g?.mesh));
  check('Modèle revu : Killshot avec daim gris clair et étiquette NIKE', k?.mesh.toeCap && k.mesh.eyestay && k.mesh.heelCap && k.mesh.tongueLabel?.text === 'NIKE' && k.mesh.accentColor === '#1f2a44');
  check('Modèle revu : 2002R avec « N » foncé cerné de clair et capsules vertes', n?.mesh.accentColor === '#2a2d32' && n.mesh.accentOutline === '#e6e4de' && n.mesh.pods === 3 && !String(n.mesh.stripe).startsWith('#7a'));
  const custom = refMeshUpdate({ ...old.killshot, mesh: { ...old.killshot.mesh, accentColor: '#b3261e' } });
  check('Modèle revu : une couleur précisée par la personne est gardée', custom.mesh.accentColor === '#b3261e');
  check('Modèle revu : rien à refaire une fois à jour', refMeshUpdate({ ...old.gazelle, ...g }) === null && refMeshUpdate({ ref: 'derby noir en cuir', mesh: { model: 'derby' } }) === null);
  const blue = refMeshUpdate({ ref: 'gazelle bleue', colors: [{ name: 'Bleu' }], mesh: old.gazelle.mesh });
  check('Modèle revu : une Gazelle bleue garde sa couleur et ses lacets blancs', blue && !blue.mesh.base && blue.mesh.laces === '#f6f5f1');
  check('Référence : nouvelles fiches déjà à jour', parseRef('adidas gazelle grise').item.meshRev === 2 && refMeshUpdate(parseRef('adidas gazelle grise').item) === null);
  const coat = { type: 'Manteau', colors: [{ hex: '#1d1d1f' }], notes: 'Manteau court à capuche, fermeture zippée sous patte à pressions.', isoSpec: { kind: 'outer', collar: 'hood', opening: 'zip', finish: 'nylon', length: 560 } };
  const wind = { type: 'Coupe-vent', colors: [{ hex: '#1d1d1f' }], isoSpec: { kind: 'outer', collar: 'hood', opening: 'zip', cuffs: 'elastic', hem: 'elastic', finish: 'nylon', length: 500 } };
  const cs = ISO.isoSpecFor(coat), ws = ISO.isoSpecFor(wind);
  check('Manteau : épais, mat, patte à pressions et col montant', cs.depth >= 34 && cs.finish === 'matte' && cs.placket === 'snaps' && cs.stand, JSON.stringify(cs));
  check('Coupe-vent : fin, nylon brillant, resserré en bas et aux poignets', ws.depth <= 14 && ws.finish === 'nylon' && ws.crinkle && ws.gather && ws.cuffs === 'elastic', JSON.stringify(ws));
  check('Rendu : manteau, coupe-vent et baskets refaits automatiquement', ISO.isoOutdated({ ...coat, isoV: 3 }) && ISO.isoOutdated({ ...wind, isoV: 3 }) && ISO.isoOutdated({ type: 'Baskets', ...g, isoV: 3 }) && !ISO.isoOutdated({ ...coat, isoV: 4 }));
  check('Rendu : les autres pièces ne sont pas refaites', !ISO.isoOutdated({ type: 'T-shirt', colors: [{ hex: '#ffffff' }], isoV: 3 }) && !ISO.isoOutdated({ type: 'Ceinture', colors: [{ hex: '#1c1c1e' }], isoV: 4 }) && !ISO.isoOutdated({ type: 'Sandales', colors: [{ hex: '#1c1c1e' }], isoV: 4 }));
  const shoeTypes = ['Baskets', 'Running', 'Derbies', 'Richelieus', 'Mocassins', 'Boots', 'Bottines', 'Espadrilles'];
  const redo = shoeTypes.filter((type) => ISO.isoSpecFor({ type, colors: [{ hex: '#1c1c1e' }] })?.kind === 'mesh');
  check('Rendu : toutes les chaussures sont refaites (nouveaux modèles 3D)', redo.length === 8 && redo.every((type) => ISO.isoOutdated({ type, colors: [{ hex: '#1c1c1e' }], isoV: 4 }) && !ISO.isoOutdated({ type, colors: [{ hex: '#1c1c1e' }], isoV: ISO.ISO_VERSION })), redo.join(', '));
}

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

// Note plus exigeante : les points faibles contrebalancent les points forts
{
  const { addDays } = await import(new URL('js/core/util.js', here));
  const S = (o) => Object.fromEntries(['top', 'knit', 'bottom', 'dress', 'outer', 'shoes'].map((k) => [k, o[k] ? (typeof o[k] === 'string' ? byId[o[k]] : o[k]) : null]));
  const rctx = (w, extra = {}) => ({ date: '2026-11-26', weather: w ? manualWeather(w) : null, occasion: 'casual', prefs: {}, ...extra });
  const good = { outer: 'demo-coat', knit: 'demo-merino', top: 'demo-tee-white', bottom: 'demo-jean-raw', shoes: 'demo-boots' };
  const g0 = R.rateOutfit(rctx('cool'), S(good));
  check('Note exigeante : une belle tenue sans défaut ne prend pas 10', g0.note >= 8 && g0.note <= 9 && !g0.better.length, `${g0.note} ${JSON.stringify(g0.parts.map((p) => p.note))}`);
  const polo = { ...byId['demo-sweat'], id: 'polo-sweat', name: 'Sweat demi-zip à col polo' };
  const p0 = R.rateOutfit(rctx('cool'), S({ ...good, knit: polo }));
  const p1 = R.rateOutfit(rctx('cool'), S({ ...good, knit: polo, top: 'demo-oxford' }));
  check('Note exigeante : col polo sur une chemise signalé, la note baisse', p1.better.some((b) => /deux cols/.test(b)) && !p0.better.some((b) => /deux cols/.test(b)) && p1.note < p0.note, `${p0.note} → ${p1.note} · ${p1.better[0]}`);
  const wornAgo = (n) => [{ id: 'h' + n, date: addDays('2026-11-26', -n), status: 'worn', ids: Object.values(good).map((id) => id) }];
  const t2 = R.rateOutfit(rctx('cool', { history: wornAgo(2) }), S(good));
  const t6 = R.rateOutfit(rctx('cool', { history: wornAgo(6) }), S(good));
  check('Note exigeante : la même tenue il y a 2 jours est signalée (pas il y a 6 jours)', t2.better.includes('Presque la même tenue qu’il y a 2 jours') && !t6.better.length && t2.note < g0.note, `${t2.note} · ${t2.better.join(' | ')}`);
  check('Note exigeante : avec un défaut, jamais plus de 9', [t2, p1].every((r) => r.note <= 9) && t2.verdict !== undefined);
  const winter = { colorimetry: { season: 'hiver-froid' } };
  const camel = { ...byId['demo-sweat'], id: 'camel-sweat', name: 'Sweat camel', colors: [{ name: 'Camel', hex: '#c19a6b' }] };
  const c1 = R.rateOutfit(rctx('cool', { prefs: winter }), S({ ...good, knit: camel }));
  const c2 = R.rateOutfit(rctx('cool', { prefs: winter }), S({ ...good, knit: camel, top: 'demo-polo' }));
  const c3 = R.rateOutfit(rctx('cool', { prefs: winter }), S(good));
  check('Note exigeante : couleur hors palette près du visage signalée', c1.better.some((b) => /Le camel près du visage ne fait pas partie de ta palette \(Hiver froid\)/.test(b)), c1.better.join(' | '));
  check('Note exigeante : un col dans ta palette rattrape, une couleur de ta palette ne dit rien', !c2.better.some((b) => /palette/.test(b)) && !c3.better.some((b) => /palette/.test(b)), `${c2.better.join(' | ')} / ${c3.better.join(' | ')}`);
  const shortTee = { ...byId['demo-tee-white'], id: 'short-tee', measures: { length: 62 } };
  const f1 = R.rateOutfit(rctx('mild', { prefs: { body: { torso: 70 } } }), S({ top: shortTee, bottom: 'demo-jean-raw', shoes: 'demo-sneakers' }));
  const f2 = R.rateOutfit(rctx('mild', { prefs: { body: { height: 177 } } }), S({ top: shortTee, bottom: 'demo-jean-raw', shoes: 'demo-sneakers' }));
  const plainTee = R.rateOutfit(rctx('mild', { prefs: { body: { torso: 70 } } }), S({ top: 'demo-tee-white', bottom: 'demo-jean-raw', shoes: 'demo-sneakers' }));
  check('Note : les mesures des vêtements ne comptent pas (ni la note, ni les points faibles)', f1.note === plainTee.note && f2.note === plainTee.note && ![...f1.better, ...f2.better].some((b) => /court|long|serré|manches|épaules/i.test(b)), `${f1.note} / ${plainTee.note} · ${f1.better.join(' | ')}`);
  const W = await import(new URL('js/core/wear.js', here));
  const longJean = { ...byId['demo-jean-raw'], id: 'long-jean', measures: { inseam: 90 } };
  const tipsOf = (bottom) => W.wearTips({ slots: S({ top: 'demo-tee-white', bottom, shoes: 'demo-sneakers' }) }, {}, 6, { body: { inseam: 80 } }).map((t) => t.text).join(' | ');
  check('Conseils : pas de « un peu long » tiré des mesures, seulement de ce que tu as dit', !/est un peu long/.test(tipsOf(longJean)) && /est un peu long/.test(tipsOf({ ...longJean, hemLong: true })), tipsOf(longJean));
  const sage = R.rateOutfit(rctx(null), S({ knit: 'demo-merino', top: 'demo-tee-grey', bottom: 'demo-jean-raw', shoes: 'demo-runners' }));
  check('Note exigeante : sans défaut précis, une note moyenne dit ce qui la retient', sage.note < 8.5 && sage.better.length === 1 && /^Silhouette sage/.test(sage.better[0]), `${sage.note} · ${sage.better.join(' | ')}`);
  // L'occasion ne retire jamais de point, et d'autres critères nuancent la note
  const suit = { ...byId['demo-trousers'], id: 'suit', type: 'Pantalon de costume', formality: 5 };
  const office = { knit: 'demo-merino', top: 'demo-oxford', shoes: 'demo-derbies', outer: 'demo-coat' };
  const all = ['casual', 'school', 'work', 'meeting', 'date', 'evening', 'event', 'home', 'travel'];
  const looks = [S(good), S({ ...office, bottom: suit }), S({ top: 'demo-tee-grey', knit: 'demo-hoodie', bottom: 'demo-jogger', shoes: 'demo-sneakers' })];
  const byOcc = looks.map((sl) => all.map((occasion) => R.rateOutfit(rctx('cool', { occasion }), sl)));
  check('Occasion : aucun reproche « trop habillé » ou « trop décontracté », quelle que soit l’occasion', byOcc.flat().every((r) => !r.better.some((b) => /trop habillé|trop décontracté|décalage/i.test(b))));
  const bare = (r) => { const l = r.parts.find((p) => p.key === 'occasion'); return !l || r.parts.filter((p) => p !== l).some((p) => p.note <= l.note); };
  check('Occasion : la jauge ne s’affiche que si elle fait monter la note', byOcc.flat().every(bare) && byOcc.flat().some((r) => r.parts.some((p) => p.key === 'occasion')));
  // (à la maison, la météo ne demande pas de veste : la note peut monter pour cette raison-là)
  check('Occasion : d’une occasion à l’autre, la même tenue ne perd jamais plus que le bonus', byOcc.map((l) => l.filter((_, i) => all[i] !== 'home').map((r) => r.note)).every((l) => Math.max(...l) - Math.min(...l) <= 0.5), byOcc.map((l) => l.map((r) => r.note).join(' ')).join(' / '));
  const EN = await import(new URL('js/core/engine.js', here));
  const { OCC } = await import(new URL('js/core/taxonomy.js', here));
  check('Bureau : très bien habillé n’est pas un défaut, même avec un code décontracté', EN.occasionFit({ ...suit, occasions: ['work'] }, OCC.work) >= 0 && EN.occasionFit({ ...suit, occasions: ['work'] }, EN.occOf({ occasion: 'work', prefs: { answers: { workDress: 'casual' } } })) >= 0 && EN.occasionFit(suit, OCC.school) < 0);
  const keys = (r) => r.parts.map((p) => p.key).filter((k) => k !== 'occasion').join();
  check('Jauges : style, matières et étoiles en plus, teint quand ta palette est connue', keys(g0) === 'colors,silhouette,weather,style,fabrics,stars' && keys(c3) === 'colors,silhouette,weather,style,fabrics,skin,stars', `${keys(g0)} / ${keys(c3)}`);
  const starry = (n) => R.rateOutfit(rctx('cool'), Object.fromEntries(Object.entries(S(good)).map(([k, v]) => [k, v && { ...v, rating: n }])));
  const starOf = (r) => r.parts.find((p) => p.key === 'stars').note;
  check('Jauges : tes étoiles comptent un peu, sans écraser le reste', starOf(starry(5)) === 10 && starOf(starry(3)) === 7.5 && starOf(starry(1)) === 4 && starry(5).note - starry(1).note <= 1 && starry(5).note >= starry(1).note, `${starry(1).note} → ${starry(5).note}`);
  check('Jauges : la couleur hors palette fait baisser « Ton teint », pas « Couleurs »', c1.parts.find((p) => p.key === 'skin').note === 5 && c1.parts.find((p) => p.key === 'colors').note === R.rateOutfit(rctx('cool'), S({ ...good, knit: camel })).parts.find((p) => p.key === 'colors').note);
  check('Jauges : un jean reste du denim, même noté « coton »', R.fabricOf({ type: 'Jean', material: 'Coton' }) === 'denim' && R.fabricOf({ type: 'Pull', material: 'Laine mérinos' }) === 'laine' && R.fabricOf({ type: 'Pull' }) === null);
  const hood = { ...byId['demo-coat'], id: 'hood-coat', name: 'Manteau à capuche' };
  const h1 = R.rateOutfit(rctx('cool'), S({ ...good, outer: hood, knit: 'demo-hoodie' }));
  check('Note exigeante : deux capuches l’une sur l’autre signalées', h1.better.some((b) => /Deux capuches/.test(b)), h1.better.join(' | '));
}

// Veste ou manteau d'office sous un certain ressenti
{
  const EN = await import(new URL('js/core/engine.js', here));
  const w14 = manualWeather('mild'); // 14° ressentis
  const recs = (prefs) => recommend({ ...base, weather: w14, occasion: 'casual', prefs }, { count: 3 });
  const off = recs({ outerBelow: 5 });
  const on = recs({});
  check('Veste d’office : par défaut à 15° ressentis', EN.outerBelow({}) === 15 && EN.needsOuter(EN.weatherPlan(w14, {}), {}) && !EN.needsOuter(EN.weatherPlan(manualWeather('warm'), {}), {}));
  check('Veste d’office : à 14° ressentis, toutes les tenues proposées ont une veste', on.length > 0 && on.every((o) => o.slots.outer), on.map((o) => o.slots.outer?.name || 'aucune').join(', '));
  check('Veste d’office : seuil réglable (à 5°, une tenue sans veste reste possible à 14°)', off.some((o) => !o.slots.outer), off.map((o) => o.slots.outer?.name || 'aucune').join(', '));
  const noJacket = base.items.filter((i) => i.category !== 'outer');
  const none = recommend({ ...base, items: noJacket, weather: w14, occasion: 'casual' }, { count: 1 });
  check('Veste d’office : sans aucune veste dispo, une tenue est quand même proposée', none.length === 1 && !none[0].slots.outer);
  const top = on[0];
  const r = R.rateOutfit({ date: base.date, weather: w14, occasion: 'casual', prefs: {} }, { ...top.slots, outer: null });
  check('Veste d’office : la note signale l’oubli de veste sous le seuil', r.better.includes('Sans veste ni manteau par 14°'), r.better.join(' | '));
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

const { colorByName: Cc } = await import(new URL('js/core/colors.js', here));
const { paletteWith } = await import(new URL('js/core/precepts.js', here));
const vividIdeas = (list) => list.filter((a) => !Cc(a.colors[0]).neutral);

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
  // les neutres d'abord ; au plus une couleur par lot, en haut ou en accessoire, et seulement si elle réunit un accord qui marche
  const neutralLots = [0, 1, 2, 3, 4, 5].map((r) => I.shoppingIdeas(items, { ...prefs, answers: { colors: 'neutral', patterns: 'plain' } }, { round: r, now }));
  check('Idées : « que des neutres » → au plus une couleur par lot, jamais au hasard', neutralLots.every((l) => l.length === 4 && vividIdeas(l).length <= 1 && l.every((a) => a.kind !== 'flannel') && vividIdeas(l).every((a) => ['top', 'knit', 'accessory'].includes(a.category) && paletteWith(a.colors[0], a.category, items))), neutralLots.map((l) => l.map((a) => a.colors[0]).join('/')).join(' '));
  const first = lots[0][0];
  const hid = I.ideaCandidates(items, { ...prefs, shopHidden: [hideEntry(first, 'useless', { now })] }, { now });
  check('Idées : une idée supprimée ne revient pas (toutes couleurs)', !hid.some((c) => c.kind === first.kind), first.title);
  const fav = items.map((i) => (i.id === 'demo-chino' ? { ...i, rating: 5 } : i));
  check('Idées : ta pièce préférée proposée dans une autre couleur', I.ideaCandidates(fav, prefs, { now }).some((c) => c.kind === 'fav:demo-chino'));
  check('Idées : accord des couleurs', I.colorAdj('Blanc', 'f', true) === 'blanches' && I.colorAdj('Marine', 'f') === 'marine' && I.colorAdj('Écru', 'f') === 'écrue');
}

// Boutique : manteau chaud et tendances de la saison
{
  const now = new Date(2026, 11, 20, 12);
  const prefs = { likedStyles: ['Casual', 'Minimaliste', 'Classique'], occasions: ['casual', 'work'], answers: { workDress: 'casual' } };
  const noCoat = items.filter((i) => !['demo-coat', 'demo-puffer'].includes(i.id) && !(i.category === 'outer' && /Manteau|Doudoune/.test(i.type)));
  const g0 = wardrobeGaps(noCoat, prefs);
  const coatGap = g0.find((g) => g.kind === 'woolcoat');
  check('Manteau : sans vrai manteau, c’est un essentiel', coatGap?.title === 'Un manteau chaud' && coatGap.priority === 1, g0.map((g) => g.title).join(', '));
  // une surchemise ou un coupe-vent chauds ne comptent pas comme un manteau
  const overshirt = { id: 'x-over', name: 'Surchemise épaisse', category: 'outer', type: 'Surchemise', warmth: 4, colors: [{ name: 'Marine', hex: '#1e2a45' }], status: 'active' };
  check('Manteau : une surchemise chaude ne remplace pas un manteau', wardrobeGaps([...noCoat, overshirt], prefs).some((g) => g.title === 'Un manteau chaud'));
  // un seul manteau noir et des pulls marine : un deuxième, dans une couleur qui va avec eux
  const navy = (n) => ({ id: 'x-navy' + n, name: 'Pull marine ' + n, category: 'knit', type: 'Pull', colors: [{ name: 'Marine', hex: '#1e2a45' }], status: 'active' });
  const black = { id: 'x-black', name: 'Manteau noir', category: 'outer', type: 'Manteau', warmth: 5, colors: [{ name: 'Noir', hex: '#1d1d1f' }], status: 'active' };
  const one = [...noCoat.filter((i) => i.category !== 'knit'), black, navy(1), navy(2), navy(3)];
  const g1 = wardrobeGaps(one, prefs).find((g) => g.kind === 'woolcoat');
  check('Manteau : un seul, noir, avec des pulls marine → un deuxième', g1?.title === 'Un deuxième manteau chaud' && g1.priority === 2 && !g1.colors.includes('Noir') && /marine/.test(g1.why), g1 ? g1.colors.join(',') + ' ' + g1.why : 'aucun');
  const PDc = await import(new URL('js/core/podium.js', here));
  check('Manteau : il monte dans le podium', PDc.missingPodium(one, prefs, { now }).slice(0, 3).some((e) => e.kind === 'woolcoat'), PDc.missingPodium(one, prefs, { now }).map((e) => e.kind).join(','));
  check('Manteau : proposé même si tu t’habilles décontracté (un manteau va sur tout)', I.ideaCandidates(noCoat, prefs, { now }).some((c) => c.kind === 'woolcoat'));
  check('Blazer : toujours écarté si tu t’habilles décontracté', !I.ideaCandidates(noCoat, prefs, { now }).some((c) => c.kind === 'blazer'));

  // Tendances
  const tr = I.trendIdeas(items, prefs, { now, count: 8 });
  check('Tendances : des pièces de la saison, qui vont avec tes vêtements', tr.length >= 3 && tr.every((t) => t.trend && t.tag === 'Tendance' && t.pairs.length >= 1 && t.why.length > 40), tr.map((t) => t.title).join(', '));
  check('Tendances : variées (pas deux fois la même sorte)', new Set(tr.map((t) => t.kind)).size === tr.length);
  const four = I.trendIdeas(items, prefs, { now });
  const fam = (t) => (['top', 'knit'].includes(t.category) ? 'haut' : t.category);
  check('Tendances : 4 par défaut, plusieurs familles', four.length === 4 && new Set(four.map(fam)).size >= 3, four.map((t) => t.title).join(', '));
  const neutralT = I.trendIdeas(items, { ...prefs, answers: { ...prefs.answers, colors: 'neutral' } }, { now, count: 8 });
  check('Tendances : « que des neutres » → au plus une couleur, avec un accord qui marche', vividIdeas(neutralT).length <= 1 && vividIdeas(neutralT).every((t) => paletteWith(t.colors[0], t.category, items)), neutralT.map((t) => t.colors[0]).join(','));
  const firstT = tr[0];
  const hidT = { ...prefs, shopHidden: [hideEntry(firstT, 'style', { now })] };
  check('Tendances : « Pas mon style » la retire', !I.trendIdeas(items, hidT, { now, count: 8 }).some((t) => t.kind === firstT.kind));
  const withBase = tr.find((t) => t.base);
  if (withBase) {
    const hb = { ...prefs, shopHidden: [hideEntry(withBase, 'style', { now })] };
    check('Tendances : écarter une tendance écarte l’idée proche', !I.ideaCandidates(items, hb, { now }).some((c) => c.kind === withBase.base), withBase.base);
    const hi = { ...prefs, shopHidden: [hideEntry({ id: 'idea:x', kind: withBase.base, title: 'x', type: 'x' }, 'have', { now })] };
    check('Tendances : écarter l’idée proche écarte la tendance', !I.trendIdeas(items, hi, { now, count: 8 }).some((t) => t.kind === withBase.kind));
  }
  const trNoCoat = I.trendIdeas(noCoat, prefs, { now, count: 8, gaps: g0 });
  check('Tendances : pas de doublon avec « Ce qui manque » (le manteau)', !trNoCoat.some((t) => t.base === 'woolcoat'), trNoCoat.map((t) => t.kind).join(','));
  const skip = four.map((t) => t.base).filter(Boolean);
  check('Idées : pas de doublon avec les tendances affichées', !I.shoppingIdeas(items, prefs, { now, skipKinds: skip }).some((a) => skip.includes(a.kind)));
  // « Pas mon style » sur une idée précise : seule cette sorte disparaît
  const chambray = { id: 'idea:chambray:Denim', kind: 'chambray', title: 'Une chemise en denim', type: 'Chemise', category: 'top' };
  const hc = { ...prefs, shopHidden: [hideEntry(chambray, 'style', { now })] };
  const cc = I.ideaCandidates(items, hc, { now });
  check('« Pas mon style » sur une idée : la chemise en denim disparaît, pas la chemise oxford', !cc.some((c) => c.kind === 'chambray') && I.shoppingIdeas(items, hc, { now, count: 60 }).some((a) => a.type === 'Chemise'), cc.filter((c) => c.e.type === 'Chemise').map((c) => c.kind).join(','));
  const manyHidden = { ...prefs, shopHidden: ['Pull', 'Pantalon', 'Chemise'].map((t) => hideEntry({ id: 'gap-' + t, title: t, type: t, category: 'top' }, 'style', { now })) };
  check('Idées : toujours 4 même avec beaucoup de conseils écartés', I.shoppingIdeas(items, manyHidden, { now }).length === 4);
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

// Image de la tenue : mannequin invisible, à la bonne échelle
{
  // mesures types (fractions de l'image) ; les hauts et bas 3D donnent leur unité exacte
  const iso = (unit, anchor, box) => ({ ar: 1, box, unit, anchor });
  const M = {
    knit: iso(1.11 / 1024, [504 / 1024, 232 / 1024], [0.19, 0.15, 0.81, 0.83]),
    top: iso(1.09 / 1024, [504 / 1024, 269 / 1024], [0.18, 0.17, 0.82, 0.86]),
    outer: iso(0.77 / 1024, [504 / 1024, 236 / 1024], [0.21, 0.17, 0.79, 0.87]),
    bottom: iso(0.795 / 1024, [505 / 1024, 141 / 1024], [0.35, 0.09, 0.65, 0.89]),
    shoes: { ar: 1, box: [0.17, 0.27, 0.84, 0.74] },
    watch: { ar: 1, box: [0.3, 0.3, 0.7, 0.7] },
  };
  const it = (id, shape) => ({ id, shape });
  const o = { slots: { outer: it('outer', 'coat'), knit: it('knit', 'sweater'), top: it('top', 'polo'), bottom: it('bottom', 'jeans'), shoes: it('shoes', 'sneaker') }, accessories: [it('watch', 'watch')] };
  const comp = C.composeOutfit(o, (x) => M[x.id]);
  const P = Object.fromEntries(comp.pieces.map((p) => [p.role, p]));
  const cx = (p) => (p.content.x0 + p.content.x1) / 2;
  check('Tenue : toutes les pièces sont placées', comp.pieces.length === 6, comp.pieces.map((p) => p.role).join(','));
  check('Tenue : le haut recouvre la taille du bas', P.knit.content.y1 > P.bottom.content.y0 + 40 && P.knit.content.y0 < P.bottom.content.y0, JSON.stringify([P.knit.content, P.bottom.content]));
  check('Tenue : bas centré sous le haut', Math.abs(cx(P.knit) - cx(P.bottom)) < 40, `${cx(P.knit)} / ${cx(P.bottom)}`);
  check('Tenue : chaussures au bout des jambes, devant', P.shoes.content.y0 < P.bottom.content.y1 && P.shoes.content.y1 > P.bottom.content.y1 && P.shoes.z > P.bottom.z, JSON.stringify([P.shoes.content, P.bottom.content.y1]));
  const w = (p) => p.content.x1 - p.content.x0, h = (p) => p.content.y1 - p.content.y0;
  check('Tenue : proportions réelles (bas ≈ 1,5× le haut, chaussures moins larges que le haut)', h(P.bottom) / h(P.knit) > 1.3 && h(P.bottom) / h(P.knit) < 1.9 && w(P.shoes) < w(P.knit), `${h(P.bottom)} / ${h(P.knit)}`);
  check('Tenue : manteau derrière, à gauche ; polo derrière, à droite', cx(P.outer) < cx(P.knit) && P.outer.z < P.knit.z && cx(P.top) > cx(P.knit) && P.top.z < P.knit.z);
  check('Tenue : la montre ne cache pas la silhouette', P.accessory.content.x0 > P.bottom.content.x1 || P.accessory.content.x1 < P.bottom.content.x0, JSON.stringify(P.accessory.content));
  const fit = C.fitComposition(comp, 100, 108, { pad: 0.07 });
  const inside = fit.every((p) => {
    const k = p.scale;
    const x0 = p.left + (p.content.x0 - p.img.x) * k, x1 = p.left + (p.content.x1 - p.img.x) * k;
    const y0 = p.top + (p.content.y0 - p.img.y) * k, y1 = p.top + (p.content.y1 - p.img.y) * k;
    return x0 >= 6.9 && x1 <= 93.1 && y0 >= 6.9 && y1 <= 101.1;
  });
  check('Tenue : tout tient dans le cadre avec une marge', inside);
  const line = C.composeLineup(o, (x) => M[x.id]);
  const lp = line.pieces.filter((p) => p.role !== 'accessory');
  check('Widget : pièces côte à côte, dans l’ordre, sans se cacher', line.pieces.length === 6 && lp.map((p) => p.role).join() === 'outer,knit,top,bottom,shoes' && lp.every((p, i) => !i || p.content.x0 > lp[i - 1].content.x1), JSON.stringify(lp.map((p) => [p.role, p.content])));
  const LP = Object.fromEntries(line.pieces.map((p) => [p.role, p]));
  check('Widget : chaussures au niveau de l’ourlet, accessoire au-dessus', LP.accessory.content.y1 < LP.shoes.content.y0 && h(LP.bottom) > h(LP.knit) * 1.3);
  const noAcc = Object.fromEntries(C.composeLineup({ slots: o.slots }, (x) => M[x.id]).pieces.map((p) => [p.role, p]));
  check('Widget : chaussures seules posées en bas', Math.abs(noAcc.shoes.content.y1 - noAcc.bottom.content.y1) < 1);
  const figs = [o, { slots: { top: o.slots.top, bottom: o.slots.bottom, shoes: o.slots.shoes } }].map((x) => C.composeFigure(x, (y) => M[y.id]));
  check('Widget : semaine, même échelle tous les jours et tout tient dans la colonne', figs.every((f) => Math.abs(f.bounds.x1 - f.bounds.x0 - (figs[0].bounds.x1 - figs[0].bounds.x0)) < 0.01 && f.pieces.every((p) => p.content.x0 >= f.bounds.x0 - 25 && p.content.x1 <= f.bounds.x1 + 40)), JSON.stringify(figs.map((f) => [f.bounds, f.pieces.map((p) => p.content)])));
  check('Widget : rien à composer, sans erreur', C.composeLineup({ slots: {} }, () => null).pieces.length === 0 && C.composeFigure({ slots: {} }, () => null).pieces.length === 0);
  const solo = C.composeOutfit({ slots: { top: it('top', 'polo') } }, (x) => M[x.id]);
  check('Tenue : une seule pièce, sans erreur', solo.pieces.length === 1 && C.fitComposition(solo, 100, 108).length === 1);
  const unknown = C.composeOutfit({ slots: { top: it('a', 'tshirt'), bottom: it('b', 'jeans') } }, () => null);
  check('Tenue : pièces jamais mesurées (estimation)', unknown.pieces.every((p) => isFinite(p.img.w) && p.img.w > 0));
}

// Météo : la journée de demain est résumée à part (pour préparer la tenue de demain)
{
  const day = (d) => `2026-12-${d}`;
  const time = [], t = [], at = [], pp = [], wc = [];
  for (const d of ['11', '12']) for (let hh = 0; hh < 24; hh++) {
    time.push(`${day(d)}T${String(hh).padStart(2, '0')}:00`);
    t.push(d === '11' ? 8 : 2); at.push(d === '11' ? 6 : 0); pp.push(d === '11' ? 5 : 80); wc.push(d === '11' ? 3 : 61);
  }
  const data = { current: { temperature_2m: 8, apparent_temperature: 6, weather_code: 3, wind_speed_10m: 10, is_day: 1 }, hourly: { time, temperature_2m: t, apparent_temperature: at, precipitation_probability: pp, weather_code: wc }, daily: { time: [day('11'), day('12')], weather_code: [3, 61], temperature_2m_max: [9, 3], temperature_2m_min: [5, 0], precipitation_probability_max: [5, 80], precipitation_sum: [0, 6], wind_speed_10m_max: [10, 20], uv_index_max: [1, 1] } };
  const w = summarize(data, new Date(2026, 11, 11, 9));
  check('Météo : demain résumé à part', w.tomorrow?.date === day('12') && w.tomorrow.rain && Math.round(w.tomorrow.dressTemp) <= 1 && !w.rain, JSON.stringify(w.tomorrow).slice(0, 160));
  const evening = summarize(data, new Date(2026, 11, 11, 21));
  check('Météo : le soir, la journée affichée est demain', evening.forTomorrow && evening.tomorrow.date === day('12'));
}

// Occasion « Cours »
{
  const dom = (t) => T.dominantOccasion(T.detectOccasions(t));
  check('Cours : reconnus dans la journée', ['Cours de 8h à 12h', 'TD de maths puis TP', 'Partiel de droit', 'Amphi puis bibliothèque', 'Lycée', 'Fac'].every((t) => dom(t) === 'school'), ['Cours de 8h à 12h', 'TD de maths', 'Partiel', 'Lycée'].map(dom).join(','));
  check('Cours : un cours de sport reste du sport', dom('Cours de yoga') === 'sport' && dom("Cours d'escalade") === 'sport' && dom('cours de tennis') === 'sport', [dom('Cours de yoga'), dom("Cours d'escalade")].join(','));
  check('Cours : la soirée ou la réunion passent avant', dom('Soirée après les cours') === 'evening' && dom('Réunion importante puis fac') === 'meeting' && dom('Bureau') === 'work');
  const auto = T.withOccasions({ type: 'Jean', formality: 2, occasions: ['casual', 'work', 'travel'], occasionsAuto: true });
  const hand = T.withOccasions({ type: 'Chemise', formality: 3, occasions: ['casual', 'date'], occasionsAuto: false });
  const evening = T.withOccasions({ type: 'Chemise', formality: 3, occasions: ['evening'], occasionsAuto: false });
  const suit = T.withOccasions({ type: 'Pantalon de costume', formality: 5, occasions: ['meeting', 'event'] });
  check('Cours : ajouté aux pièces déjà rangées', auto.occasions.includes('school') && hand.occasions.includes('school') && auto.occV === T.OCC_V && hand.occV === T.OCC_V, JSON.stringify([auto.occasions, hand.occasions]));
  check('Cours : pas sur les pièces de soirée ou trop habillées', !evening.occasions.includes('school') && !suit.occasions.includes('school'));
  const removed = T.withOccasions({ ...hand, occasions: ['casual', 'date'] });
  check('Cours : retiré à la main, il ne revient pas', !removed.occasions.includes('school'));
  const school = recommend({ ...base, weather: manualWeather('cool'), occasion: 'school' }, { count: 3 });
  check('Cours : tenue complète, pas de tenue de cérémonie', school.length && school.every((o) => ['bottom', 'shoes'].every((c) => cats(o).includes(c)) && o.items.every((i) => (i.formality || 2) <= 4)), school.map((o) => o.items.map((i) => i.name).join(' + ')).join(' | '));
  check('Cours : expliqué dans les raisons', school[0].reasons?.some((r) => /cours/.test(r.text)), JSON.stringify(school[0].reasons));
}

// Service : image de la tenue pour Raccourcis
{
  const kv = new Map();
  const env = { DRESSING: { get: async (k, ty) => (kv.has(k) ? (ty === 'json' ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) } };
  const key = 'z'.repeat(48);
  const hex = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))), (b) => b.toString(16).padStart(2, '0')).join('');
  kv.set('state', JSON.stringify({ ownerHash: hex, tz: 'Europe/Paris' }));
  const req = (p, init = {}) => W.default.fetch(new Request('https://n.test' + p, init), env);
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 7, 7]);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  check('Service : image refusée sans la clé', (await req('/outfit-image?date=' + today, { method: 'POST', body: jpeg })).status === 403);
  check('Service : seulement du JPEG', (await req('/outfit-image?date=' + today, { method: 'POST', body: new Uint8Array([1, 2, 3]), headers: { 'x-owner-key': key } })).status === 415);
  await req('/outfit-image?date=' + today, { method: 'POST', body: jpeg, headers: { 'x-owner-key': key, 'x-outfit-text': encodeURIComponent('Pull marine, jean bleu.') } });
  const r = await req('/outfit.jpg?k=' + key);
  check("Service : Raccourcis reçoit l'image du jour", r.status === 200 && r.headers.get('content-type') === 'image/jpeg' && (await r.arrayBuffer()).byteLength === 6);
  check('Service : lien image protégé par la clé', (await req('/outfit.jpg?k=mauvaise')).status === 403);
  const st = await (await req('/status', { headers: { 'x-owner-key': key } })).json();
  check("Service : annonce qu'il sait garder l'image", st.features?.includes('image'));
  // Widget : résumé de la tenue + image carrée, puis /next.json
  const tomorrowKey = new Date(Date.parse(today + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
  const meta = (m) => encodeURIComponent(JSON.stringify(m));
  await req('/outfit-image?date=' + today, { method: 'POST', body: jpeg, headers: { 'x-owner-key': key, 'x-outfit-meta': meta({ title: 'Du jour', note: 8.5, worn: false, pieces: ['Pull'], tips: ['Col sorti'], evil: 'x'.repeat(9999) }) } });
  await req('/outfit-image?date=' + tomorrowKey, { method: 'POST', body: jpeg, headers: { 'x-owner-key': key, 'x-outfit-meta': meta({ title: 'De demain', note: 9 }) } });
  await req('/outfit-image?date=' + tomorrowKey + '&kind=w', { method: 'POST', body: jpeg, headers: { 'x-owner-key': key } });
  check('Widget : lien protégé par la clé', (await req('/next.json?k=mauvaise')).status === 403);
  const nx = await (await req('/next.json?k=' + key)).json();
  const late = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).format(new Date())) >= 19;
  check('Widget : la tenue du jour, ou celle de demain le soir', late ? nx.title === 'De demain' && nx.when === 'tomorrow' && nx.image === '/widget.jpg?date=' + tomorrowKey : nx.title === 'Du jour' && nx.when === 'today' && nx.note === 8.5 && nx.tips[0] === 'Col sorti' && !('evil' in nx), JSON.stringify(nx));
  await req('/outfit-image?date=' + today, { method: 'POST', body: jpeg, headers: { 'x-owner-key': key, 'x-outfit-meta': meta({ title: 'Du jour', note: 8.5, worn: true }) } });
  const nx2 = await (await req('/next.json?k=' + key)).json();
  check('Widget : une fois la tenue portée, il passe à demain', nx2.when === 'tomorrow' && nx2.title === 'De demain' && nx2.image, JSON.stringify(nx2));
  const wi = await req('/widget.jpg?k=' + key + '&date=' + tomorrowKey);
  check('Widget : image carrée servie', wi.status === 200 && wi.headers.get('content-type') === 'image/jpeg');
  check('Widget : le service annonce le widget', st.features?.includes('widget'));
  check('Widget : script Scriptable avec le lien', WG.widgetScript('https://x.test/next.json?k=abc').includes('const NEXT = "https://x.test/next.json?k=abc"'));
  // Tableau de bord des autres widgets
  check('Widgets : le service annonce le tableau de bord', st.features?.includes('board'));
  const boardBody = { v: 1, date: today, days: { [today]: { n: 8.5, t: 'Casual soigné', evil: 1 }, 'pas-une-date': { n: 1 } }, stats: { pieces: 20, worn: 12, use: 0.55, streak: 3, cpw: 4.2, likes: 2, poids: 70 }, fav: [{ name: 'Jean brut', count: 5 }], sleep: [{ name: 'Chemise oxford', since: '2026-11-01', hex: '#ffffff', never: false }, { name: 'Sans date' }], buy: [{ title: 'Un chino beige', note: 9.5, good: 12, why: 'Rien de tel' }], mesures: { taille: 180 } };
  check('Widgets : tableau de bord refusé sans la clé', (await req('/board', { method: 'POST', body: JSON.stringify(boardBody) })).status === 403);
  check('Widgets : tableau de bord invalide refusé', (await req('/board', { method: 'POST', body: '[1,2]', headers: { 'x-owner-key': key } })).status === 400);
  check('Widgets : tableau de bord trop lourd refusé', (await req('/board', { method: 'POST', body: JSON.stringify({ v: 1, x: 'a'.repeat(20000) }), headers: { 'x-owner-key': key } })).status === 413);
  check('Widgets : tableau de bord enregistré', (await req('/board', { method: 'POST', body: JSON.stringify(boardBody), headers: { 'x-owner-key': key } })).status === 200);
  const nb = (await (await req('/next.json?k=' + key)).json()).board;
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10]);
  check('Widgets : silhouette refusée si ce n’est pas un PNG', (await req('/outfit-image?date=' + today + '&kind=l', { method: 'POST', body: jpeg, headers: { 'x-owner-key': key } })).status === 415);
  check('Widgets : silhouette de l’écran verrouillé enregistrée', (await req('/outfit-image?date=' + today + '&kind=l', { method: 'POST', body: png, headers: { 'x-owner-key': key } })).status === 200);
  check('Widgets : le service annonce la silhouette', (await (await req('/status', { headers: { 'x-owner-key': key } })).json()).features.includes('lock'));
  const lk = await req('/lock.png?k=' + key + '&date=' + today);
  check('Widgets : silhouette servie en PNG, protégée par la clé', lk.status === 200 && lk.headers.get('content-type') === 'image/png' && (await req('/lock.png?k=mauvaise&date=' + today)).status === 403);
  check('Widgets : /next.json indique la silhouette du jour montré', (await (await req('/next.json?k=' + key)).json()).lock !== undefined);
  check('Widgets : /next.json porte le tableau de bord, nettoyé', nb && nb.days[today]?.n === 8.5 && !('evil' in nb.days[today]) && !nb.days['pas-une-date'] && nb.stats.pieces === 20 && !('poids' in nb.stats) && !('mesures' in nb) && nb.sleep.length === 1 && nb.buy[0].note === 9.5, JSON.stringify(nb));
}

// Widgets : données envoyées et script Scriptable (simulé)
{
  const day = (n) => { const d = new Date(2026, 11, 19 + n, 12); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const items = [
    { id: 'a', name: 'Chemise oxford', category: 'top', colors: [{ name: 'Blanc', hex: '#ffffff' }], createdAt: new Date(2026, 9, 1).getTime() },
    { id: 'b', name: 'Pull marine', category: 'top', colors: [{ name: 'Marine' }], createdAt: new Date(2026, 9, 1).getTime() },
    { id: 'c', name: 'Jean brut', category: 'bottom', colors: [{ name: 'Bleu brut', hex: '#22304a' }], createdAt: new Date(2026, 9, 1).getTime() },
    { id: 'd', name: 'Doudoune', category: 'outer', seasons: ['hiver'], createdAt: new Date(2026, 9, 1).getTime() },
    { id: 'e', name: 'Short lin', category: 'bottom', seasons: ['été'], createdAt: new Date(2026, 9, 1).getTime() },
    { id: 'f', name: 'Montre', category: 'accessory', createdAt: new Date(2026, 9, 1).getTime() },
    { id: 'g', name: 'Pull neuf', category: 'top', createdAt: new Date(2026, 11, 15).getTime() },
    { id: 'h', name: 'Veste rangée', category: 'outer', status: 'archived', createdAt: new Date(2026, 9, 1).getTime() },
  ];
  const outfits = [
    { date: day(0), status: 'worn', ids: ['c', 'b'], title: 'Casual soigné' },
    { date: day(-1), status: 'worn', ids: ['c'], title: 'Décontracté' },
    { date: day(-30), status: 'worn', ids: ['a', 'd'], title: 'Vieux' },
    { date: day(-2), status: 'planned', ids: ['a'] },
  ];
  const b = WG.widgetBoard({ items, outfits, prof: { stats: { pieces: 6, worn: 3, utilization: 0.333333, streak: 2, costPerWear: null, likes: 0 }, favorites: [{ item: items[2], count: 2 }] }, notes: { [day(0)]: 8.26 }, podium: [{ title: 'Un chino beige', note: 9.5, good: 12, why: 'Rien de tel dans ton dressing. Irait avec 12 de tes pièces.' }], season: 'hiver', today: day(0) });
  check('Widgets : seulement les tenues portées des 3 dernières semaines', Object.keys(b.days).sort().join() === [day(-1), day(0)].join() && b.days[day(0)].n === 8.3 && b.days[day(-1)].n === null, JSON.stringify(b.days));
  const names = b.sleep.map((x) => x.name);
  check('Widgets : à ressortir = la plus oubliée d’abord, hors accessoires, rangées, hors saison et pièces récentes', names.join() === 'Chemise oxford,Doudoune' && b.sleep[0].hex === '#ffffff' && !b.sleep[0].never, JSON.stringify(b.sleep));
  check('Widgets : chiffres, favorites et podium (raison courte)', b.stats.use === 0.33 && b.fav[0].name === 'Jean brut' && b.buy[0].why === 'Rien de tel dans ton dressing', JSON.stringify(b));
  check('Widgets : rien d’autre (ni photo ni mesure)', Object.keys(b).sort().join() === 'buy,date,days,fav,sleep,stats,v' && JSON.stringify(b).length < 4000);
  check('Widgets : le service garde exactement ce que l’app envoie', JSON.stringify(W.cleanBoard(JSON.parse(JSON.stringify(b)))) === JSON.stringify(b), JSON.stringify(W.cleanBoard(b)));
  check('Widgets : 5 widgets, mots uniques', WG.WIDGETS.length === 5 && new Set(WG.WIDGETS.map((w) => w.word)).size === 5);

  // Mini Scriptable pour exécuter le script dans chaque taille, pour chaque widget
  const runScript = async ({ family, param, json, now = new Date(2026, 11, 19, 10), inApp = false, query = null, slots = true, noDevice = false }) => {
    const calls = { set: 0, url: '', texts: [], html: '', presented: 0, images: 0, asked: [] };
    class Color { constructor(h, a) { this.h = h; this.a = a; } static dynamic(l, d) { return l; } static white() { return new Color('#fff'); } }
    const F = (s) => ({ s });
    const Font = { systemFont: F, mediumSystemFont: F, semiboldSystemFont: F, boldSystemFont: F, boldRoundedSystemFont: F, semiboldRoundedSystemFont: F };
    class Size { constructor(w, h) { if (!(w >= 0 && h >= 0)) throw new Error('taille invalide ' + w + 'x' + h); this.width = w; this.height = h; } }
    class Stack {
      addStack() { return new Stack(); } addSpacer(n) { if (n != null && !(n >= 0)) throw new Error('espace invalide'); }
      addText(t) { if (typeof t !== 'string' || /undefined|NaN|null/.test(t)) throw new Error('texte invalide : ' + t); calls.texts.push(t); return { rightAlignText() {}, centerAlignText() {} }; }
      addImage() { calls.images++; return {}; } layoutVertically() {} layoutHorizontally() {} centerAlignContent() {} topAlignContent() {} bottomAlignContent() {} setPadding() {}
    }
    class ListWidget extends Stack { set url(u) { calls.url = u; } presentSmall() {} presentMedium() {} presentLarge() {} }
    class SFSymbol { static named() { return { applyFont() {}, image: {} }; } }
    class Request { constructor(u) { this.u = u; } async loadJSON() { if (!json) throw new Error('hors ligne'); return json; } async loadImage() { if (!/k=abc/.test(this.u)) throw new Error('sans clé'); calls.asked.push(this.u.replace(/^https:\/\/n\.test|&k=.*$/g, '')); if (!slots && /date=[13]/.test(this.u)) throw new Error('404'); return {}; } async load() { return { toBase64String: () => 'QUJD' }; } }
    const URLScheme = { forRunningScript: () => 'scriptable:///run/Dressing' };
    class WebView { async loadHTML(h) { calls.html = h; } async present() { calls.presented++; } }
    const RealDate = Date;
    class FakeDate extends RealDate { constructor(...a) { super(...(a.length ? a : [now.getTime()])); } static now() { return now.getTime(); } }
    const src = WG.widgetScript('https://n.test/next.json?k=abc');
    const fn = new Function('ListWidget', 'Color', 'Font', 'Size', 'SFSymbol', 'Request', 'config', 'Script', 'args', 'Date', 'URLScheme', 'WebView', 'Device', 'return (async () => {' + src + '})()');
    await fn(ListWidget, Color, Font, Size, SFSymbol, Request, inApp ? { runsInWidget: false, runsInApp: true } : { widgetFamily: family, runsInWidget: true }, { setWidget() { calls.set++; }, complete() {} }, { widgetParameter: param, queryParameters: query }, FakeDate, URLScheme, WebView, noDevice ? undefined : { screenSize: () => new Size(390, 844) });
    return calls;
  };
  const fams = ['small', 'medium', 'large', 'accessoryRectangular', 'accessoryCircular', 'accessoryInline'];
  const params = [null, 'semaine', 'Chiffres', 'ressortir', 'achat', 'n’importe quoi'];
  const board = { ...b, sleep: [...b.sleep, { name: 'Chino jamais mis', since: day(-40), hex: null, never: true }] };
  const full = { ok: true, ready: true, when: 'today', date: day(0), title: 'Casual soigné', note: 8, verdict: 'Belle tenue', temp: 8, min: 3, max: 9, sky: 'rain', wx: 'Pluie', pieces: ['Pull', 'Jean'], tips: ['Col sorti'], image: '/widget.jpg?date=x', lock: '/lock.png?date=x', appUrl: 'https://app.test/', board };
  const empty = { ...full, board: { v: 1, date: day(0), days: {}, stats: { pieces: 0, worn: 0, use: 0, streak: 0, cpw: null, likes: 0 }, fav: [], sleep: [], buy: [] } };
  let fails = [];
  for (const json of [full, empty, { ...full, board: null, ready: false }, null])
    for (const param of params)
      for (const family of fams) {
        try {
          const c = await runScript({ family, param, json });
          if (c.set !== 1) fails.push(`${param}/${family} : pas de widget`);
          // sans les images en plus (app pas encore ouverte) ni la taille de l'écran
          if ((await runScript({ family, param, json, slots: false, noDevice: true })).set !== 1) fails.push(`${param}/${family} : pas de widget sans images`);
        } catch (e) {
          fails.push(`${param}/${family}/${json ? (json.board ? (json.board.days[day(0)] ? 'plein' : 'vide') : 'sans données') : 'hors ligne'} : ${e.message}`);
        }
      }
  check('Widgets : chaque widget s’affiche dans chaque taille (plein, vide, sans données, hors ligne)', !fails.length, fails.slice(0, 5).join(' | '));
  const u = async (param) => (await runScript({ family: 'small', param, json: full })).url;
  check('Widgets : le toucher rouvre le script sur la bonne partie (pas Safari)', (await u('')) === 'scriptable:///run/Dressing?vue=tenue' && (await u('Semaine')) === 'scriptable:///run/Dressing?vue=semaine' && (await u('ressortir')) === 'scriptable:///run/Dressing?vue=ressortir' && (await u('achat')) === 'scriptable:///run/Dressing?vue=achat' && (await u('chiffres')) === 'scriptable:///run/Dressing?vue=chiffres');
  const DAY = day(0), MON = WG.mondayOf(DAY);
  const dated = { ...full, image: '/widget.jpg?date=' + DAY, lock: '/lock.png?date=' + DAY };
  check('Widgets : lundi de la semaine, et images en plus à une date qui n’existe pas', WG.mondayOf('2026-12-21') === '2026-12-21' && WG.mondayOf('2026-12-27') === '2026-12-21' && WG.mondayOf('2027-01-01') === '2026-12-28' && WG.widgetSlot('lineup', '2026-12-24') === '1026-12-24' && WG.widgetSlot('week', '2026-12-21') === '3026-12-21');
  const lockR = await runScript({ family: 'accessoryRectangular', param: null, json: dated, slots: false });
  const lockC = await runScript({ family: 'accessoryCircular', param: null, json: dated });
  check('Widgets : écran verrouillé avec la silhouette de la tenue', lockR.images === 1 && lockC.images === 1 && lockR.texts.includes('Casual soigné'), JSON.stringify(lockR));
  const lockL = await runScript({ family: 'accessoryRectangular', param: null, json: dated });
  check('Widgets : écran verrouillé, les pièces côte à côte et une seule ligne', lockL.images === 1 && lockL.asked.join() === '/lock.png?date=' + WG.widgetSlot('lineup', DAY) && lockL.texts.join('|') === 'Aujourd’hui · 9°|8', JSON.stringify(lockL));
  const med = await runScript({ family: 'medium', param: null, json: dated });
  check('Widgets : tenue moyenne = la photo des pièces et une seule ligne', med.images === 1 && med.asked.join() === '/widget.jpg?date=' + WG.widgetSlot('lineup', DAY) && med.texts.join('|') === 'Aujourd’hui · 9°|8', JSON.stringify(med));
  const medOld = await runScript({ family: 'medium', param: null, json: dated, slots: false });
  check('Widgets : sans la photo large, la tenue composée', medOld.images === 1 && medOld.asked.includes('/widget.jpg?date=' + DAY), JSON.stringify(medOld));
  for (const [family, path] of [['medium', '/widget.jpg'], ['accessoryRectangular', '/lock.png']]) {
    const c = await runScript({ family, param: 'semaine', json: dated });
    check(`Widgets : la semaine en photos (${family}), une lettre par jour`, c.images === 1 && c.asked.join() === path + '?date=' + WG.widgetSlot('week', MON) && c.texts.join('|') === 'Ta semaine|Série 2 j|L|M|M|J|V|S|D', JSON.stringify(c));
  }
  const noLock = await runScript({ family: 'accessoryRectangular', param: null, json: { ...full, lock: null } });
  check('Widgets : écran verrouillé sans silhouette = texte seul', noLock.images === 0 && noLock.texts.includes('Casual soigné'));
  const page = await runScript({ inApp: true, query: { vue: 'semaine' }, json: full });
  check('Widgets : touché, il montre la tenue en grand avec image, pièces, conseils et le reste', page.presented === 1 && page.set === 0 && /<h1>Casual soigné<\/h1>/.test(page.html) && /data:image\/jpeg;base64,QUJD/.test(page.html) && /Col sorti/.test(page.html) && ['semaine', 'chiffres', 'ressortir', 'achat'].every((id) => page.html.includes('id="' + id + '"')) && /scrollIntoView/.test(page.html) && !/undefined|NaN/.test(page.html), page.html.slice(0, 300));
  const pageOff = await runScript({ inApp: true, json: null });
  const pageEmpty = await runScript({ inApp: true, json: { ...full, ready: false, board: null } });
  check('Widgets : la page tient sans connexion et sans tenue', /Pas de connexion/.test(pageOff.html) && /Ouvre Dressing pour préparer/.test(pageEmpty.html) && !/id="semaine"/.test(pageEmpty.html));
  const xss = await runScript({ inApp: true, json: { ...full, title: '<img src=x onerror=alert(1)>' } });
  check('Widgets : la page échappe les textes', !xss.html.includes('<img src=x') && xss.html.includes('&lt;img src=x'));
  const wk = (await runScript({ family: 'medium', param: 'semaine', json: full, slots: false })).texts.join(' | ');
  check('Widgets : la semaine compte les tenues et la série', /Série 2 j/.test(wk) && /2 tenues cette semaine · moyenne 8,3\/10/.test(wk), wk);
  const rs = (await runScript({ family: 'large', param: 'ressortir', json: full })).texts.join(' | ');
  check('Widgets : à ressortir donne les jours au placard', /Chino jamais mis \| Jamais en tenue/.test(rs) && /Chemise oxford \| Au placard depuis 30 jours/.test(rs), rs);
}


// Colorimétrie
check('Colorimétrie : pas de saison avec trop peu de réponses', CL.seasonFromAnswers({ veins: 'blue', metal: 'silver' }) === null);
const winter = CL.seasonFromAnswers({ veins: 'blue', metal: 'silver', white: 'white', sun: 'burn', skin: 'light', hair: 'black', hairTone: 'ash', eyes: 'darkbrown', eyesLook: 'bright', contrast: 'high', black: 'good' });
check('Colorimétrie : froid et contrasté → hiver', winter?.season.family === 'Hiver', winter?.season.name);
const autumn = CL.seasonFromAnswers({ veins: 'green', metal: 'gold', white: 'ecru', sun: 'tan', skin: 'medium', hair: 'brown', hairTone: 'golden', eyes: 'hazel', eyesLook: 'soft', contrast: 'low', black: 'harsh' });
check('Colorimétrie : chaud et doux → automne', autumn?.season.family === 'Automne', autumn?.season.name);
const summer = CL.seasonFromAnswers({ veins: 'blue', metal: 'silver', white: 'both', sun: 'burn', skin: 'vlight', hair: 'lightbrown', hairTone: 'ash', eyes: 'blue', eyesLook: 'soft', contrast: 'low', black: 'harsh' });
check('Colorimétrie : froid, clair et doux → été', summer?.season.family === 'Été', summer?.season.name);
check('Colorimétrie : 12 saisons, palettes connues', CL.SEASONS.length === 12 && CL.SEASONS.every((s) => [...s.best, ...s.neutrals, ...s.avoid].every((c) => PAL.has(c))), CL.SEASONS.flatMap((s) => [...s.best, ...s.neutrals, ...s.avoid].filter((c) => !PAL.has(c))).join(', '));
check('Colorimétrie : saison choisie à la main prioritaire', CL.seasonOf({ colorimetry: { season: 'automne-chaud', answers: { veins: 'blue', metal: 'silver', white: 'white', skin: 'light' } } })?.id === 'automne-chaud');
const hf = CL.SEASON['hiver-froid'];
check('Colorimétrie : bordeaux oui, camel non pour un hiver froid', CL.paletteFit('Bordeaux', hf) === 1 && CL.paletteFit('Camel', hf) === -1 && CL.paletteFit('Vert', hf) === 0);
check('Colorimétrie : seuls les hauts comptent', CL.nearFace({ category: 'knit' }) && !CL.nearFace({ category: 'bottom' }) && CL.nearFace({ category: 'accessory', type: 'Écharpe' }));
{
  const pull = (id, color) => ({ id, name: 'Pull ' + color, category: 'knit', type: 'Pull col rond', colors: [{ name: color }], warmth: 3, formality: 2, styles: ['Casual'], occasions: ['casual', 'work'], seasons: ['automne', 'hiver'] });
  const its = [...demoItems().filter((i) => i.category !== 'knit'), pull('k-bdx', 'Bordeaux'), pull('k-camel', 'Camel')];
  const run = (prefs) => recommend({ ...base, items: its, weather: manualWeather('cool'), occasion: 'casual', prefs }, { count: 3 }).map((o) => o.slots.knit?.id).filter(Boolean);
  const withS = run({ colorimetry: { season: 'hiver-froid' } });
  check('Colorimétrie : le pull dans ta couleur passe devant', withS[0] === 'k-bdx' && withS.filter((k) => k === 'k-camel').length <= withS.filter((k) => k === 'k-bdx').length, withS.join(', '));
  const cands = I.ideaCandidates(demoItems(), { colorimetry: { season: 'hiver-froid' } });
  const bad = cands.filter((c) => ['top', 'knit', 'outer'].includes(c.cat)).flatMap((c) => c.scored.map((x) => x.c)).filter((c) => hf.avoid.includes(c));
  check('Colorimétrie : pas d’idée d’achat de haut dans une couleur à éviter', bad.length === 0, bad.join(', '));
  const knitsDark = [...demoItems().filter((i) => i.category !== 'knit'), pull('k-navy', 'Marine')];
  const g0 = wardrobeGaps(knitsDark, { occasions: ['casual'] }).find((g) => g.id === 'Un pull écru');
  const g1 = wardrobeGaps(knitsDark, { occasions: ['casual'], colorimetry: { season: 'hiver-froid' } }).find((g) => g.id === 'Un pull écru');
  check('Colorimétrie : « Ce qui manque » suit ta palette', !g0 || (g1 && !g1.colors.some((c) => hf.avoid.includes(c)) && !/écru/i.test(g1.title + g1.query)), JSON.stringify(g1));
}

// Morphologie
const me = { height: 178, weight: 72, chest: 98, waist: 82, hips: 96, shoulders: 46, arm: 62, torso: 70, inseam: 81, thigh: 56, neck: 39, foot: 27 };
check('Mesures : un short de 20 cm d’entrejambe accepté', M.cleanMeasure(M.garmentFields({ category: 'bottom' }).find((f) => f.id === 'inseam'), '20') === 20);
check('Mensurations : valeurs hors bornes refusées', M.cleanMeasure('height', '17,8') === null && M.cleanMeasure('height', '178,5') === 178.5 && M.cleanMeasure('chest', 'abc') === null);
const sz = M.sizesFor(me);
check('Mensurations : tailles déduites', sz.top === 'M' && sz.w === 32 && sz.l === 32 && sz.collar === 40 && sz.shoes === 43, JSON.stringify(sz));
check('Mensurations : silhouette en V', M.silhouette(me)?.shape?.key === 'V' && M.silhouette({ height: 178, chest: 100, waist: 104 })?.shape?.key === 'O');
{
  const fin = { height: 176, weight: 58, chest: 86, waist: 66, inseam: 76, neck: 33 };
  const sf = M.silhouette(fin), zf = M.sizesFor(fin);
  check('Mensurations : silhouette fine, pas « en V » pour une taille juste fine', sf.slim && sf.shape.key === 'H' && sf.tags.includes('Silhouette fine') && !sf.tips.some((t) => /épaulettes/.test(t)), JSON.stringify(sf));
  check('Mensurations : buste long → la taille au-dessus proposée, col 36 minimum', zf.top === 'XS' && zf.topAlt === 'S' && zf.collar === 36 && M.sizesLabel(zf).startsWith('XS ou S'), JSON.stringify(zf));
  const corrige = { ...fin, inseam: 80, neck: 36 };
  check('Mensurations : entrejambe 80 → L32, plus de buste long ; cou 36 → col 37', M.sizesFor(corrige).l === 32 && M.sizesFor(corrige).collar === 37 && !M.silhouette(corrige).tags.includes('Buste long'), JSON.stringify(M.sizesFor(corrige)));
  check('Mensurations : volume conseillé à une silhouette fine', M.morphoBonus('chunky', fin).bonus > 0 && /volume/.test(M.morphoBonus('chunky', fin).why));
}
check('Mensurations : grand gabarit repéré', M.silhouette({ height: 190 }).tags.includes('Grand gabarit'));
check('Mensurations : longueur estimée d’après la taille', M.bodyValue({ height: 180 }, 'inseam')?.est === true && M.bodyValue(me, 'inseam')?.v === 81);
{
  const tee = { category: 'top', type: 'T-shirt', measures: { length: 70, chestW: 53, shoulders: 46 } };
  const vt = M.garmentFit(tee, me, {});
  check('Mesures : t-shirt à la bonne longueur', vt.find((v) => v.key === 'length')?.tone === 'good', JSON.stringify(vt));
  const shortTee = M.garmentFit({ ...tee, measures: { length: 62 } }, me, {});
  check('Mesures : t-shirt trop court repéré', ['warn', 'bad'].includes(shortTee.find((v) => v.key === 'length')?.tone) && /court/i.test(shortTee[0].text), JSON.stringify(shortTee));
  const jean = { category: 'bottom', type: 'Jean', fit: 'Droit', measures: { inseam: 86, waistW: 41 } };
  const vj = M.garmentFit(jean, me, {});
  check('Mesures : jean un peu long', /long/i.test(vj.find((v) => v.key === 'inseam')?.text || ''), JSON.stringify(vj));
  check('Mesures : pénalité modérée et bornée', M.fitPenalty(jean, me, {}) > 0 && M.fitPenalty(jean, me, {}) <= 0.28 && M.fitPenalty(tee, me, {}) === 0);
  check('Mesures : rien sans mensurations', M.garmentFit(tee, {}, {}).length === 0);
  check('Mesures : champs selon la pièce', M.garmentFields({ category: 'bottom' }).some((f) => f.id === 'inseam') && M.garmentFields({ category: 'shoes' }).length === 0);
}
check('Silhouette : les idées d’achat en tiennent compte', M.morphoBonus('tee', me).bonus > 0 && M.morphoBonus('woolcoat', { height: 165 }).bonus < 0);

// Vinted : recherche réglée et avis sur le prix
{
  const pull = { type: 'Pull', category: 'knit', query: 'pull écru & laine' };
  const u = new URL(B.vintedUrl(pull, {})).searchParams;
  check('Vinted : pièce, état et tri dans le lien', u.get('search_text') === 'pull écru & laine homme' && u.getAll('status_ids[]').join() === '6,1,2' && u.get('order') === 'price_low_to_high', String(u));
  check('Vinted : rayon femme', new URL(B.vintedUrl(pull, { department: 'femme' })).searchParams.get('search_text').endsWith(' femme'));
  check('Vinted : « homme » une seule fois', new URL(B.vintedUrl({ type: 'T-shirt', query: 't-shirt écru homme' }, {})).searchParams.get('search_text') === 't-shirt écru homme');
  const coat = B.usedPrice({ type: 'Manteau', category: 'outer' }).max;
  check('Vinted : un manteau peut coûter plus qu’un pull', coat > B.usedPrice(pull).max && +u.get('price_from') < +u.get('price_to'), `${coat}`);
  check('Vinted : jamais au-dessus du budget', B.usedPrice({ type: 'Manteau', category: 'outer' }, { budget: '20 € par pièce' }).max === 20);
  const v = (price) => B.usedPriceVerdict({ ...pull, price })?.text || '';
  check('Vinted : avis sur le prix', /^Très bon/.test(v(8)) && /^Bon/.test(v(24)) && /cher/.test(v(80)) && B.usedPriceVerdict(pull) === null, [v(8), v(24), v(80)].join(' | '));
}

// Marques : Vinted + 3
{
  const mine = [{ name: 'Pull Uniqlo', brand: 'Uniqlo', category: 'knit' }, { name: 'Polo', brand: 'Ralph Lauren', category: 'top' }, { name: 'Jean', brand: 'Zara', category: 'bottom' }];
  const links = B.shopLinks({ id: 'merino', query: 'pull mérinos', type: 'Pull col rond', category: 'knit' }, { items: mine, prefs: { likedStyles: ['Minimaliste'] } });
  check('Marques : Vinted puis exactement 3 marques', links.length === 4 && links[0].id === 'vinted' && new Set(links.map((l) => l.id)).size === 4, links.map((l) => l.label).join(', '));
  check('Marques : liens valides', links.every((l) => /^https:\/\//.test(l.url) && l.url.includes(encodeURIComponent('pull').slice(0, 4))));
  check('Marques : au moins une à découvrir', links.slice(1).some((l) => !/Tu en as/.test(l.why)), links.map((l) => l.why).join(', '));
  check('Marques : tes marques reconnues', B.ownedBrands(mine).uniqlo?.n === 1 && B.ownedBrands(mine).rl?.n === 1);
  const shoes = B.brandPicks({ id: 'derby', query: 'derbies cuir', type: 'Derbies', category: 'shoes' }, { items: [] });
  check('Marques : spécialistes pour les chaussures', shoes.length === 3 && shoes.every((p) => !['uniqlo', 'hm', 'levis', 'loom'].includes(p.id)), shoes.map((p) => p.label).join(', '));
  const tall = B.brandPicks({ id: 'chino', query: 'chino', type: 'Chino', category: 'bottom' }, { prefs: { body: { height: 192, inseam: 92 } } });
  check('Marques : grand gabarit → longueurs ou Tall', tall.some((p) => /Tall|Longueurs/.test(p.why)), tall.map((p) => p.label + ' ' + p.why).join(', '));
}

// Liens d'articles
{
  const u = L.linkInfo('Découvre ce produit : https://www.uniqlo.com/fr/fr/products/E491520-000/00?colorDisplayCode=03');
  check('Lien : extrait d’un texte partagé, Uniqlo reconnu', u?.site === 'Uniqlo' && u.brand === 'Uniqlo' && u.url.startsWith('https://www.uniqlo.com/') && u.title === '', JSON.stringify(u));
  const z = L.linkInfo('https://www.zara.com/fr/fr/pantalon-large-plisse-p01234567.html?v1=2');
  check('Lien : nom tiré de l’adresse', z?.site === 'Zara' && z.title === 'Pantalon large plisse', JSON.stringify(z));
  const v = L.linkInfo('https://www.vinted.fr/items/4567890123-pull-ralph-lauren-marine');
  check('Lien : Vinted, pas une marque', v?.site === 'Vinted' && v.brand === '' && /pull ralph lauren marine/i.test(v.title), JSON.stringify(v));
  check('Lien : refuse ce qui n’est pas un lien web', L.linkInfo('javascript:alert(1)') === null && L.linkInfo('pantalon gris') === null && L.linkInfo('') === null);
  check('Lien : site inconnu nommé d’après son adresse', L.linkInfo('www.exemple-boutique.fr/chemise-oxford-bleue')?.site === 'Exemple-boutique');
}

// Surchemise et blazer : sous un vrai manteau seulement
{
  const EN = await import(new URL('js/core/engine.js', here));
  const mk = (id, type, warmth, extra = {}) => ({ id, name: type + ' ' + id, category: 'outer', type, warmth, formality: 3, colors: [{ name: 'Marine' }], seasons: [], occasions: [], styles: ['Casual'], status: 'active', ...extra });
  check('Couches : surchemise fine → sous un manteau, épaisse → non', EN.canLayerUnder(mk('a', 'Surchemise', 2)) && !EN.canLayerUnder(mk('b', 'Surchemise', 4)) && EN.canLayerUnder(mk('c', 'Surchemise', 4, { underOk: true })) && !EN.canLayerUnder(mk('d', 'Surchemise', 2, { underOk: false })));
  check('Couches : seul un vrai manteau couvre une surchemise', EN.coversMid(mk('m', 'Manteau', 4)) && EN.coversMid(mk('p', 'Parka', 5)) && !EN.coversMid(mk('h', 'Blouson', 3)) && !EN.coversMid(mk('j', 'Veste en jean', 3)) && !EN.coversMid(mk('l', 'Doudoune légère', 3)) && !EN.coversMid(mk('k', 'Coupe-vent', 4)) && !EN.coversMid(null));
  const thick = { ...mk('thick', 'Surchemise', 4), name: 'Surchemise épaisse', seasons: ['automne', 'hiver'], occasions: ['casual', 'work'] };
  const thin = { ...mk('thin', 'Surchemise', 2), name: 'Surchemise fine', colors: [{ name: 'Kaki' }], seasons: ['automne', 'hiver'], occasions: ['casual', 'work'] };
  const harr = { ...mk('harr', 'Blouson', 3), name: 'Harrington', colors: [{ name: 'Beige' }], seasons: ['automne', 'hiver'], occasions: ['casual', 'work'] };
  const pool = [...items.filter((i) => i.category !== 'outer' || i.type === 'Manteau'), thick, thin, harr];
  let bad = 0, thickOut = 0, thinUnder = 0;
  for (const preset of ['cool', 'cold', 'rain', 'mild']) for (const occasion of ['casual', 'work']) for (let k = 0; k < 4; k++) {
    for (const o of recommend({ ...base, items: pool, date: `2026-12-${String(2 + k * 5).padStart(2, '0')}`, season: 'hiver', weather: manualWeather(preset), occasion }, { count: 3 })) {
      const mid = o.slots.knit, out = o.slots.outer;
      if (mid?.category === 'outer' && (!EN.coversMid(out) || mid.id === 'thick')) bad++;
      if (out?.id === 'thick') thickOut++;
      if (mid?.id === 'thin') thinUnder++;
    }
  }
  check('Couches : jamais une veste par-dessus une surchemise épaisse ni sous un blouson', bad === 0, `${bad} tenue(s)`);
  check('Couches : la surchemise épaisse sert de veste', thickOut > 0, `${thickOut}`);
  const alts = EN.alternativesFor({ ...base, items: pool, weather: manualWeather('cold'), occasion: 'casual' }, { slots: { top: items.find((i) => i.category === 'top'), bottom: items.find((i) => i.category === 'bottom'), outer: harr, shoes: items.find((i) => i.category === 'shoes') } }, 'knit');
  check('Couches : la surchemise épaisse n’est pas proposée comme pull', !alts.some((a) => a.item.id === 'thick'), alts.map((a) => a.item.name).join(', '));
}

// Vestes : la même au plus 2 fois sur 7 jours
{
  const EN = await import(new URL('js/core/engine.js', here));
  const { addDays } = await import(new URL('js/core/util.js', here));
  const extra = [
    { id: 'harr2', name: 'Harrington', category: 'outer', type: 'Blouson', warmth: 3, formality: 2, colors: [{ name: 'Beige' }], seasons: [], occasions: [], styles: ['Casual'], status: 'active' },
    { id: 'denim2', name: 'Veste en jean', category: 'outer', type: 'Veste en jean', warmth: 3, formality: 1, colors: [{ name: 'Noir' }], seasons: [], occasions: [], styles: ['Casual'], status: 'active' },
  ];
  const pool = [...items, ...extra];
  const outers = pool.filter((i) => i.category === 'outer').length;
  const hist = [];
  let date = '2026-10-05';
  for (let d = 0; d < 21; d++) {
    const o = recommend({ ...base, items: pool, date, season: 'automne', weather: manualWeather(d % 3 ? 'cool' : 'mild'), occasion: d % 7 >= 5 ? 'casual' : 'work', history: hist }, { count: 1 })[0];
    hist.push({ id: 'h' + d, date, status: 'worn', ids: o.ids });
    date = addDays(date, 1);
  }
  let worst = 0;
  for (let i = 0; i < hist.length; i++) {
    const win = hist.slice(Math.max(0, i - 6), i + 1);
    const cnt = {};
    for (const h of win) for (const id of h.ids) if (pool.find((p) => p.id === id)?.category === 'outer') cnt[id] = (cnt[id] || 0) + 1;
    worst = Math.max(worst, ...Object.values(cnt), 0);
  }
  check(`Vestes : jamais plus de 2 fois en 7 jours (${outers} vestes)`, worst <= 2, `max ${worst}`);
  const ww = EN.weekWearMap(hist, date, pool);
  check('Vestes : décompte de la semaine', Object.values(ww).every((n) => n <= 2) && Object.keys(ww).length >= 2, JSON.stringify(ww));
}

// Étoiles : la fréquence de port suit la note de chaque pièce
{
  const EN = await import(new URL('js/core/engine.js', here));
  const { addDays } = await import(new URL('js/core/util.js', here));
  check('Étoiles : repos plus court à 5 ★, plus long à 1 ★', EN.restOf({ rating: 5 }) < EN.restOf({ rating: 3 }) && EN.restOf({ rating: 3 }) < EN.restOf({ rating: 1 }) && EN.restOf({}) === 1);
  // trois t-shirts identiques sauf la note : sur 6 semaines, le 5 ★ sort le plus, le 1 ★ le moins
  const mkTee = (id, rating) => ({ id, name: 'T-shirt ' + id, category: 'top', type: 'T-shirt', colors: [{ name: 'Gris' }], styles: ['Casual'], seasons: [], occasions: [], status: 'active', rating });
  const pool = [...items.filter((i) => i.category !== 'top'), mkTee('t1', 1), mkTee('t3', 3), mkTee('t5', 5)];
  const hist = [];
  let date = '2026-09-01';
  for (let d = 0; d < 42; d++) {
    const o = recommend({ ...base, items: pool, date, season: 'automne', weather: manualWeather('mild'), occasion: 'casual', history: hist }, { count: 1 })[0];
    hist.push({ id: 's' + d, date, status: 'worn', ids: o.ids });
    date = addDays(date, 1);
  }
  const n = (id) => hist.filter((h) => h.ids.includes(id)).length;
  check(`Étoiles : 5 ★ > 3 ★ > 1 ★ en ports (${n('t5')} / ${n('t3')} / ${n('t1')})`, n('t5') > n('t3') && n('t3') > n('t1'), `${n('t5')} / ${n('t3')} / ${n('t1')}`);
  const gap = EN.freqGapMap(hist, date, pool, 'automne');
  check('Étoiles : les écarts à la part visée s’équilibrent', typeof gap.t5 === 'number' && Math.abs(gap.t1 + gap.t3 + gap.t5) < 1e-6, JSON.stringify(gap));
  const over = EN.starPull(mkTee('x', 3), { freqGap: { x: 3 } });
  const under = EN.starPull(mkTee('x', 3), { freqGap: { x: -3 } });
  check('Étoiles : trop portée → freinée, pas assez → petit coup de pouce', over < -0.5 && under > 0 && under < 0.2, `${over} / ${under}`);
}

// Occasions : chaque occasion a son caractère
{
  const EN = await import(new URL('js/core/engine.js', here));
  const by = (id) => items.find((i) => i.id === 'demo-' + id);
  check('Occasions : sweat pour les cours, pas au bureau', EN.occAffinity(by('sweat'), 'school') > 0.3 && EN.occAffinity(by('sweat'), 'work') < 0);
  check('Occasions : chemise au bureau, pas pour les cours', EN.occAffinity(by('oxford'), 'work') > 0.3 && EN.occAffinity(by('oxford'), 'school') < 0);
  check('Occasions : derbies en réunion, pas le week-end', EN.occAffinity(by('derbies'), 'meeting') > 0.5 && EN.occAffinity(by('derbies'), 'casual') < 0);
  check('Occasions : hoodie jamais en rendez-vous', EN.occAffinity(by('hoodie'), 'date') < -0.5);
  const pick = (occasion, w = 'cool', prefs = {}) => recommend({ ...base, prefs, weather: manualWeather(w), occasion }, { count: 1 })[0];
  const casual = pick('casual'), work = pick('work', 'cool', { answers: { workDress: 'casual' } }), evening = pick('evening'), meeting = pick('meeting');
  const key = (o) => o.ids.slice().sort().join(',');
  check('Occasions : Décontracté, Bureau, Soirée et Réunion donnent des tenues différentes', new Set([key(casual), key(work), key(evening), key(meeting)]).size === 4, [casual, work, evening, meeting].map((o) => o.items.map((i) => i.name).join(' + ')).join(' | '));
  // à étoiles égales, les cours appellent un sweat et des baskets
  const flat = items.map((i) => ({ ...i, rating: 3 }));
  const school = recommend({ ...base, items: flat, weather: manualWeather('cool'), occasion: 'school' }, { count: 1 })[0];
  check('Occasions : pour les cours, sweat ou hoodie et baskets', school.items.some((i) => ['Sweat', 'Hoodie'].includes(i.type)) && school.slots.shoes && !['Derbies', 'Chelsea boots'].includes(school.slots.shoes.type), school.items.map((i) => i.name).join(' + '));
  const collar = (o) => o.items.some((i) => ['Chemise', 'Polo', 'Pull', 'Pull col roulé', 'Cardigan'].includes(i.type));
  check('Occasions : au bureau (code décontracté), un col ou un pull fin', collar(work), work.items.map((i) => i.name).join(' + '));
  check('Occasions : pas de sweat à capuche au bureau', !work.items.some((i) => i.type === 'Hoodie'));
  const darkShare = (o) => o.items.filter((i) => ['Noir', 'Anthracite', 'Marine', 'Denim', 'Gris foncé', 'Chocolat'].includes(i.colors?.[0]?.name)).length / o.items.length;
  check('Occasions : la soirée est plus sombre que le décontracté', darkShare(evening) >= darkShare(casual), `${darkShare(evening)} / ${darkShare(casual)}`);
}

// Comment porter la tenue
{
  const mk = (category, type, name, c = 'Blanc') => ({ id: name, category, type, name, colors: [{ name: c }] });
  const shirt = mk('top', 'Chemise', 'Oxford bleu ciel', 'Bleu clair');
  const crew = mk('knit', 'Pull', 'Pull maille soufflée', 'Écru');
  const zip = mk('knit', 'Pull', 'Pull demi-zip marine', 'Marine');
  const pleated = mk('bottom', 'Pantalon large', 'Pantalon large plissé gris', 'Gris');
  const jean = mk('bottom', 'Jean', 'Jean clair', 'Denim');
  const derby = mk('shoes', 'Derbies', 'Derbies noires', 'Noir');
  const kicks = mk('shoes', 'Baskets', 'Killshot', 'Blanc');
  const t1 = WEAR.wearTips({ slots: { top: shirt, knit: crew, bottom: pleated, shoes: derby }, accessories: [] }, {}, 8);
  const txt1 = t1.map((t) => t.text).join(' | ');
  check('Porter : col de chemise sorti sur un pull col rond', /col de la chemise par-dessus/.test(txt1), txt1);
  check('Porter : chemise rentrée dans un pantalon à pinces', /Chemise rentrée/.test(txt1) && /à la taille/.test(txt1), txt1);
  check('Porter : ceinture assortie aux derbies', /cuir noir/.test(txt1), txt1);
  const t2 = WEAR.wearTips({ slots: { top: shirt, knit: zip, bottom: jean, shoes: kicks }, accessories: [] }, {}, 8).map((t) => t.text).join(' | ');
  check('Porter : demi-zip ouvert, col sorti dans l’ouverture', /zip à mi-hauteur/.test(t2), t2);
  check('Porter : chemise qui dépasse un peu sous le pull sur un jean', /dépasser de 1 à 2 cm/.test(t2), t2);
  const t3 = WEAR.wearTips({ slots: { top: mk('top', 'T-shirt', 'T-shirt blanc'), knit: crew, bottom: jean, shoes: kicks }, accessories: [] }, {}, 8).map((t) => t.text).join(' | ');
  check('Porter : liseré de t-shirt blanc au col', /liseré/.test(t3), t3);
  check('Porter : au plus 4 conseils par défaut', WEAR.wearTips({ slots: { top: shirt, knit: crew, bottom: pleated, shoes: derby, outer: mk('outer', 'Manteau', 'Manteau') }, accessories: [] }, { known: true, t: 3 }).length <= 4);
}

// Pantalon un peu long + chaussures basses : il traîne par terre
{
  const H = await import(new URL('js/core/hem.js', here));
  const jw = { id: 'jw', name: 'Jean anthracite Uniqlo JW Anderson', category: 'bottom', type: 'Jean', fit: 'Oversize', colors: [{ name: 'Anthracite' }], warmth: 3, formality: 2, seasons: [], occasions: [], styles: ['Casual'], status: 'active', notes: 'Un peu long donc à ne pas associer avec une paire de chaussures basses.' };
  const ks = { id: 'ks', name: 'Nike Killshot 2 blanches', category: 'shoes', type: 'Baskets', colors: [{ name: 'Blanc' }], formality: 2, seasons: [], occasions: [], styles: ['Casual'], status: 'active', ref: 'Nike killshot 2 blanche avec le logo Nike bleu marine' };
  const nb = { id: 'nb', name: 'New Balance 2002R', category: 'shoes', type: 'Baskets', colors: [{ name: 'Gris' }], formality: 2, seasons: [], occasions: [], styles: ['Casual'], status: 'active', ref: 'New Balance 2002R Protection Pack Rain Cloud' };
  check('Ourlet : le jean « un peu long » (notes) et la Killshot basse sont reconnus', H.hemLong(jw) && H.lowShoe(ks) && !H.lowShoe(nb) && H.dragsOnFloor(jw, ks) && !H.dragsOnFloor(jw, nb));
  check('Ourlet : les réglages de la fiche l’emportent', !H.hemLong({ ...jw, hemLong: false }) && !H.lowShoe({ ...ks, lowProfile: false }) && H.lowShoe({ ...nb, lowProfile: true }));
  check('Ourlet : « pas trop long » n’est pas long', !H.hemLong({ ...jw, notes: 'Pas trop long, parfait.' }));
  check('Ourlet : trop long d’après ses mesures', H.hemLong({ ...jw, notes: '', fit: 'Droite', measures: { inseam: 86 } }, { body: { inseam: 80 } }) && !H.hemLong({ ...jw, notes: '', fit: 'Droite', measures: { inseam: 81 } }, { body: { inseam: 80 } }));
  const pool = [...items.filter((i) => i.category !== 'bottom' && i.category !== 'shoes'), jw, ks, nb];
  let bad = 0, n = 0;
  for (const [i, date] of ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07'].entries())
    for (const o of recommend({ ...base, items: pool, date, weather: manualWeather(i % 2 ? 'cool' : 'mild'), occasion: 'casual' }, { count: 3 })) {
      n++;
      if (o.slots.bottom?.id === 'jw' && o.slots.shoes?.id === 'ks') bad++;
    }
  check('Ourlet : le jean un peu long n’est jamais proposé avec les Killshot', n > 0 && bad === 0, `${bad}/${n}`);
  const only = [...pool.filter((i) => i.id !== 'nb')];
  const o = recommend({ ...base, items: only, weather: manualWeather('mild'), occasion: 'casual' }, { count: 1 })[0];
  const tip = (o.wear || []).map((t) => t.text).join(' | ');
  check('Ourlet : sans autre paire, conseil de revers en premier', o.slots.shoes?.id === 'ks' && o.wear?.[0]?.key === 'drag' && /revers de 3 à 4 cm/.test(tip), tip);
  const r = R.rateOutfit({ ...base, items: only, weather: manualWeather('mild'), occasion: 'casual' }, o.slots);
  check('Ourlet : la note le signale', r?.better?.some((b) => /traîne par terre/.test(b)), JSON.stringify(r?.better));
}

// Lessive des blancs : chaque vêtement blanc une fois par semaine
{
  const EN = await import(new URL('js/core/engine.js', here));
  const { addDays } = await import(new URL('js/core/util.js', here));
  const tee = (id, name, c = 'Blanc') => ({ id, name, category: 'top', type: 'T-shirt', colors: [{ name: c }], warmth: 1, formality: 1, seasons: [], occasions: [], styles: ['Casual', 'Minimaliste'], status: 'active' });
  check('Blancs : t-shirt blanc oui, baskets blanches et écru non', EN.isWhiteWash(tee('a', 'T-shirt blanc')) && !EN.isWhiteWash({ ...tee('b', 'Killshot'), category: 'shoes', type: 'Baskets' }) && !EN.isWhiteWash(tee('c', 'T-shirt écru', 'Écru')) && EN.isWhiteWash({ ...tee('d', 'Sans nom'), colors: [{ hex: '#ffffff' }] }));
  const whites = [tee('w1', 'T-shirt blanc Uniqlo'), tee('w2', 'T-shirt blanc Uniqlo 2'), tee('w3', 'T-shirt blanc Jules'), tee('w4', 'T-shirt blanc Zara')];
  const pool = [...items.filter((i) => i.category !== 'top'), ...whites, tee('n1', 'T-shirt marine', 'Marine'), tee('g1', 'T-shirt gris', 'Gris')];
  const hist = [];
  let date = '2026-06-01';
  for (let d = 0; d < 28; d++) {
    const o = recommend({ ...base, items: pool, date, season: 'été', weather: manualWeather('hot'), occasion: 'casual', history: hist }, { count: 1 })[0];
    hist.push({ id: 'h' + d, date, status: 'worn', ids: o.ids });
    date = addDays(date, 1);
  }
  let worst = 0, whiteDays = 0;
  for (let i = 0; i < hist.length; i++) {
    if (hist[i].ids.some((id) => /^w/.test(id))) whiteDays++;
    const win = hist.slice(Math.max(0, i - 6), i + 1);
    for (const w of whites) worst = Math.max(worst, win.filter((h) => h.ids.includes(w.id)).length);
  }
  check('Blancs : chaque t-shirt blanc au plus une fois sur 7 jours', worst <= 1, `max ${worst}`);
  check('Blancs : avec 4 t-shirts blancs, du blanc revient plusieurs fois par semaine', whiteDays >= 8, `${whiteDays} jours sur 28`);
  const lb = EN.laundryBlocks([{ date: '2026-06-03', status: 'worn', ids: ['w1', 'n1'] }], '2026-06-09', pool);
  check('Blancs : au lavage 6 jours, de retour le 7e', lb.has('w1') && !lb.has('n1') && !EN.laundryBlocks([{ date: '2026-06-03', status: 'worn', ids: ['w1'] }], '2026-06-10', pool).has('w1'));
  const onlyWhite = [...items.filter((i) => i.category !== 'top' && i.category !== 'knit'), whites[0]];
  const o = recommend({ ...base, items: onlyWhite, date: '2026-06-05', season: 'été', weather: manualWeather('hot'), occasion: 'casual', history: [{ id: 'x', date: '2026-06-02', status: 'worn', ids: ['w1'] }] }, { count: 1 })[0];
  check('Blancs : seul haut possible, il est repris sans rien dire', o?.slots.top?.id === 'w1' && !(o.reasons || []).some((r) => /lavage|lessive/i.test(r.text)));
}

// Références : quantités, t-shirts et Gazelle basse
{
  const H = await import(new URL('js/core/hem.js', here));
  const parts = splitRefs('2 t-shirts blancs Uniqlo et 1 t-shirt blanc Jules');
  const made = parts.map(parseRef).filter((r) => r?.ok).map((r) => r.item);
  check('Référence : « 2 t-shirts blancs Uniqlo et 1 t-shirt blanc Jules » donne 3 fiches', made.length === 3 && made.every((i) => i.type === 'T-shirt' && i.colors[0].name === 'Blanc') && made.filter((i) => i.brand === 'Uniqlo').length === 2 && made[2].brand === 'Jules', JSON.stringify(made.map((i) => i.name)));
  check('Référence : les virgules et « Killshot blanche et bleu marine » ne sont pas coupés', splitRefs('New Balance 2002R grise, Nike Killshot 2 blanche et bleu marine').length === 2);
  check('Référence : accord au féminin', parseRef('chemise blanche').item.name === 'Chemise blanche');
  check('Ourlet : la Gazelle a une semelle basse', H.lowShoe({ category: 'shoes', type: 'Baskets', ref: 'adidas gazelle grise avec lacet blanc' }));
}

// Toujours un haut, même sous un pull
{
  const at = (t) => ({ ...manualWeather('cool'), dressTemp: t });
  const S = [['2026-12-25', 'hiver'], ['2027-04-10', 'printemps'], ['2026-07-15', 'été'], ['2026-10-15', 'automne']];
  const all = S.flatMap(([date, season]) => [-3, 6, 14, 22, 30].flatMap((t) => ['casual', 'work', 'home', 'evening'].flatMap((occasion) => recommend({ ...base, date, season, weather: at(t), occasion }, { count: 3 }))));
  const bare = all.filter((o) => !o.slots.top && !o.slots.dress);
  check('Haut : un t-shirt, un polo ou une chemise dans chaque tenue, en toute saison', all.length > 150 && !bare.length, `${bare.length} sur ${all.length}`);
  const oneTee = items.filter((i) => i.category !== 'top' || i.id === 'demo-tee-white').filter((i) => i.category !== 'dress');
  const worn = [{ id: 'h', date: '2026-12-24', status: 'worn', ids: ['demo-tee-white'] }];
  const again = recommend({ ...base, date: '2026-12-25', season: 'hiver', items: oneTee, history: worn, weather: at(6), occasion: 'casual' }, { count: 1 })[0];
  check('Haut : un seul t-shirt dans le dressing, il revient plutôt que de laisser le pull seul', again?.slots.top?.id === 'demo-tee-white');
  const none = recommend({ ...base, date: '2026-12-25', season: 'hiver', items: oneTee.filter((i) => i.category !== 'top'), weather: at(6), occasion: 'casual' }, { count: 1 });
  check('Haut : sans aucun haut dans le dressing, une tenue est quand même proposée', none.length === 1);
  const sl = { ...again.slots, top: null };
  const rate = (x) => R.rateOutfit({ date: '2026-12-25', season: 'hiver', weather: at(6), occasion: 'casual', prefs: {}, ...x }, sl);
  check('Haut : un pull seul est signalé dans une tenue proposée, pas dans une tenue déjà portée', rate({ proposal: true }).better.some((b) => b.startsWith('Il manque un t-shirt')) && !rate({}).better.some((b) => b.startsWith('Il manque un t-shirt')));
}

// Au col du pull : le clair dessous, le foncé dessus
{
  const S = await import(new URL('js/core/style.js', here));
  const { colorByName: C } = await import(new URL('js/core/colors.js', here));
  const { wardrobeGaps: WG } = await import(new URL('js/core/shopping.js', here));
  const { missingPodium: MP } = await import(new URL('js/core/podium.js', here));
  const { ideaCandidates: IC } = await import(new URL('js/core/ideas.js', here));
  const v = (a, b) => S.layerMatch(C(a), C(b)).v;
  check('Col : blanc et gris clair sous du marine, oui', v('Blanc', 'Marine') >= 0.3 && v('Gris clair', 'Marine') >= 0.3);
  check('Col : anthracite sous du marine, non', v('Anthracite', 'Marine') <= -1);
  check('Col : noir sous un pull gris ou écru, non', v('Noir', 'Gris') < -0.4 && v('Noir', 'Écru') < -0.4);
  check('Col : ton sur ton et couleur franche (bordeaux, olive) sous du marine, sans reproche', v('Marine', 'Marine') === 0 && v('Bordeaux', 'Marine') === 0 && v('Olive', 'Marine') === 0);
  const mk = (id, category, type, color, fit = 'Droite') => ({ id, name: `${type} ${color}`, type, category, colors: [{ ...C(color) }], fit, warmth: category === 'knit' ? 3 : category === 'top' ? 1 : 2, formality: 2, rating: 3, seasons: [], occasions: ['casual', 'work'], styles: ['Casual'], pattern: 'Uni', status: 'active' });
  const wear = [mk('k1', 'knit', 'Sweat', 'Marine'), mk('o1', 'outer', 'Surchemise', 'Marine'), mk('b1', 'bottom', 'Jean', 'Denim', 'Ample'), mk('s1', 'shoes', 'Baskets', 'Blanc'), mk('dark', 'top', 'T-shirt', 'Anthracite')];
  const cold = { ...manualWeather('cool'), dressTemp: 9 };
  const ctx = { ...base, date: '2026-12-25', season: 'hiver', weather: cold, occasion: 'casual' };
  const got = recommend({ ...ctx, items: [...wear, mk('lt', 'top', 'T-shirt', 'Gris clair')] }, { count: 1 })[0];
  check('Col : le t-shirt clair passe devant l’anthracite sous un sweat marine', got?.slots.top?.id === 'lt', got?.slots.top?.name);
  const sl = (t) => ({ outer: wear[1], knit: wear[0], top: t, bottom: wear[2], shoes: wear[3] });
  const bad = R.rateOutfit({ ...ctx, prefs: {}, proposal: true }, sl(wear[4])), ok = R.rateOutfit({ ...ctx, prefs: {}, proposal: true }, sl(mk('w', 'top', 'T-shirt', 'Blanc')));
  check('Col : la note baisse et dit pourquoi', bad.note <= ok.note - 1.5 && bad.better.some((b) => /se confondent au col/.test(b)), `${bad.note} / ${ok.note}`);
  // achats : la couleur qui manque, doublons permis pour les t-shirts seulement
  const three = [mk('k1', 'knit', 'Sweat', 'Marine'), mk('k2', 'knit', 'Pull', 'Anthracite'), mk('k3', 'knit', 'Pull', 'Kaki')];
  const w1 = [...three, ...wear.slice(1), mk('w', 'top', 'T-shirt', 'Blanc')];
  const g = WG(w1, {}).find((x) => x.kind === 'tee');
  check('Achats : un seul t-shirt clair pour trois pulls → un gris clair, ou un deuxième blanc', g?.colors[0] === 'Gris clair' && g.colors.includes('Blanc'), JSON.stringify(g?.colors));
  const pod = MP(w1, {}, {}).find((x) => x.kind === 'tee');
  check('Achats : le t-shirt gris clair est au podium, avec sa raison', pod?.colors[0] === 'Gris clair' && /t-shirt clair dessous/.test(pod.why), pod && `${pod.rank} ${pod.title} ${pod.why}`);
  const full = [...w1, mk('w2', 'top', 'T-shirt', 'Blanc'), mk('g1', 'top', 'T-shirt', 'Gris clair')];
  check('Achats : trois t-shirts clairs suffisent', !WG(full, {}).some((x) => x.kind === 'tee'));
  const has = (list, key, color) => IC(list, {}, {}).find((c) => c.kind === key)?.scored.find((x) => x.c === color);
  check('Achats : un t-shirt peut être proposé en double, pas un sweat', !!has(w1, 'tee', 'Blanc') && !has(w1, 'sweat', 'Marine'));
  const grey = has([...w1, mk('p', 'bottom', 'Pantalon', 'Gris', 'Droite')], 'wide', 'Gris'), same = has([...w1, mk('p', 'bottom', 'Pantalon large', 'Gris', 'Ample')], 'wide', 'Gris');
  check('Achats : un pantalon de la même couleur seulement dans une autre coupe', /autre|coupe large/.test(grey?.s.twin || '') && !same, grey?.s.twin);
  check('Achats : pas de deuxième veste marine du même genre', !has(w1, 'overshirt', 'Marine') && !has(w1, 'chore', 'Marine'));
}

// Pull ou sweat d'office par temps froid
{
  const EN = await import(new URL('js/core/engine.js', here));
  const at = (t) => ({ ...manualWeather('cool'), dressTemp: t });
  const need = (t, x = {}) => EN.needsKnit(EN.weatherPlan(at(t), {}), { date: '2026-12-25', season: 'hiver', ...x });
  check('Pull d’office : jusqu’à 15° en hiver, 12° le reste de l’année', need(15) && !need(16) && need(12, { season: 'automne' }) && !need(13, { season: 'automne' }));
  check('Pull d’office : jamais pour le sport ni une cérémonie', !need(5, { occasion: 'sport' }) && !need(5, { occasion: 'event' }));
  check('Pull d’office : seuil plus bas si tu préfères peu de couches', !EN.needsKnit(EN.weatherPlan(at(11), {}), { season: 'hiver', prefs: { answers: { layers: 'min' } } }));
  const winter = { ...base, date: '2026-12-25', season: 'hiver' };
  const all = ['casual', 'work', 'date', 'school'].flatMap((occasion) => [3, 8, 11, 14].flatMap((t) => recommend({ ...winter, weather: at(t), occasion }, { count: 3 })));
  check('Pull d’office : toutes les tenues d’hiver proposées ont un pull ou un sweat', all.length > 20 && all.every((o) => o.slots.knit?.category === 'knit'), all.filter((o) => o.slots.knit?.category !== 'knit').length + ' sans');
  const three = recommend({ ...winter, weather: at(8), occasion: 'casual' }, { count: 3 });
  check('Pull d’office : les autres idées changent de pull', new Set(three.map((o) => o.slots.knit.id)).size >= 2, three.map((o) => o.slots.knit.name).join(', '));
  const bare = recommend({ ...winter, items: items.filter((i) => i.category !== 'knit'), weather: at(8), occasion: 'casual' }, { count: 1 });
  check('Pull d’office : sans aucun pull, une tenue est quand même proposée', bare.length === 1);
  const o = three[0];
  const rate = (slots, x = {}) => R.rateOutfit({ ...winter, weather: at(11), occasion: 'casual', prefs: {}, ...x }, slots);
  const shirt = { ...o.slots, knit: null, top: items.find((i) => i.category === 'top' && i.type === 'Chemise') || o.slots.top, outer: items.find((i) => i.id === 'demo-coat') };
  check('Pull d’office : une tenue proposée sans pull est moins bien notée, pas une tenue déjà portée', rate(shirt, { proposal: true }).note < rate(shirt).note && rate(shirt, { proposal: true }).better.some((x) => x.startsWith('Sans pull')) && !rate(shirt).better.some((x) => x.startsWith('Sans pull')), `${rate(shirt, { proposal: true }).note} ${rate(shirt).note}`);
}

// Achats : ce que tu as déjà ne revient plus, et une paire pour la pluie
{
  const PD = await import(new URL('js/core/podium.js', here));
  const now = new Date('2026-12-25');
  const mine = items.filter((i) => i.category !== 'knit' && i.category !== 'shoes');
  const piece = (name, type, category, color, hex, x = {}) => ({ id: name, name, type, category, colors: [{ name: color, hex }], pattern: 'Uni', status: 'active', ...x });
  const sneak = [piece('Baskets grises', 'Baskets', 'shoes', 'Gris', '#8a8a8a'), piece('Baskets blanches', 'Baskets', 'shoes', 'Blanc', '#ffffff')];
  const ecru = piece('Pull écru Uniqlo', 'Pull', 'knit', 'Écru', '#ece6d5');
  const colorsOf = (list, k) => I.ideaCandidates(list, {}, { now }).find((c) => c.kind === k)?.scored.map((s) => s.c) || [];
  check('Achats : sans pull écru, un pull écru reste possible', colorsOf([...mine, ...sneak], 'merino').includes('Écru'));
  check('Achats : avec un pull écru, plus aucun pull ni sweat écru proposé', ['merino', 'chunky', 'halfzip', 'sweat', 'cardigan', 'hoodie'].every((k) => !colorsOf([...mine, ...sneak, ecru], k).includes('Écru')));
  check('Achats : plus aucune tendance en pull écru non plus', !I.trendIdeas([...mine, ...sneak, ecru], {}, { now, count: 20 }).some((t) => t.category === 'knit' && t.colors.includes('Écru')));
  const pulls = ['Marine', 'Noir', 'Bordeaux'].map((c, n) => piece('Pull ' + c, 'Pull', 'knit', c, ['#1f2a44', '#111111', '#6d1f2f'][n]));
  const noteOf = (list, k) => PD.missingPodium(list, {}, { now, count: 60 }).find((e) => e.kind === k)?.note ?? 0;
  check('Achats : plus tu as de pulls, moins un nouveau manque', noteOf([...mine, ...sneak, ecru, ...pulls], 'merino') < noteOf([...mine, ...sneak], 'merino'));
  const wet = PD.missingPodium([...mine, ...sneak, ecru, ...pulls], {}, { now });
  check('Achats : aucune paire pour la pluie → des boots sur le podium', wet.slice(0, 3).some((e) => e.kind === 'workboots' && /pluie/.test(e.why)), wet.slice(0, 3).map((e) => e.title).join(', '));
  const dry = PD.missingPodium([...mine, ...sneak, piece('Boots en cuir', 'Boots', 'shoes', 'Marron', '#6b4a2f')], {}, { now });
  check('Achats : avec des boots en cuir, plus d’alerte pluie', !dry.some((e) => /ne tient pas? la pluie|ne tient la pluie/.test(e.why)));
}

// Météo des prochains jours
{
  const D = ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'];
  const a = (v) => D.map(() => v);
  const raw = { current: { temperature_2m: 9, weather_code: 3, wind_speed_10m: 60 }, hourly: {}, daily: { time: D, weather_code: a(3), temperature_2m_max: a(8), temperature_2m_min: a(2), apparent_temperature_max: a(6), apparent_temperature_min: a(-1), precipitation_probability_max: a(10), precipitation_sum: a(0), wind_speed_10m_max: a(12) } };
  const w = summarize(raw, new Date('2026-12-25T09:00:00'));
  check('Semaine : météo des 7 prochains jours, sans aujourd’hui', w.days.length === 7 && w.days[0].date === '2026-12-26' && w.days[6].date === '2027-01-01' && w.days.every((x) => Number.isFinite(x.dressTemp)));
  check('Semaine : le vent du moment ne compte pas pour les jours suivants', w.days[2].wind === 12, w.days[2].wind);
  check('Semaine : un seul jour de météo (jour passé) reste accepté', !summarize({ daily: { time: ['2026-12-20'], weather_code: [3], temperature_2m_max: [8], temperature_2m_min: [2] } }, new Date('2026-12-20T12:00:00')).days);
}

// Podium des pièces qui manquent
{
  const PD = await import(new URL('js/core/podium.js', here));
  const IDS = await import(new URL('js/core/ideas.js', here));
  const now = new Date('2026-12-10');
  const pod = PD.missingPodium(items, {}, { now });
  check('Podium : au moins 3 pièces classées, notes sur 10 décroissantes', pod.length >= 3 && pod.every((e, i) => i === 0 || e.note <= pod[i - 1].note + 0.5) && pod.every((e) => e.note >= 1 && e.note <= 10), pod.map((e) => e.title + ' ' + e.note).join(', '));
  check('Podium : variété (pas trois pièces de la même catégorie en tête)', new Set(pod.slice(0, 3).map((e) => e.category)).size >= 2, pod.slice(0, 3).map((e) => e.category).join(','));
  const first = pod[0].kind;
  const out = PD.missingPodium(items, { podium: PD.ratePodium({}, first, 1) }, { now });
  check('Podium : 1 étoile retire la pièce du podium', !out.some((e) => e.kind === first));
  check('Podium : 1 étoile la retire aussi des idées', !IDS.ideaCandidates(items, { podium: PD.ratePodium({}, first, 1) }, { now }).some((c) => c.kind === first));
  const low = pod[pod.length - 1].kind;
  const up = PD.missingPodium(items, { podium: PD.ratePodium({}, low, 5) }, { now });
  const rankOf = (list, k) => list.findIndex((e) => e.kind === k);
  check('Podium : 5 étoiles fait remonter la pièce', rankOf(up, low) >= 0 && rankOf(up, low) < pod.length - 1, `${rankOf(up, low)}`);
  check('Podium : effacer une note', !('x' in PD.ratePodium({ podium: { ratings: { x: 3 } } }, 'x', 0).ratings));
}

// Thèmes de l'app : Liquid Glass, clair et sombre
{
  const fs = await import('node:fs');
  const TH = await import(new URL('js/core/themes.js', here));
  check('Thème : trois choix (automatique, clair, sombre)', TH.THEMES.map((t) => t.id).join() === 'auto,clair,sombre');
  check('Thème : automatique suit l’iPhone', TH.modeFor('auto', true) === 'dark' && TH.modeFor('auto', false) === 'light');
  check('Thème : un choix à la main ne bouge plus', TH.modeFor('clair', true) === 'light' && TH.modeFor('sombre', false) === 'dark');
  check('Thème : un ancien thème d’une sauvegarde suit l’iPhone', ['classique', 'liquid-glass', 'sauge', undefined].every((id) => TH.themeById(id).id === 'auto' && TH.modeFor(id, true) === 'dark'));
  check('Thème : réglage par défaut automatique', (await import(new URL('js/core/store.js', here))).DEFAULT_SETTINGS.theme === 'auto');

  // applyTheme pose le mode, la couleur de la barre d'état, et prévient l'app une seule fois
  const metas = [{ v: '', setAttribute(_, v) { this.v = v; } }];
  const doc = { documentElement: { dataset: { mode: 'light' } }, querySelectorAll: () => metas };
  const heard = [];
  const off = TH.onMode((m) => heard.push(m));
  TH.applyTheme('sombre', doc);
  TH.applyTheme('sombre', doc);
  check('Thème : le passage au sombre est annoncé une fois', doc.documentElement.dataset.mode === 'dark' && heard.join() === 'dark' && metas[0].v === TH.TOP_COLOR.dark && TH.isDark(doc));
  off();
  TH.applyTheme('clair', doc);
  check('Thème : plus rien après désabonnement', heard.length === 1 && !TH.isDark(doc));

  // lisibilité : les textes et les boutons, sur la page, une carte et une feuille, dans les deux modes
  const css = fs.readFileSync(new URL('css/app.css', here), 'utf8');
  const html = fs.readFileSync(new URL('index.html', here), 'utf8');
  const block = (sel) => {
    const at = css.indexOf(sel);
    const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('\n}', at));
    return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  };
  const light = block(":root, [data-look='light']"), dark = { ...light, ...block(":root[data-mode='dark'], [data-look='dark']") };
  const rgba = (v) => (v.startsWith('#') ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)).concat(1) : v.match(/[\d.]+/g).map(Number));
  const over = (top, base) => { const t = rgba(top), b = Array.isArray(base) ? base : rgba(base); return [0, 1, 2].map((i) => t[i] * (t[3] ?? 1) + b[i] * (1 - (t[3] ?? 1))); };
  const lum = (c) => { const v = c.map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bad = [];
  for (const [mode, v] of [['clair', light], ['sombre', dark]]) {
    const page = over(v['--bg-low'], v['--bg']), top = over(v['--bg'], v['--bg']);
    const grounds = { page, haut: top, carte: over(v['--card'], page), feuille: over(v['--pane'], page) };
    for (const [name, g] of Object.entries(grounds)) {
      const need = { '--ink': 12, '--ink-2': 4.5, '--accent': 4, '--good': 4, '--warn': 4, '--bad': 4 };
      for (const [k, min] of Object.entries(need)) { const r = ratio(over(v[k], g), g); if (r < min) bad.push(`${mode} ${k} sur ${name} ${r.toFixed(1)}`); }
      // bulle choisie : texte bleu sur verre teinté
      const tint = over(mode === 'clair' ? 'rgba(10, 111, 224, 0.2)' : 'rgba(59, 157, 255, 0.32)', g);
      const r = ratio(over(v['--accent-deep'], tint), tint); if (r < 4.5) bad.push(`${mode} bulle choisie sur ${name} ${r.toFixed(1)}`);
    }
    const blue = v['--drop-blue-fill'].match(/#[0-9a-f]{6}/g).map((c) => ratio([255, 255, 255], over(c, c)));
    if (blue[0] < 3 || Math.max(...blue) < 4.5) bad.push(`${mode} bouton bleu ${blue.map((x) => x.toFixed(1))}`);
  }
  check('Thème : textes, accent et boutons lisibles en clair et en sombre', !bad.length, bad.join(', '));
  check('Thème : la barre d’état prend la couleur du haut de la page', light['--bg'] === TH.TOP_COLOR.light && dark['--bg'] === TH.TOP_COLOR.dark && html.includes(TH.TOP_COLOR.light) && html.includes(TH.TOP_COLOR.dark));
  check('Thème : clair ou sombre posé avant la feuille de style', html.indexOf('js/mode.js') > 0 && html.indexOf('js/mode.js') < html.indexOf('css/app.css'));
  check('Thème : aucune règle ne court-circuite le choix (prefers-color-scheme)', !css.includes('prefers-color-scheme') && !css.includes('data-theme'));

  // js/mode.js, tel que le navigateur l'exécute
  const boot = (saved, dark) => {
    const document = { documentElement: { dataset: {} } };
    const matchMedia = () => ({ matches: dark });
    new Function('document', 'localStorage', 'window', 'matchMedia', fs.readFileSync(new URL('js/mode.js', here), 'utf8'))(document, { getItem: () => saved }, { matchMedia }, matchMedia);
    return document.documentElement.dataset.mode;
  };
  check('Thème : même résultat au démarrage', [['auto', true], ['auto', false], ['clair', true], ['sombre', false], [null, true], ['sauge', false]].every(([t, d]) => boot(t, d) === TH.modeFor(t, d)));

  // la goutte de la barre d'onglets
  const { spring, dropShape } = await import(new URL('js/ui/tabbar.js', here));
  const { bendAt } = await import(new URL('js/ui/lens.js', here));
  let x = 0, v = 0, far = 0;
  for (let i = 0; i < 240; i++) { [x, v] = spring(x, v, 270, 1 / 120, 230, 25); far = Math.max(far, x); }
  check('Bulle : arrive sur l’onglet, avec un léger rebond', Math.abs(x - 270) < 0.5 && far > 270 && far < 270 * 1.08, `${x.toFixed(2)} / ${far.toFixed(1)}`);
  const rest = dropShape(0, 0), fast = dropShape(900, 1);
  check('Bulle : au repos à sa taille, étirée quand elle file', rest.sx === 1 && rest.sy === 1 && rest.zoom === 1 && fast.sx > fast.sy && fast.zoom > 1);
  check('Lentille : droite au centre, courbée au bord', bendAt(26) === 0 && bendAt(40) === 0 && bendAt(0) === 1 && bendAt(4) > bendAt(12));
}

// Profil : palette par couleur principale
{
  const { computeProfile } = await import(new URL('js/core/profile.js', here));
  const mk = (id, ...cols) => ({ id, name: id, category: 'top', type: 'T-shirt', colors: cols.map((name) => ({ name })), styles: [], status: 'active', rating: 5 });
  const items = [mk('a', 'Blanc', 'Marine'), mk('b', 'Marine'), mk('c', 'Noir'), mk('d', 'Noir', 'Blanc')];
  const history = Array.from({ length: 6 }, (_, i) => ({ id: 'o' + i, status: 'worn', date: '2026-12-0' + (i + 1), ids: ['a'] }));
  const pal = computeProfile(items, history).palette;
  const share = (n) => pal.find((c) => c.name === n)?.share || 0;
  check('Profil : la palette ne compte que la couleur principale, une fois par pièce', share('Blanc') === 0.25 && share('Marine') === 0.25 && share('Noir') === 0.5, JSON.stringify(pal));
  const cols = ['Noir', 'Blanc', 'Marine', 'Gris', 'Beige', 'Kaki', 'Camel', 'Bordeaux', 'Écru', 'Denim', 'Olive', 'Rouille'];
  const pal10 = computeProfile(cols.slice(0, 10).map((c, i) => mk('m' + i, c)), []).palette;
  const pal12 = computeProfile(cols.map((c, i) => mk('m' + i, c)), []).palette;
  check('Profil : jusqu’à 10 couleurs toutes affichées, au-delà le reste est regroupé et la barre fait 100 %', pal10.length === 10 && !pal10.some((c) => c.other) && pal12.length === 10 && pal12.at(-1).other && pal12.at(-1).count === 3 && Math.abs(pal12.reduce((a, c) => a + c.share, 0) - 1) < 1e-9);
}

// Rotation : une pièce portée dans la semaine est moins proposée
{
  const EN = await import(new URL('js/core/engine.js', here));
  const { manualWeather } = await import(new URL('js/core/weather.js', here));
  const { addDays } = await import(new URL('js/core/util.js', here));
  const date = '2027-04-20';
  const mk = (id, category, type, color, extra = {}) => ({ id, name: id, category, type, colors: [{ name: color }], styles: ['Casual'], seasons: [], occasions: [], status: 'active', rating: 3, ...extra });
  const worn = (n, ...ids) => ({ id: 'w' + n + ids[0], date: addDays(date, -n), status: 'worn', ids });
  const wk = EN.weekRestMap([worn(2, 'a'), worn(5, 'b'), worn(7, 'c'), worn(2, 'd'), worn(4, 'd'), { ...worn(1, 'e'), status: 'planned' }], date);
  check('Rotation : le frein s’efface jour après jour et disparaît après une semaine', wk.a > wk.b && wk.b > 0 && !wk.c && !wk.e && wk.d > wk.a, JSON.stringify(wk));
  const base = [mk('jean', 'bottom', 'Jean', 'Denim'), mk('baskets', 'shoes', 'Baskets', 'Blanc'), mk('veste', 'outer', 'Veste en jean', 'Denim')];
  const tees = ['Gris', 'Noir', 'Marine'].map((c) => mk('tee-' + c, 'top', 'T-shirt', c));
  const pickTop = (history) => {
    const o = EN.recommend({ date, season: 'printemps', items: [...base, ...tees], history, memory: EN.emptyMemory(), prefs: {}, weather: manualWeather('mild'), occasion: 'casual' }, { count: 1 })[0];
    return o.items.find((i) => i.category === 'top')?.id;
  };
  const first = pickTop([]);
  const after = pickTop([worn(3, first)]);
  check('Rotation : le haut favori porté il y a 3 jours laisse sa place', first && after && after !== first, `${first} → ${after}`);
  const hist = [];
  const seen = new Set();
  for (let d = 0; d < 6; d++) {
    const day = addDays(date, d);
    const o = EN.recommend({ date: day, season: 'printemps', items: [...base, ...tees], history: hist, memory: EN.emptyMemory(), prefs: {}, weather: manualWeather('mild'), occasion: 'casual' }, { count: 1 })[0];
    hist.push({ id: 'd' + d, date: day, status: 'worn', ids: o.items.map((i) => i.id) });
    if (d < 3) seen.add(o.items.find((i) => i.category === 'top').id);
  }
  check('Rotation : trois hauts possibles, trois hauts différents en trois jours', seen.size === 3, [...seen].join(', '));
  const cold = [mk('jean1', 'bottom', 'Jean', 'Denim'), mk('jean2', 'bottom', 'Jean', 'Noir'), mk('lin', 'bottom', 'Pantalon en lin', 'Beige', { material: 'Lin', warmth: 1, seasons: ['été'] }), mk('pull', 'knit', 'Pull', 'Gris'), mk('tee', 'top', 'T-shirt', 'Noir'), mk('manteau', 'outer', 'Manteau', 'Noir'), base[1]];
  const o = EN.recommend({ date: '2027-01-12', season: 'hiver', items: cold, history: [{ id: 'x', date: '2027-01-09', status: 'worn', ids: ['jean1'] }, { id: 'y', date: '2027-01-10', status: 'worn', ids: ['jean2'] }], memory: EN.emptyMemory(), prefs: {}, weather: manualWeather('cold'), occasion: 'casual' }, { count: 1 })[0];
  check('Rotation : jamais au prix d’une pièce inadaptée (pas de lin en plein froid)', o.items.find((i) => i.category === 'bottom').id === 'jean1', o.items.map((i) => i.id).join(', '));
}

// Confidentialité : verrou réseau de l'app
{
  const fs = await import('node:fs');
  const page = fs.readFileSync(new URL('index.html', here), 'utf8');
  const csp = (page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  const dir = (name) => (csp.split(';').map((d) => d.trim().split(/\s+/)).find((d) => d[0] === name) || []).slice(1);
  const allowed = new Set(["'self'", 'blob:', 'data:', 'https://api.open-meteo.com', 'https://archive-api.open-meteo.com', 'https://geocoding-api.open-meteo.com', 'https://cdn.jsdelivr.net', 'https://staticimgly.com', 'https://*.workers.dev']);
  const connect = dir('connect-src');
  check('Confidentialité : l’app ne peut envoyer des données qu’à la météo, au détourage et au service de notifications', connect.length > 0 && connect.every((h) => allowed.has(h)), connect.join(' '));
  check('Confidentialité : verrou strict par défaut (pas de script injecté, pas d’images ou cadres externes)', dir('default-src').join(' ') === "'self'" && !dir('script-src').includes("'unsafe-inline'") && !dir('script-src').includes("'unsafe-eval'") && dir('img-src').every((h) => allowed.has(h) && !h.startsWith('https')) && dir('frame-src').join() === "'none'" && dir('object-src').join() === "'none'");
  check('Confidentialité : pas de référent envoyé aux boutiques', /<meta name="referrer" content="no-referrer">/.test(page));
  const notif = fs.readFileSync(new URL('js/core/notify.js', here), 'utf8');
  check('Confidentialité : l’abonnement ne transmet aucun réglage avant que le service l’accepte', /'\/subscribe', \{ method: 'POST', body: \{ subscription: sub\.toJSON\(\) \} \}\);\s*await call\(withKey, '\/settings'/.test(notif));
}

// Photos studio (shots.js)
{
  const it = (o) => ({ id: o.name, category: 'bottom', brand: '', type: '', ...o });
  const full = { shot: 's', iso: 'i', cutout: 'c' };
  check('Visuel : la photo studio passe avant le modèle 3D et ta photo', SH.visualOf(full) === 'shot' && SH.visualOf(full, 'shot') === 'shot');
  check('Visuel : le réglage 3D ou photo est respecté', SH.visualOf(full, '3d') === 'iso' && SH.visualOf(full, 'photo') === 'own');
  check('Visuel : sans photo studio, le modèle 3D reste', SH.visualOf({ iso: 'i', cutout: 'c' }, 'shot') === 'iso' && SH.visualOf({ cutout: 'c' }, 'shot') === 'own' && SH.visualOf({}, 'shot') === 'own');
  check('Visuel : sans modèle 3D ni photo à toi, la photo studio sert quand même', SH.visualOf({ shot: 's' }, '3d') === 'shot' && SH.visualOf({ shot: 's' }, 'photo') === 'shot');
  check('Visuel : la fiche ne propose que ce qui existe', SH.visualsOf(full).join() === 'shot,3d,photo' && SH.visualsOf({ iso: 'i' }).join() === '3d');
  const mine = [
    it({ id: 'a', name: 'Jean bleu', brand: 'Marque A' }), it({ id: 'b', name: 'Jean bleu clair', brand: 'Marque A' }),
    it({ id: 'c', name: 'Mon pull', category: 'knit', type: 'Pull' }), it({ id: 'd', name: 'Pantalon gris', brand: 'Marque B' }),
  ];
  const pack = { app: 'dressing', kind: 'photos', version: 1, shots: [
    { match: { words: ['jean', 'clair'], category: 'bottom' } }, { match: { words: ['jean', 'bleu'], category: 'bottom' } },
    { match: { id: 'c', name: 'Ancien nom' } }, { match: { name: 'PANTALON  gris' } },
    { match: { name: 'Nouveau', words: ['jean'] }, add: { name: 'Nouveau' } }, { match: { name: 'Inconnu' } },
  ] };
  const plan = SH.packPlan(mine, pack);
  check('Pack de photos : chaque photo va sur la bonne pièce', plan.update.map((m) => m.item.id).join() === 'b,a,c,d', plan.update.map((m) => m.item.id).join());
  check('Pack de photos : une pièce absente est ajoutée, une photo sans pièce est ignorée', plan.add.length === 1 && plan.lost.length === 1);
  const again = SH.packPlan([...mine, it({ id: 'e', name: 'Nouveau' })], pack);
  check('Pack de photos : le remettre ne crée pas de doublon', again.add.length === 0 && again.update.some((m) => m.item.id === 'e'));
  const mk = (id, shape) => ({ id, shape });
  const photo = () => ({ ar: 1, box: [0.02, 0.02, 0.98, 0.98] });
  for (const shape of ['tshirt', 'polo', 'shirt']) {
    const c = C.composeOutfit({ slots: { knit: mk('k', 'sweater'), top: mk('t', shape), bottom: mk('b', 'jeans') } }, photo);
    const y1 = (id) => c.pieces.find((p) => p.item.id === id).content.y1;
    check(`Photos dans une tenue : le bas du dessous (${shape}) ne dépasse pas du pull`, y1('t') <= y1('k') - 45, `${y1('t')} / ${y1('k')}`);
  }
  const im = { type: 'x', data: '' };
  check('Films 3D : un pack de films est reconnu, un pack de photos non', SH.onlyFilms([{ images: { film: im, filmEnd: im } }]) && SH.onlyModels([{ images: { model: im } }]) && !SH.onlyModels([{ images: { model: im, shot: im } }]) && !SH.onlyFilms([{ images: { film: im } }, { images: { shot: im } }]) && !SH.onlyFilms([]));
  check('Films 3D : le visuel de la fiche ne change pas', SH.visualOf({ film: 'f', iso: 'i' }, 'shot') === 'iso' && SH.visualOf({ film: 'f' }, 'shot') === 'own');
  const cut = (sizes, max) => SH.splitBySize(sizes.map((size) => ({ size })), max).map((g) => g.map((e) => e.size).join('+')).join(' | ');
  check('Export des photos : réparti en fichiers sous la limite, dans l’ordre', cut([4, 5, 3, 9, 1, 12, 2], 10) === '4+5 | 3 | 9+1 | 12 | 2', cut([4, 5, 3, 9, 1, 12, 2], 10));
  check('Export des photos : un seul fichier si tout tient, aucun s’il n’y a rien', cut([1, 2, 3], 10) === '1+2+3' && cut([], 10) === '');
  check('Pack de photos : une sauvegarde n’est pas prise pour un pack', !SH.isPack({ app: 'dressing', items: [] }) && SH.isPack(pack));
}

// Calendrier : une veste non notée ne fait plus baisser la note
{
  const EN = await import(new URL('js/core/engine.js', here));
  const S = (o) => Object.fromEntries(['top', 'knit', 'bottom', 'dress', 'outer', 'shoes'].map((k) => [k, o[k] ? byId[o[k]] : null]));
  const look = { knit: 'demo-merino', top: 'demo-tee-white', bottom: 'demo-jean-raw', shoes: 'demo-boots' };
  const rctx = (extra = {}) => ({ date: '2026-11-26', weather: manualWeather('cold'), occasion: 'casual', prefs: {}, ...extra });
  const without = R.rateOutfit(rctx(), S(look));
  const unknown = R.rateOutfit(rctx({ outerUnknown: true }), S(look));
  const withCoat = R.rateOutfit(rctx({ outerUnknown: true }), S({ ...look, outer: 'demo-coat' }));
  check('Veste non notée : la note ne baisse pas et rien n’est reproché', unknown.outerMissing && unknown.note >= without.note + 1.5 && !unknown.better.some((b) => /veste|chaud/i.test(b)), `${without.note} → ${unknown.note}`);
  check('Sortie vraiment sans veste par grand froid : toujours pénalisée', !without.outerMissing && without.better.some((b) => /^Sans veste/.test(b)), without.better.join(' | '));
  check('Veste ajoutée : la météo est de nouveau jugée', !withCoat.outerMissing && withCoat.weatherKnown, `${withCoat.note}`);
  const w4 = { ...manualWeather('cool'), dressTemp: 3, rain: false, rainProb: 0 };
  const jacket = { ...byId['demo-coat'], id: 'light-jacket', name: 'Blouson léger', type: 'Blouson', warmth: 3 };
  const tee = { ...look, knit: undefined };
  const day = (outer) => R.rateOutfit(rctx({ weather: w4 }), { ...S(tee), outer });
  const [none, light, warm] = [day(null), day(jacket), day(byId['demo-coat'])];
  check('T-shirt par 3° : une veste légère compte vraiment, un manteau encore plus', light.note >= none.note + 2 && warm.note > light.note, `${none.note} < ${light.note} < ${warm.note}`);
  check('Veste légère par temps froid : le froid n’est reproché qu’une fois', light.better.filter((b) => /léger|chaud|froid/i.test(b)).length === 1, light.better.join(' | '));
  const P = (w) => EN.weatherPlan(w && manualWeather(w), {});
  check('Veste attendue : par temps froid, pas quand il fait chaud, ni à la maison, ni sans météo', R.outerDue(P('cold'), {}) && !R.outerDue(P('hot'), {}) && !R.outerDue(P('cold'), { occasion: 'home' }) && !R.outerDue(P(null), {}));
  const sw = R.bestSwap({ ...rctx({ outerUnknown: true }), items, history: [] }, S(look), { ...unknown, note: 5 });
  check('Veste non notée : pas de conseil « en ajoutant une veste »', sw?.slot !== 'outer', sw ? sw.to.name : 'aucun');
}

// Correction du pantalon noir (une seule fois, sur cette pièce seulement)
{
  const FX = await import(new URL('js/core/fixes.js', here));
  const black = { id: '077b6b07-d18d-47d4-ab61-27372ac77ce5', name: 'Pantalon de costume noir', type: 'Pantalon de costume', category: 'bottom', formality: 5, styles: ['Classique', 'Minimaliste', 'Business'], occasions: ['meeting', 'evening', 'event'], rating: 4, measures: { inseam: 78 }, shot: 'x' };
  const other = { ...black, id: 'autre' };
  const [f] = FX.pendingFixes([other, black]);
  check('Pantalon noir : devient un pantalon, sans perdre photo, étoiles ni mesures', f?.id === black.id && f.type === 'Pantalon' && f.formality === 3 && f.name === 'Pantalon noir à pinces' && !f.styles.includes('Business') && ['casual', 'work', 'school', 'event'].every((o) => f.occasions.includes(o)) && f.shot === 'x' && f.rating === 4 && f.measures.inseam === 78);
  check('Pantalon noir : une seule fois, et jamais chez quelqu’un d’autre', !FX.pendingFixes([f]).length && !FX.pendingFixes([{ ...f, type: 'Pantalon de costume' }]).length && !FX.pendingFixes([other]).length && !FX.pendingFixes([{ ...black, type: 'Chino' }]).length);
  check('Pantalon noir : un nom choisi à la main est gardé', FX.pendingFixes([{ ...black, name: 'Mon pantalon noir' }])[0].name === 'Mon pantalon noir');
}

// Fiches à compléter
{
  const fs = await import('node:fs');
  const K = await import(new URL('js/core/complete.js', here));
  const ids = (it) => K.missingInfos(it).map((x) => x.id).join();
  const full = { id: 'a', category: 'top', type: 'T-shirt', size: 'M', price: 10, brand: 'Kiabi', material: 'Coton', fit: 'Droite', colors: [{ name: 'Blanc', hex: '#fff' }], shot: 'x', measures: { length: 70, chestW: 52, shoulders: 45, sleeve: 20 } };
  check('Fiche complète : rien ne manque', ids(full) === '' && K.missingLabel(full) === '');
  check('Sans mesures : la fiche est à compléter', ids({ ...full, measures: undefined }) === 'measures' && K.missingLabel({ ...full, measures: {} }) === 'Mesures');
  const half = { ...full, measures: { length: 70, sleeve: 20 } };
  check('Mesures commencées : on voit où tu en es', ids(half) === 'measures' && K.missingLabel(half) === 'Mesures 2/4');
  const shoe = { id: 'b', category: 'shoes', type: 'Baskets', brand: 'Nike', material: 'Cuir', colors: full.colors, shot: 'x' };
  check('Chaussures : pas de mesures ni de coupe, mais la pointure et le prix', ids(shoe) === 'size,price' && K.missingLabel(shoe) === 'Pointure, prix');
  check('Accessoire : ni taille, ni matière, ni mesures', ids({ id: 'c', category: 'accessory', type: 'Ceinture', colors: full.colors, photo: 'x' }) === 'price,brand');
  check('Un cadeau à 0 € compte comme un prix rempli, une marque vide non', ids({ ...full, price: 0, brand: '  ' }) === 'brand');
  check('Une info passée ne revient plus, les autres restent', ids({ ...shoe, skipInfo: ['price'] }) === 'size' && ids({ ...shoe, skipInfo: ['price', 'size'] }) === '');
  check('Vignette : deux manques écrits, les autres comptés', K.missingLabel({ id: 'd', category: 'knit' }) === 'Mesures, taille +6', K.missingLabel({ id: 'd', category: 'knit' }));
  check('Vignette : l’info filtrée passe en premier', K.missingLabel({ ...full, measures: {}, size: '', price: null }, 'price') === 'Prix, mesures +1');
  const all = K.completeness([full, half, shoe, { ...shoe, id: 'e', status: 'archived' }, { ...half, id: 'f', status: 'laundry' }]);
  check('Dressing : les bonnes pièces et les bons compteurs (sans les archivées, avec le lavage)', all.items.map((i) => i.id).join() === 'a,b,f' && all.total === 4 && all.counts.measures === 2 && all.counts.price === 1, JSON.stringify([all.items.map((i) => i.id), all.total, all.counts]));
  const ui = fs.readFileSync(new URL('js/ui/wardrobe.js', here), 'utf8');
  check('Chaque info mène à son champ', K.INFOS.filter((x) => !['measures', 'photo'].includes(x.id)).every((x) => new RegExp(`(data-at|at)="${x.id}"`).test(ui)));
  const icons = fs.readFileSync(new URL('js/ui/icons.js', here), 'utf8');
  check('Chaque info a son icône', K.INFOS.every((x) => new RegExp(`^  ${x.icon}:`, 'm').test(icons)));
}

// Proportions en tiers et accords de couleurs (tenues et achats)
{
  const P = await import(new URL('js/core/precepts.js', here));
  const S = await import(new URL('js/core/style.js', here));
  const R = await import(new URL('js/core/rating.js', here));
  const W = await import(new URL('js/core/wear.js', here));
  const { evaluatePurchase: EP } = await import(new URL('js/core/shopping.js', here));
  const mk = (id, category, type, color, extra = {}) => ({ id, name: `${type} ${color.toLowerCase()}`, category, type, colors: [{ ...Cc(color) }], fit: 'Droite', rating: 3, formality: 2, styles: ['Casual'], seasons: [], occasions: ['casual', 'work'], pattern: 'Uni', status: 'active', ...extra });
  const id = (...n) => P.paletteIn(n)?.id || null;
  check('Accords : rouge, bleu et noir ; jaune, bleu et blanc ; bleu, marron et vert ; bordeaux et marine', id('Rouge', 'Denim', 'Noir') === 'red' && id('Jaune', 'Bleu clair', 'Blanc') === 'yellow' && id('Marine', 'Chocolat', 'Olive') === 'earth' && id('Bordeaux', 'Marine', 'Blanc') === 'burgundy');
  check('Accords : marine et noir jamais, ni avec une couleur vive de trop', id('Rouge', 'Marine', 'Noir') === null && id('Bordeaux', 'Marine', 'Noir') === null && id('Bordeaux', 'Marine', 'Fuchsia') === null);
  const shoes = mk('s', 'shoes', 'Baskets', 'Blanc'), tee = mk('t', 'top', 'T-shirt', 'Blanc');
  const st = (c) => S.styleAnalysis({ top: tee, shoes, ...c }, {});
  const red = { knit: mk('k', 'knit', 'Pull', 'Rouge'), bottom: mk('b', 'bottom', 'Jean', 'Denim'), outer: mk('o', 'outer', 'Manteau', 'Noir') };
  const pink = { ...red, knit: mk('k', 'knit', 'Pull', 'Fuchsia') };
  check('Tenue : rouge, bleu et noir est reconnu et passe devant une couleur prise au hasard', /marche à tous les coups/.test(st(red).color) && st(red).score > st(pink).score + 0.2, `${st(red).score.toFixed(2)} / ${st(pink).score.toFixed(2)}`);
  const gg = { knit: mk('k', 'knit', 'Pull', 'Gris'), bottom: mk('b', 'bottom', 'Pantalon', 'Gris clair') };
  const gb = { ...gg, bottom: mk('b', 'bottom', 'Jean', 'Denim') };
  check('Tenue : du gris sur du gris, c’est dit et c’est moins bien noté', st(gg).issues.some((x) => /Gris sur gris/.test(x)) && !st(gb).issues.some((x) => /Gris sur gris/.test(x)) && st(gg).score < st(gb).score);
  const mono = { knit: mk('k', 'knit', 'Pull', 'Marine'), bottom: mk('b', 'bottom', 'Chino', 'Marine') };
  check('Tenue : une seule couleur de haut en bas, un choix sûr', /Marine de haut en bas/.test(st(mono).color || ''), st(mono).color);
  const high = mk('p', 'bottom', 'Pantalon', 'Gris', { name: 'Pantalon gris plissé' }), jean = mk('j', 'bottom', 'Jean', 'Denim');
  const blouson = mk('o', 'outer', 'Blouson', 'Marine'), coat = mk('m', 'outer', 'Manteau', 'Marine');
  check('Tiers : veste courte ou haut rentré, avec un pantalon taille haute', P.thirds({ bottom: high, outer: blouson, top: tee }) === 'jacket' && P.thirds({ bottom: high, top: tee }) === 'tuck');
  check('Tiers : rien avec un jean, un manteau long, ou si tu ne rentres jamais tes hauts', !P.thirds({ bottom: jean, outer: blouson }) && !P.thirds({ bottom: high, outer: coat }) && !P.thirds({ bottom: high, top: tee }, 'never') && !P.highWaist(mk('x', 'bottom', 'Pantalon', 'Gris', { name: 'Pantalon plissé taille basse' })));
  check('Tiers : la tenue le dit', /Un tiers en haut, deux tiers en bas/.test(st({ bottom: high, outer: blouson }).silhouette || ''), st({ bottom: high, outer: blouson }).silhouette);
  const tips = (o) => W.wearTips({ slots: o, items: Object.values(o) }, {}, 9, {}).map((t) => t.text).join(' | ');
  check('Conseils : pantalon à la taille, pull qui s’arrête à la ceinture', /un tiers en haut, deux tiers en bas/.test(tips({ bottom: high, knit: red.knit, top: tee, shoes })) && /s’arrête à la ceinture/.test(tips({ bottom: high, knit: red.knit, top: tee, shoes })) && !/s’arrête à la ceinture/.test(tips({ bottom: jean, knit: red.knit, top: tee, shoes })), tips({ bottom: high, knit: red.knit, top: tee, shoes }));
  // achats
  const own = [tee, shoes, jean, high, coat, mk('n', 'outer', 'Manteau', 'Noir'), mk('g1', 'knit', 'Pull', 'Gris'), mk('g2', 'knit', 'Sweat', 'Gris clair')];
  const w = P.paletteWith('Bordeaux', 'knit', own);
  check('Achats : la couleur qui complète un accord, avec les pièces qui le font', w?.palette.id === 'burgundy' && w.pieces[0].id === 'm' && P.paletteWith('Fuchsia', 'knit', own) === null && P.paletteWith('Marine', 'knit', own) === null, w && P.paletteWhy(w));
  const buy = (c) => EP(c, own, { prefs: { answers: {} } });
  const bx = buy(mk('new', 'knit', 'Pull', 'Bordeaux')), gx = buy(mk('new', 'top', 'Chemise', 'Gris'));
  check('Achats : « J’hésite » cite l’accord, et prévient pour le gris sur gris', bx.pros.some((p) => /Bordeaux et marine/.test(p)) && gx.cons.some((p) => /gris sur gris/.test(p)), `${bx.pros.join(' ; ')} / ${gx.cons.join(' ; ')}`);
  check('Achats : pantalon taille haute et veste courte mis en avant', buy(mk('new', 'bottom', 'Pantalon', 'Marron', { name: 'Pantalon à pinces taille haute' })).pros.some((p) => /deux tiers de jambe/.test(p)) && buy(mk('new', 'outer', 'Blouson', 'Marron')).pros.some((p) => /Veste courte/.test(p)));
}

{
  // Le dressing virtuel et l'arrivée du matin
  const K = await import(new URL('js/core/closet.js', here));
  const V = await import(new URL('js/core/volume.js', here));
  const { readFileSync, readdirSync } = await import('node:fs');
  const { deflateRawSync } = await import('node:zlib');
  const items = demoItems();
  const on = { today: '2026-12-28', items };
  check('Arrivée du matin : une fois par jour, à la première ouverture', K.introDue({ ...on, last: '2026-12-27' }) && K.introDue({ ...on, last: null }) && !K.introDue({ ...on, last: '2026-12-28' }));
  check('Arrivée du matin : jamais si désactivée, animations réduites ou dressing presque vide', !K.introDue({ ...on, off: true }) && !K.introDue({ ...on, reduced: true }) && !K.introDue({ ...on, items: items.slice(0, 2) }));
  check('Arrivée du matin : moins de deux secondes, même pour 8 pièces', K.introTime(8) < 2 && K.introTime(5) < 1.7, K.introTime(8));
  const gs = K.sortCloset(items), flat = gs.flatMap((g) => g.items);
  check('Dressing 3D : chaque pièce une seule fois, dans son rayon', flat.length === items.length && new Set(flat.map((i) => i.id)).size === items.length && gs.every((g) => g.items.every((i) => g.cats.includes(i.category))));
  check('Dressing 3D : le raccourci de chaque rayon tombe sur sa première pièce', gs.every((g) => flat[g.start] === g.items[0]));
  {
    const R = await import('../js/core/room.js'), { SHAPES } = await import('../js/core/room-shapes.js');
    const lot = (n, w = 0.5, h = 0.72) => Array.from({ length: n }, () => ({ w, h })), inside = (p, s) => p.z + (s.h * p.k) / 2 <= p.row[1] + 1e-6 && p.z - (s.h * p.k) / 2 >= p.row[0] - 1e-6;
    const bays = R.furnish(gs), all = bays.flatMap((b) => b.items);
    check('La pièce : chaque vêtement a sa place, une seule fois, dans le meuble de son rayon', all.length === items.length && new Set(all.map((i) => i.id)).size === items.length && bays.every((b) => b.items.length <= R.KINDS[b.kind].most && SHAPES[b.kind]) && bays.find((b) => b.group === 'shoes').kind === 'chaussures');
    check('La pièce : un rayon trop plein prend un deuxième module, réparti à parts égales', JSON.stringify(R.furnish([{ id: 'top', label: 'Hauts', items: lot(20) }]).map((b) => b.items.length)) === '[10,10]');
    check('La pièce : à tout nombre, rien ne dépasse des étagères ni des côtés', Object.entries(R.KINDS).every(([kind, { most }]) => Array.from({ length: most }, (_, n) => lot(n + 1, kind === 'chaussures' ? 0.3 : kind === 'vitrine' ? 0.06 : 0.5, kind === 'chaussures' ? 0.13 : kind === 'vitrine' ? 0.08 : 0.72)).every((l) => R.arrange(kind, l).every((p, i) => inside(p, l[i]) && Math.abs(p.x) + (l[i].w * p.k) / 2 <= 0.735))));
    const six = [0.72, 0.65, 0.7, 0.72, 0.82, 0.95].map((h) => ({ w: 0.5, h })), at = R.arrange('double', six), tops = at.map((p, i) => p.z + (six[i].h * p.k) / 2);
    check('La pièce : six vestes sur deux lignes, le haut aligné sous la lumière, le manteau reste le plus long', new Set(tops.map((t) => t.toFixed(3))).size === 2 && at.filter((p) => p.row[0] > 1).length === 3 && six[5].h * at[5].k > six[3].h * at[3].k);
    const screens = [[390, 844], [375, 667], [430, 932], [820, 1180], [1180, 820]];
    check('La pièce : sur tous les écrans, le meuble tient en largeur et le regard reste à hauteur d’homme', screens.every(([W, H]) => { const f = R.frame(W, H, { top: 100, low: 130 }, 'double'), l = R.project([-0.75, 0, 1.2], { ...f, x: 0 }, W, H)[0], y = R.project([0, 0, 1.22], { ...f, x: 0 }, W, H)[1]; return l >= -1 && Math.abs(y - (100 + (H - 230) / 2)) < 0.5; }));
    const near = R.project([0.3, 0, 1], { s: 240, up: 1.2, x: 0 }, 390, 844), deep = R.project([0.3, 0.5, 1], { s: 240, up: 1.2, x: 0 }, 390, 844);
    check('La pièce : plus c’est au fond, plus c’est petit', near[2] === 240 && deep[2] < near[2] && deep[0] < near[0]);
    check('La pièce : un glissé change de module, un petit mouvement revient, et on ne sort jamais du dressing', R.rest(0.3, 0, 0, 6) === 1 && R.rest(0.1, 0, 0, 6) === 0 && R.rest(0.12, 4, 0, 6) === 1 && R.rest(2.9, -4, 3, 6) === 2 && R.rest(-0.2, -5, 0, 6) === 0 && R.rest(5.2, 5, 5, 6) === 5);
    const pics = [...Object.keys(SHAPES), 'floor', 'roof'].flatMap((k) => [`room/${k}-day.webp`, `room/${k}-led.webp`]), sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
    check('La pièce : tout le décor est là, léger, et disponible hors ligne', pics.every((f) => sw.includes(`'${f}'`) && readFileSync(new URL('../' + f, import.meta.url)).length < 420000));
  }
  check('Dressing 3D : affiché dès que des pièces ont leur modèle, sinon les vignettes ; le choix fait passe avant', K.closetMode({}, [{ model: 'm' }]) === '3d' && K.closetMode({}, [{}]) === 'grid' && K.closetMode({ closetMode: 'grid' }, [{ model: 'm' }]) === 'grid' && K.closetMode({ closetMode: '3d' }, [{}]) === '3d');
  check('Dressing 3D : un coup bref change de pièce, un geste lent ou penché la fait tourner', K.flick({ dx: -90, dy: 8, ms: 120 }) === 1 && K.flick({ dx: 90, dy: 8, ms: 120 }) === -1 && !K.flick({ dx: -90, dy: 8, ms: 400 }) && !K.flick({ dx: -90, dy: 60, ms: 120 }) && !K.flick({ dx: -20, dy: 0, ms: 90 }));
  check('Dressing 3D : le défilement s’arrête toujours pile sur une pièce', K.settle(2.2, 0, 2, 9) === 3 && K.settle(2.05, 0, 2, 9) === 2 && K.settle(-0.3, -9, 0, 9) === 0 && K.settle(8.4, 12, 8, 9) === 8 && K.settle(3.4, 9, 3, 9) === 5);

  // rotations : dans le sens du doigt, et on peut toujours revenir de face
  const front = (q) => { const m = V.qMat(q); return [-m[3], -m[4], -m[5]]; }; // où va le devant de la pièce
  const right = front(V.drag(V.FRONT, 0.4, 0)), down = front(V.drag(V.FRONT, 0, 0.4));
  check('Rotation : la pièce suit le doigt, à droite comme vers le bas', right[0] > 0.3 && Math.abs(right[2]) < 1e-6 && down[2] < -0.3 && Math.abs(down[0]) < 1e-6);
  let q = V.FRONT;
  for (let i = 0; i < 400; i++) q = V.drag(q, Math.sin(i) * 0.3, Math.cos(i * 1.7) * 0.3);
  const back = V.qSlerp(q, V.FRONT, 1);
  check('Rotation : libre dans tous les sens, sans jamais se déformer', Math.abs(Math.hypot(...q) - 1) < 1e-9 && Math.abs(Math.abs(back[3]) - 1) < 1e-6);

  // un modèle 3D : aller et retour, et refus d'un fichier abîmé
  const nv = 3, nf = 1, col = (...a) => { const d = a.map((v, i) => v - (i ? a[i - 1] : 0)); return new Uint8Array(Int16Array.from(d).buffer); };
  const raw = Buffer.concat([col(0, 32767, -32767), col(0, 5, 9), col(-100, 0, 100), col(1, 2, 3), col(0, 0, 0), col(0, 65535, 32768), col(65535, 0, 1), col(0, 1, 2), col(7, 8, 9), col(0, 1, 2), Uint8Array.from([0, 127, 129, 0, 0, 0, 1, 2, 3]), Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9]), Uint8Array.from([0, 1, 2, 5, 5, 5, 128, 129, 127])]);
  const z = deflateRawSync(raw), img = Uint8Array.from([1, 2, 3, 4]);
  let head = JSON.stringify({ v: 2, nv, nf, E: 1, Em: 1, lo: [-1, 0, 0], hi: [1, 0, 0], geo: [0, z.length], img: [[z.length, 4]], genre: 'haut' });
  head += ' '.repeat((8 - (head.length % 8)) % 8);
  const file = Buffer.concat([Buffer.from('VET1'), Buffer.from(Uint32Array.of(head.length).buffer), Buffer.from(head), z, img]), ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
  const m = await V.readModel(ab(file));
  check('Modèle 3D : relu exactement comme il a été écrit', m.pos.join() === '0,0,-100,32767,5,0,-32767,9,100' && m.uv.join() === '0,65535,65535,0,32768,1' && m.idx.join() === '0,1,2' && m.nor[1 * 4] === 127 && m.wei[0] === 255 && m.tag[2 * 4 + 2] === 127 && m.images[0].join() === '1,2,3,4');
  const cap = V.hoodOf({ capuche: 0.22, hi: [0.4, 0.1, 0.42] });
  check('Capuche : elle tient au col et bouge jusqu’en haut ; les pièces sans capuche ne changent pas', cap[0] === 0.22 && Math.abs(cap[1] * 0.2 - 1) < 1e-9 && V.hoodOf(m) === null && V.hoodOf({ capuche: 0.42, hi: [0.4, 0.1, 0.42] }) === null);
  const fails = async (b) => { try { await V.readModel(ab(b)); return false; } catch (_) { return true; } };
  check('Modèle 3D : un fichier abîmé est refusé, la photo prendra le relais', (await fails(Buffer.from('pas un modèle 3D, vraiment pas'))) && (await fails(file.subarray(0, 12))));

  {
  // l'étoffe : grain, manches et capuche qui pendent
  const ET = await import(new URL('js/core/cloth.js', here));
  const kinds = ['jersey', 'molleton', 'maille', 'cotes', 'pique', 'oxford', 'popeline', 'denim', 'serge', 'nylon', 'laine', 'cuir'];
  const means = kinds.map((k) => { const S = 64, t = ET.weave(k, S), m = [0, 0, 0]; for (let i = 0; i < S * S; i++) for (let j = 0; j < 3; j++) m[j] += t[i * 4 + j] / (S * S); return [k, m]; });
  check('Étoffe : douze grains, neutres en moyenne (ils ne changent pas la couleur du vêtement)', means.every(([, m]) => m.every((x) => Math.abs(x - 127.5) < 4)) && ET.weave('inconnu') === null, JSON.stringify(means.find(([, m]) => !m.every((x) => Math.abs(x - 127.5) < 4))));
  const pull = () => ET.limbsOf({ genre: 'haut', membres: [[[-0.2, 0, 0.2], [-0.25, 0, 0], [-0.3, 0, -0.2]], [[0.2, 0, 0.2], [0.25, 0, 0], [0.3, 0, -0.2]]], rabat: [0, 0.06, 0.25] });
  const L1 = pull(); let stir = 0;
  for (let i = 0; i < 60; i++) stir = ET.swing(L1, V.qTurn(0, 0, 1, i * 0.08), [0, 0, 5], 1 / 60);
  const lifted = [...L1.out], up1 = L1.drape[0];
  for (let i = 0; i < 600; i++) stir = ET.swing(L1, V.FRONT, [0, 0, 0], 1 / 60);
  check('Manches : elles s’écartent quand la pièce tourne, puis se posent pile à leur place', lifted.some((a) => Math.abs(a) > 0.1) && stir < 0.002 && L1.out.every((a) => Math.abs(a) < 0.002), `${lifted} ${stir}`);
  check('Capuche rabattue : elle s’envole un peu quand ça tourne et retombe dans le dos, sans le traverser', up1 > 0.1 && Math.abs(L1.drape[0]) < 0.002, `${up1} ${L1.drape[0]}`);
  const L2 = pull(); let low = 9;
  for (let i = 0; i < 400; i++) { ET.swing(L2, V.qTurn(1, 0, 0, i < 200 ? -1.2 : 1.2), [0, 0, 0], 1 / 60); low = Math.min(low, L2.drape[0]); }
  check('Capuche rabattue : penchée d’un côté elle s’ouvre, de l’autre le dos l’arrête', low >= -0.07, String(low));
  check('Étoffe : une pièce sans manches ni jambes (chaussure, montre) ne pend pas', ET.limbsOf({ genre: 'objet' }) === null);
  }

  // sans modèle : la photo détourée prend du volume
  const W = 60, H = 70, alpha = new Uint8Array(W * H);
  for (let y = 5; y < 65; y++) for (let x = 10; x < 50; x++) alpha[y * W + x] = 255;
  const p = V.puff(alpha, W, H, { category: 'knit', size: 0.6 });
  let sane = p.nf > 1000 && p.nv < 65535 && p.photo;
  for (const i of p.idx) if (i >= p.nv) sane = false;
  const mid = (s) => { let best = 0; for (let i = 0; i < p.nv; i++) if (p.tag[i * 4] === s) best = Math.max(best, Math.abs(p.pos[i * 3 + 1])); return (best / 32767) * p.E; };
  check('Photo gonflée : deux faces fermées, épaisse au milieu, aux bonnes dimensions', sane && mid(0) > 0.02 && Math.abs(mid(0) - mid(1)) < 1e-4 && Math.abs(p.hi[0] - p.lo[0] - 0.39) < 0.02, `${mid(0).toFixed(3)} ${(p.hi[0] - p.lo[0]).toFixed(3)}`);
  // hors ligne : chaque fichier de l'app est bien dans la liste du service worker
  const sw = readFileSync(new URL('sw.js', here), 'utf8');
  const missing = ['core', 'ui'].flatMap((d) => readdirSync(new URL(`js/${d}/`, here)).filter((f) => f.endsWith('.js')).map((f) => `js/${d}/${f}`)).filter((f) => !sw.includes(`'${f}'`));
  check('Hors ligne : tous les fichiers de l’app sont enregistrés', !missing.length, missing.join(', '));
}

{
  // ton double : le mannequin à tes mesures, les vêtements aux leurs, et l'essayage
  const { readFileSync } = await import('node:fs');
  const V = await import(new URL('js/core/volume.js', here)), TS = await import(new URL('js/core/truesize.js', here)), MQ = await import(new URL('js/core/mannequin.js', here)), DU = await import(new URL('js/core/dressup.js', here)), FA = await import(new URL('js/core/fall.js', here)), DR = await import(new URL('js/core/drape.js', here));
  const near = (a, b, e) => Math.abs(a - b) <= e;

  // des vêtements de papier : des tubes cousus, avec les mêmes repères que les vrais modèles
  const sew = (genre, tubes, extra = {}) => {
    const pos = [], tag = [], idx = [], N = 32;
    for (const { rings, limb, close } of tubes) {
      const from = pos.length / 3;
      for (const [cx, cy, z, w, d, l = 0] of rings) for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; pos.push(cx + Math.cos(a) * w, cy + Math.sin(a) * d, z); tag.push(Math.sin(a) <= 0 ? 0 : 1, 0, 255, limb ? Math.round(limb + l * 126) : 0); }
      for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < N; i++) { const a = from + r * N + i, b = from + r * N + ((i + 1) % N); idx.push(a, b, a + N, b, b + N, a + N); }
      if (close) for (let i = 1; i + 1 < N; i++) idx.push(from, from + i, from + i + 1);
    }
    const E = Math.max(...pos.map(Math.abs)), nv = pos.length / 3, lo = [0, 1, 2].map((c) => Math.min(...pos.filter((_, i) => i % 3 === c))), hi = [0, 1, 2].map((c) => Math.max(...pos.filter((_, i) => i % 3 === c)));
    return { genre, nv, nf: idx.length / 3, E, Em: 1, lo, hi, pos: Int16Array.from(pos, (v) => Math.round((v / E) * 32767)), idx: Uint16Array.from(idx), tag: Uint8Array.from(tag), nor: new Int8Array(nv * 4), mor: new Int16Array(nv * 2), uv: new Uint16Array(nv * 2), us: new Uint16Array(nv * 2), wei: new Uint8Array(nv * 4), images: [], ...extra };
  };
  const line = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  const haut = (w = 0.27) => {
    const arm = (g) => line(24, (t) => [g * (0.21 + 0.2 * t), 0, 0.3 - 0.56 * t, 0.085 - 0.03 * t, 0.085 - 0.03 * t, t]);
    return sew('haut', [{ rings: [...line(30, (t) => [0, 0, -0.35 + 0.62 * t, w - 0.03 * t, 0.11]), ...line(8, (t) => [0, 0, 0.27 + 0.08 * t, (w - 0.03) * (1 - t) + 0.085 * t, 0.11 * (1 - t) + 0.075 * t])] }, { rings: arm(-1), limb: 1 }, { rings: arm(1), limb: 129 }],
      { membres: [-1, 1].map((g) => [[g * 0.21, 0, 0.3], [g * 0.31, 0, 0.02], [g * 0.41, 0, -0.26]]) });
  };
  const bas = () => {
    const leg = (g) => line(30, (t) => [g * (0.1 + 0.02 * t), 0, 0.27 - 0.8 * t, 0.1 - 0.01 * t, 0.1, t]);
    return sew('bas', [{ rings: line(10, (t) => [0, 0, 0.27 + 0.27 * t, 0.2, 0.11]), close: true }, { rings: leg(-1), limb: 1 }, { rings: leg(1), limb: 129 }], { membres: [-1, 1].map((g) => [[g * 0.1, 0, 0.27], [g * 0.11, 0, -0.13], [g * 0.12, 0, -0.53]]) });
  };
  const want = { length: 66, chestW: 52, shoulders: 45, sleeve: 60 }, cut = TS.measureModel(TS.toMeasure(haut(), want)), jean = { waistW: 40, rise: 29, inseam: 76, thighW: 30, opening: 20 }, worn = TS.measureModel(TS.toMeasure(bas(), jean));
  check('Vraies mesures : un haut et un pantalon prennent celles de leur fiche', near(cut.length, 66, 1) && near(cut.chestW, 52, 1.5) && near(cut.shoulders, 45, 1.5) && near(cut.sleeve, 60, 2.5) && near(worn.inseam, 76, 1) && near(worn.waistW, 40, 1) && near(worn.opening, 20, 1.2), JSON.stringify([cut, worn]));
  const plain = haut();
  check('Vraies mesures : sans mesure sur la fiche, le modèle ne change pas', TS.toMeasure(plain, {}) === plain && TS.toMeasure(plain) === plain);

  const file = readFileSync(new URL('room/mannequin.vet', here)), base = await V.readModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
  const tall = (b) => { const B = MQ.bodyOf(b), m = MQ.mannequin(base, B); return [B, m, (m.hi[2] - m.lo[2]) * 100]; };
  const people = [{ height: 164, weight: 58 }, { height: 177, weight: 70, inseam: 80, shoulders: 45, waist: 79, chest: 95 }, { height: 193, weight: 96, inseam: 88 }];
  check('Mannequin : il a exactement ta taille', people.every((b) => near(tall(b)[2], b.height, 0.8)), people.map((b) => tall(b)[2].toFixed(1)).join());
  const waist = (b) => { const [B, m] = tall(b), z = MQ.bodyShape(base, B).waist - B.height / 200, k = m.E / 32767, pts = []; for (let i = 0; i < m.nv; i++) if (!m.tag[i * 4 + 3] && Math.abs(m.pos[i * 3 + 2] * k - z) < 0.014) pts.push([m.pos[i * 3] * k, m.pos[i * 3 + 1] * k]); return TS.flat(pts) * 200; };
  check('Mannequin : il a ton tour de taille, et il s’élargit avec toi', near(waist(people[1]), 79, 3) && waist({ height: 177, waist: 96 }) > waist({ height: 177, waist: 74 }) + 18, `${waist(people[1]).toFixed(1)}`);
  check('Mannequin : sans mensurations c’est un corps moyen, et il le dit', MQ.bodyOf().est && !MQ.bodyOf({ height: 180 }).est && MQ.bodyOf({ height: 180, arm: 64 }).has.arm && !MQ.bodyOf({ height: 180 }).has.arm);

  // une tenue de trois couches
  const it = (id, category, type, o = {}) => ({ id, name: type, category, type, size: 'M', fit: 'Droite', colors: [{ name: 'Marine', hex: '#1f2a44' }], ...o });
  const wear = { outer: { item: it('v', 'outer', 'Blouson'), m: haut(0.29) }, knit: { item: it('p', 'knit', 'Pull'), m: haut(0.28) }, top: { item: it('t', 'top', 'Chemise'), m: haut() }, bottom: { item: it('j', 'bottom', 'Jean', { size: 'W31 L32' }), m: bas() } };
  const on = DU.dressUp(base, MQ.bodyOf(people[1]), wear), part = Object.fromEntries(on.parts.map((p) => [p.key, p]));
  check('Essayage : chaque couche est portée, et passe derrière celle qui la couvre', ['outer', 'knit', 'top', 'bottom', 'body'].every((k) => part[k]?.m.nf > 0) && part.outer.sink < part.knit.sink && part.knit.sink < part.top.sink && part.top.sink < part.body.sink, on.parts.map((p) => `${p.key} ${p.sink} ${p.m.nf}`).join(' · '));
  check('Essayage : ce qui est caché sous la veste n’est pas dessiné', part.knit.m.nf < part.outer.m.nf * 0.6 && part.top.m.nf < part.outer.m.nf * 0.6 && part.outer.m.nf >= wear.outer.m.nf);
  check('Essayage : pas de trou ni de point perdu, tout tient dans la taille du mannequin', on.parts.every((p) => p.m.E < 1.2 && p.m.lo.every((v) => v > -1.2) && p.m.hi.every((v) => v < 1.2) && !p.m.pos.some(Number.isNaN)) && near(on.height, 1.77, 0.01));
  const hem = (part.bottom.m.lo[2] + on.half) * 100, long = DU.dressUp(base, MQ.bodyOf(people[1]), { ...wear, bottom: { ...wear.bottom, item: it('j2', 'bottom', 'Jean', { size: 'W31 L28' }) } }).parts.find((p) => p.key === 'bottom');
  check('Essayage : le bas du pantalon tombe à sa vraie longueur', hem > -1 && hem < 8 && (long.m.lo[2] + on.half) * 100 > hem + 6, `${hem.toFixed(1)} ${((long.m.lo[2] + on.half) * 100).toFixed(1)}`);
  { // le tissu : il tombe, il se pose, il s'ouvre
    check('Ouvrir : une veste s’ouvre en entier, un demi-zip jusqu’au bas du zip, un pull ou un t-shirt jamais', DU.opens(it('a', 'outer', 'Blouson')) === 'full' && DU.opens(it('b', 'knit', 'Pull demi-zip')) === 'zip' && DU.opens(it('c', 'knit', 'Pull col camionneur')) === 'zip' && DU.opens(it('d', 'knit', 'Cardigan')) === 'full' && DU.opens(it('e', 'knit', 'Pull')) === null && DU.opens(it('f', 'top', 'T-shirt')) === null && DU.opens(null) === null);
    const B = MQ.bodyOf(people[1]), ouvert = DU.dressUp(base, B, wear, { open: { outer: true } }), o = Object.fromEntries(ouvert.parts.map((p) => [p.key, p]));
    const bord = (r, p) => { const k = p.m.E / 32767; let g = -9, d = 9; for (let i = 0; i < p.m.nv; i++) { const [x, y, z] = [0, 1, 2].map((c) => p.m.pos[i * 3 + c] * k); if (p.m.tag[i * 4 + 3] || y > 0 || Math.abs(z + r.half - 1.15) > 0.03) continue; if (x < 0) g = Math.max(g, x); else d = Math.min(d, x); } return (d - g) * 100; };
    check('Ouvrir : la veste s’écarte pour de vrai, et on voit le pull dessous', ouvert.can.outer === 'full' && !ouvert.can.knit && bord(ouvert, o.outer) > 8 && bord(on, part.outer) < 2 && o.knit.m.nf > part.knit.m.nf * 1.2, `${bord(on, part.outer).toFixed(1)} → ${bord(ouvert, o.outer).toFixed(1)} cm, pull ${part.knit.m.nf} → ${o.knit.m.nf}`);
    check('Ouvrir : ouverte ou fermée, c’est le même modèle (elle peut passer de l’une à l’autre)', o.outer.m.pos.length === part.outer.m.pos.length && o.knit.m.pos.length === part.knit.m.pos.length);
    const soon = await DU.dressSoon(() => true, base, B, wear, { open: { outer: true } });
    check('Ouvrir : par petits bouts, le résultat est le même ; on peut abandonner en route', soon.parts.every((p, i) => p.m.pos.every((v, n) => v === ouvert.parts[i].m.pos[n])) && await DU.dressSoon(() => false, base, B, wear) === null);
    const memo = {}, un = DU.dressUp(base, B, wear, { memo }), deux = DU.dressUp(base, B, wear, { memo, open: { outer: true } });
    check('Ouvrir : le pantalon déjà tombé est repris tel quel', !!memo.legs && deux.parts.find((p) => p.key === 'bottom').m.pos.every((v, n) => v === un.parts.find((p) => p.key === 'bottom').m.pos[n]));
    const shoe = sew('chaussure', [{ rings: [...line(6, (t) => [0.02 * t, 0, 0.1 * t, 0.14 - 0.06 * t, 0.045]), ...line(6, (t) => [0.02, 0, 0.1, 0.08 * (1 - t), 0.045 * (1 - t)]).slice(1)] }]), pied = DU.dressUp(base, B, { ...wear, shoes: { item: it('s', 'shoes', 'Baskets'), m: shoe } });
    const jambe = pied.parts.find((p) => p.key === 'bottom'), at = (p, i) => { const k = p.m.E / 32767; return [0, 1, 2].map((c) => p.m.pos[i * 3 + c] * k); }; let perce = 0, pose = 0;
    for (const s of pied.parts.filter((p) => p.key === 'shoes')) { // à chaque hauteur, le contour de la chaussure : aucun point du pantalon n'est dedans
      const S = Array.from({ length: s.m.nv }, (_, i) => at(s, i)), c = [0, 1].map((e) => (s.m.lo[e] + s.m.hi[e]) / 2), dir = ([x, y]) => Math.floor((Math.atan2(y - c[1], x - c[0]) / Math.PI + 1) * 12) % 24, ray = ([x, y]) => Math.hypot(x - c[0], y - c[1]);
      for (let i = 0; i < jambe.m.nv; i++) { const q = at(jambe, i); if (q[2] + pied.half > 0.12 || q[0] * c[0] < 0) continue; const near2 = S.filter((v) => Math.abs(v[2] - q[2]) < 0.012 && dir(v) === dir(q)); if (!near2.length) continue; const e = ray(q) - Math.min(...near2.map(ray)); if (e < -0.008) { perce++; } else if (e < 0.012) pose++; }
    }
    check('Tissu : le pantalon se pose sur la chaussure, sans passer au travers', pose > 200 && perce < pose * 0.02 && jambe.m.lo[2] + pied.half > -0.002, `posés ${pose}, à travers ${perce}`);
    const n = 12, r = 20, rest = new Float32Array(n * r * 3), hold = new Float32Array(n * r); for (let j = 0; j < r; j++) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; rest.set([Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0.5 - j * 0.02], (j * n + i) * 3); if (!j) hold[i] = 1; }
    const P = FA.fall({ P: rest.slice(), rest, on: new Uint8Array(n * r).fill(1), n, r, ring: true, hold, push: (p) => (p[2] < 0.2 ? ((p[2] = 0.2), 1) : 0), steps: 150 }); let long2 = 0, low = 9; for (let i = 0; i < n; i++) { let l = 0; for (let j = 1; j < r; j++) l += Math.hypot(...[0, 1, 2].map((c) => P[(j * n + i) * 3 + c] - P[((j - 1) * n + i) * 3 + c])); long2 = Math.max(long2, l); low = Math.min(low, P[((r - 1) * n + i) * 3 + 2]); }
    check('Tissu : trop long, il touche le sol et fait des plis, sans s’étirer', low >= 0.1999 && low < 0.24 && long2 < 0.38 * 1.06 && P.every(Number.isFinite), `${low.toFixed(3)} ${long2.toFixed(3)}`);
    const fin = FA.refine(wear.top.m), fk = fin.E / 32767; let pire = 0; const bords = new Map(); for (let f = 0; f < fin.nf * 3; f += 3) for (const [x, y] of [[0, 1], [1, 2], [2, 0]]) { const a = fin.idx[f + x], b = fin.idx[f + y]; pire = Math.max(pire, Math.hypot(...[0, 1, 2].map((c) => (fin.pos[a * 3 + c] - fin.pos[b * 3 + c]) * fk))); const key = a < b ? `${a},${b}` : `${b},${a}`; bords.set(key, (bords.get(key) || 0) + 1); }
    check('Tissu : la maille s’affine sans se déchirer', fin.nv > wear.top.m.nv && pire < 0.03 && ![...bords.values()].some((v) => v > 2), `${(pire * 100).toFixed(1)} cm`);
  }
  check('Essayage : une pièce sans type garde un nom juste', (await import(new URL('js/core/drape.js', here))).nameOf({ category: 'bottom' }) === 'le pantalon' && (await import(new URL('js/core/drape.js', here))).nameOf({ category: 'outer' }) === 'la veste' && (await import(new URL('js/core/drape.js', here))).nameOf({ category: 'top' }) === 'le haut' && (await import(new URL('js/core/drape.js', here))).nameOf({ category: 'top', type: 'Chemise' }) === 'la chemise' && (await import(new URL('js/core/drape.js', here))).nameOf({}) === 'la pièce');
  { // le col de la chemise sous le pull
    const CO = await import(new URL('js/core/collar.js', here)), B = MQ.bodyOf(people[1]), rim = (m) => { const n = 32, last = 38 * n + 31; for (let i = last - n + 1; i <= last; i++) m.tag[i * 4 + 2] = 60; return m; }; // le dernier tour dépasse du bord, comme sur les vrais modèles
    check('Col : une chemise ou un polo en a un, pas un t-shirt, ni un col mao', CO.collared(it('a', 'top', 'Chemise')) && CO.collared(it('b', 'top', 'Polo')) && !CO.collared(it('c', 'top', 'T-shirt')) && !CO.collared(it('d', 'top', 'Chemise col mao')) && !CO.collared(it('e', 'outer', 'Surchemise')));
    const set = (type, o = {}) => ({ knit: { item: it('p', 'knit', 'Pull'), m: rim(haut(0.28)) }, top: { item: it('t', 'top', type), m: rim(haut()) }, bottom: wear.bottom, ...o }), high = (R, k) => { const p = R.parts.find((q) => q.key === k), e = p.m.E / 32767; let z = -9; for (let i = 0; i < p.m.nv; i++) if (!p.m.tag[i * 4 + 3] && p.m.tag[i * 4 + 2] > 126) z = Math.max(z, p.m.pos[i * 3 + 2] * e); return z * 100; };
    const dans = DU.dressUp(base, B, set('Chemise')), rond = DU.dressUp(base, B, set('T-shirt')), sorti = DU.dressUp(base, B, set('Chemise'), { open: { col: true } });
    check('Col : sous un pull, celui de la chemise dépasse d’un bon centimètre', dans.can.col === 'flip' && !rond.can.col && high(dans, 'top') - high(dans, 'knit') > 0.5 && high(dans, 'top') - high(dans, 'knit') < 3.5, `${(high(dans, 'top') - high(dans, 'knit')).toFixed(1)} cm`);
    const keys = sorti.parts.map((p) => p.key), col = sorti.parts.find((p) => p.key === 'col');
    check('Col : on peut le sortir, il se pose sur le pull avec son ombre', !dans.parts.some((p) => p.key === 'col') && col?.m.nf > 300 && keys.indexOf('knit') < keys.indexOf('ombre') && keys.indexOf('ombre') < keys.indexOf('col') && col.sink < sorti.parts.find((p) => p.key === 'knit').sink && col.from.pos.length === col.m.pos.length && !col.m.pos.some(Number.isNaN), keys.join());
    // la maille, triangle par triangle : on tire un trait du point du col vers l'extérieur et vers le haut ; s'il la rencontre, c'est qu'il est dessous
    const at = (m, i) => [0, 1, 2].map((c) => (m.pos[i * 3 + c] * m.E) / 32767), pull = sorti.parts.find((p) => p.key === 'knit').m, faces = []; let sous = 0, vus = 0;
    for (let f = 0; f < pull.nf * 3; f += 3) { const t = [0, 1, 2].map((e) => pull.idx[f + e]); if (t.every((i) => !pull.tag[i * 4 + 3] && pull.tag[i * 4 + 2] > 126)) faces.push(t.map((i) => at(pull, i))); }
    const sub = (a, b) => a.map((v, c) => v - b[c]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    for (let i = 0; i < col.m.nv; i += 7) {
      if (col.m.tag[i * 4 + 2] < 130) continue;
      const q = at(col.m, i), r = Math.hypot(q[0], q[1]), d = [(q[0] / r) * 0.707, (q[1] / r) * 0.707, 0.707]; vus++;
      if (faces.some(([a, b, c]) => { if (Math.abs(a[0] - q[0]) > 0.08 || Math.abs(a[1] - q[1]) > 0.08) return false; const u = sub(b, a), v = sub(c, a), h = cross(d, v), k = dot(u, h); if (Math.abs(k) < 1e-9) return false; const s = sub(q, a), x = dot(s, h) / k, w = cross(s, u), y = dot(d, w) / k, l = dot(v, w) / k; return x >= 0 && y >= 0 && x + y <= 1 && l > 0.002 && l < 0.06; })) sous++;
    }
    check('Col : sorti, il ne passe jamais sous la maille', vus > 15 && sous === 0, `${sous} sur ${vus}`);
    const veste = DU.dressUp(base, B, set('Polo', { outer: { item: it('v', 'outer', 'Blouson'), m: rim(haut(0.29)) } }), { open: { col: true, outer: true } }).parts.map((p) => p.key);
    check('Col : sous une veste ouverte, le rabat reste entre le pull et la veste', veste.indexOf('knit') < veste.indexOf('col') && veste.indexOf('col') < veste.indexOf('outer'), veste.join());
  }
  const shot = V.puff(Uint8Array.from({ length: 60 * 70 }, (_, i) => (i % 60 > 10 && i % 60 < 50 ? 255 : 0)), 60, 70, { category: 'top', size: 0.7 }), mixed = DU.dressUp(base, MQ.bodyOf({}), { top: { item: it('x', 'top', 'T-shirt'), m: shot } });
  check('Essayage : une pièce qui n’a qu’une photo se porte aussi', mixed.parts.some((p) => p.key === 'top' && p.m.nf === shot.nf) && mixed.parts.some((p) => p.key === 'body'));

  // les constats, et le poids des vraies mesures
  const me = { body: { height: 177, inseam: 80, chest: 95 }, answers: {} }, mes = (o, measures) => ({ ...o, measures });
  const tee = mes(it('a', 'top', 'T-shirt'), { length: 69, chestW: 53, shoulders: 46 }), longTee = mes(it('b', 'top', 'T-shirt'), { length: 80, chestW: 62, shoulders: 52 }), veste = mes(it('c', 'outer', 'Blouson'), { length: 66, chestW: 57, shoulders: 48 }), jeans = mes(it('d', 'bottom', 'Jean'), { inseam: 80, opening: 20, waistW: 40 });
  const good = DR.tryOn({ top: tee, outer: veste, bottom: jeans }, me), bad = DR.tryOn({ top: longTee, outer: veste, bottom: jeans }, me);
  check('Essayage : un t-shirt trop long et trop large sous la veste se voit et se dit', bad.note <= good.note - 1.5 && bad.tests[0].tone === 'bad' && /dépasse de 14 cm|plus large/.test(bad.tests.map((t) => t.text).join()), `${good.note} ${bad.note} ${bad.tests[0].text}`);
  const guess = { top: it('e', 'top', 'T-shirt', { size: 'XXL', fit: 'Oversize' }), outer: it('f', 'outer', 'Blouson', { size: 'S', fit: 'Ajustée' }), bottom: it('g', 'bottom', 'Jean') };
  check('Essayage : une taille estimée se dit mais ne pèse pas dans le choix des tenues', DR.drapeScore(guess, me) === 0 && !DR.tryOn(guess, me).sure && DR.tryOn(guess, me).missing.length === 3 && DR.drapeScore({ top: longTee, outer: veste, bottom: jeans }, me) < -0.3, String(DR.drapeScore(guess, me)));
  const fix = DR.bestFit({ top: longTee, outer: veste, bottom: jeans }, { top: [longTee, tee], outer: [veste] }, me, () => 7), stay = DR.bestFit({ top: longTee, outer: veste, bottom: jeans }, { top: [tee] }, me, (x) => (x.top === tee ? 5 : 7));
  { // une longueur inventée ne fait pas dépasser le t-shirt ; deux vraies mesures, si
    const s = (length, real) => ({ length, real: real ? { length: true } : {} }), k = ['top', 'knit', 'outer'];
    const est = DU.drawnLengths([s(72), s(68), s(62)], k), vrai = DU.drawnLengths([s(72, 1), s(68, 1), s(62, 1)], k);
    check('Essayage : le t-shirt ne dépasse que si ses vraies mesures le disent', est.top < est.knit && est.knit <= est.outer + 1.5 && vrai.top === 72 && vrai.knit === 68 && vrai.outer === 62 && !DR.tryOn(guess, me).tests.some((t) => /dépasse/.test(t.text) && !t.real), JSON.stringify(est));
  }
  check('Essayage : il trouve la pièce qui tomberait mieux, jamais au prix d’une tenue moins réussie', fix?.to === tee && fix.slot === 'top' && fix.note === good.note && stay === null);
}

// ---------- Le récap du mois ----------
{
  const W = await import('../js/core/wrap.js');
  const C = { noir: ['Noir', '#1d1d1f'], marine: ['Marine', '#1f2a44'], blanc: ['Blanc', '#ffffff'], denim: ['Denim', '#344f74'] };
  const it = (id, category, c, o = {}) => ({ id, name: id, category, status: 'active', colors: [{ name: C[c][0], hex: C[c][1] }], createdAt: Date.parse('2026-01-10'), ...o });
  const items = [it('tee', 'top', 'blanc'), it('chemise', 'top', 'marine'), it('jean', 'bottom', 'denim'), it('noir', 'bottom', 'noir'), it('veste', 'outer', 'noir'), it('pull', 'knit', 'marine'), it('short', 'bottom', 'marine', { seasons: ['été'] }), it('ceinture', 'accessory', 'noir'), it('neuf', 'knit', 'noir', { createdAt: Date.parse('2026-11-28') }), it('donne', 'top', 'noir', { status: 'archived' })];
  const day = (date, ids, stars, o = {}) => ({ id: date, date, status: 'worn', ids: [...ids, 'ceinture'], stars, ...o });
  const nov = [day('2026-11-02', ['tee', 'jean', 'veste'], 4), day('2026-11-04', ['chemise', 'noir'], 2), day('2026-11-09', ['tee', 'jean'], 5), day('2026-11-16', ['chemise', 'jean', 'veste'], 0), day('2026-11-20', ['tee', 'jean'], 5)];
  const outfits = [...nov, day('2026-10-03', ['pull', 'noir'], 5), { ...day('2026-11-30', ['pull', 'noir'], 5), status: 'planned' }].reverse(), note = (o) => (o.date === '2026-11-09' ? 9 : 7);
  const w = W.monthWrap({ month: '2026-11', outfits, items, note });
  check('Récap : la tenue préférée et la moins aimée suivent tes étoiles, la note de l’app départage', w.count === 5 && w.fav.outfit.date === '2026-11-09' && w.fav.by === 'stars' && w.least.outfit.date === '2026-11-04' && w.least.stars === 2, `${w.fav.outfit.date} ${w.least.outfit.date}`);
  check('Récap : le plus porté est un vêtement, pas la ceinture de tous les jours', w.most.item.id === 'jean' && w.most.n === 4 && w.most.dates.length === 4);
  check('Récap : le moins porté est une pièce de saison, ni neuve, ni donnée', w.idle.item.id === 'pull' && w.idle.n === 0 && w.idle.last === '2026-10-03' && w.idle.others === 0, w.idle.item.id);
  check('Récap : les couleurs principales du mois et le duo le plus porté', w.colors[0].name === 'Denim' && w.colors[0].share === 33 && w.duo.n === 3 && w.duo.items.map((i) => i.id).sort().join() === 'jean,tee', JSON.stringify(w.colors));
  const plain = W.monthWrap({ month: '2026-11', outfits: outfits.map((o) => ({ ...o, stars: 0 })), items, note });
  check('Récap : sans étoiles, il le dit et prend la note de l’app', plain.fav.by === 'note' && plain.fav.outfit.date === '2026-11-09' && plain.least.by === 'note' && plain.least.outfit !== plain.fav.outfit);
  const best = W.monthWrap({ month: '2026-11', outfits: nov.map((o) => ({ ...o, stars: 5 })), items, note });
  check('Récap : que des tenues adorées, aucune « moins aimée » inventée', !best.least && best.fav.stars === 5);
  check('Récap : annoncé du dernier jour du mois au 7 du suivant, une seule fois', W.wrapDue(outfits, '2026-11-29') === null && W.wrapDue(outfits, '2026-11-30') === '2026-11' && W.wrapDue(outfits, '2026-12-07') === '2026-11' && W.wrapDue(outfits, '2026-12-08') === null && W.wrapDue(outfits, '2026-12-02', '2026-11') === null && W.wrapDue(outfits, '2026-12-02', '2026-10') === '2026-11');
  check('Récap : un mois avec moins de 4 tenues n’en a pas', W.monthWrap({ month: '2026-10', outfits, items, note }) === null && W.wrapMonths(outfits, '2026-12-20').join() === '2026-11' && W.wrapDue([day('2026-12-01', ['tee', 'jean'], 5)], '2026-12-31') === null);
}

// Un style plein écran ne sert qu'à un seul composant : réutilisé ailleurs, il poserait une plaque invisible sur la page
{
  const fs = await import('node:fs'), css = fs.readFileSync(new URL('css/app.css', here), 'utf8').replace(/\/\*[^]*?\*\//g, '');
  const big = [...css.matchAll(/(?<=^|\})\s*\.([a-z][\w-]*)\s*\{([^}]*)\}/g)].filter((m) => /position:\s*fixed/.test(m[2]) && /inset:\s*0/.test(m[2])).map((m) => m[1]);
  const code = fs.readdirSync(new URL('js/ui/', here)).filter((f) => f.endsWith('.js')).map((f) => [f, fs.readFileSync(new URL('js/ui/' + f, here), 'utf8')]);
  const uses = (n) => code.flatMap(([f, t]) => [...t.matchAll(/class=(?:"([^"]*)"|\$\{[`']([^`']*)[`'])/g)].filter((m) => (m[1] ?? m[2]).split(/\s+/).includes(n)).map(() => f));
  const twice = big.filter((n) => new Set(uses(n)).size > 1);
  check('Écrans : aucun style plein écran ne déborde sur une fiche', big.length >= 4 && big.includes('recap') && uses('recap').length === 1 && !twice.length && !big.includes('wrap'), `${big} / ${twice}`);
}

console.log(failed ? `\n${failed} échec(s)` : '\nTout est bon.');
process.exit(failed ? 1 : 0);
