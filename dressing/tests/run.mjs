// Vérifications rapides, sans dépendance : node dressing/tests/run.mjs
process.env.TZ = 'Europe/Paris';
const here = new URL('..', import.meta.url);
const { recommend, learn, emptyMemory } = await import(new URL('js/core/engine.js', here));
const { demoItems } = await import(new URL('js/core/demo.js', here));
const { manualWeather } = await import(new URL('js/core/weather.js', here));
const { eventsOn } = await import(new URL('js/core/ics.js', here));
const { evaluatePurchase, wardrobeGaps } = await import(new URL('js/core/shopping.js', here));
const W = await import(new URL('notifier/worker.js', here));
const { styleAnalysis } = await import(new URL('js/core/style.js', here));
const { parseRef, splitRefs } = await import(new URL('js/core/refs.js', here));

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
