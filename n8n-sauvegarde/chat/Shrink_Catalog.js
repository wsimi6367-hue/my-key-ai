// Étape 2 de la recherche : le SYSTÈME cherche dans TOUTES les annonces (lieu, type, budget, pièces, meublé…), l'IA présente.
const cat = $input.first().json || {};
const g = $('Guard And Prepare').first().json || {};
const listings = Array.isArray(cat.listings) ? cat.listings : [];
const n = v => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ');
const msg = ' ' + n(g.message) + ' ';
const recentClient = String(g.transcript || '').split('\n').filter(l => l.startsWith('Client')).slice(-3).map(l => l.replace(/^Client : /, ''));
// Les critères du dernier message priment ; les messages précédents complètent ce qui manque (« et à Riviera ? », « moins cher »).
const texts = [msg, ...recentClient.reverse().map(t => ' ' + n(t) + ' ')];
const profilCommune = n((String(g.profil || '').match(/cherche en priorité : ([^.]+)/) || [])[1] || '');
const firstHit = f => { for (const t of texts) { const r = f(t); if (r != null && !(r instanceof Set && !r.size)) return r; } return null; };
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = s => new RegExp('(^|[^a-z0-9])' + esc(n(s)).replace(/[-\s]+/g, '[-\\s]*') + '($|[^a-z0-9])');

// --- Ville
const CITIES = [['Grand-Bassam', /bassam/], ['Assinie', /assinie/], ['Yamoussoukro', /yamoussoukro|yakro/], ['Jacqueville', /jacqueville/], ['Bonoua', /bonoua/], ['Dabou', /\bdabou\b/], ['Sikensi', /sikensi/], ['Fresco', /fresco/], ['Sassandra', /sassandra/], ['San-Pédro', /san.?pedro/], ['Bouaké', /bouake/], ['Korhogo', /korhogo/], ['Abidjan', /abidjan|cocody|yopougon|yop\b|abobo|marcory|koumassi|plateau|treichville|adjame|attecoube|port.?bouet|riviera|angre|bingerville|songon|anyama|faya|palmeraie|zone ?4|bietry|vridi|gonzague/]];
const villes = firstHit(t => new Set(CITIES.filter(([, re]) => re.test(t)).map(([v]) => v))) || new Set();

// --- Lieux précis : vocabulaire tiré des annonces elles-mêmes (communes, zones, quartiers) + quelques alias.
const GENERIC = /^(autre|non precise|centre|cite|village|extension|residence|nord|sud|est|ouest)$/;
const places = new Map(); // nom normalisé -> niveau
const addPlace = (name, level) => { const k = n(name).trim(); if (k.length >= 4 && !GENERIC.test(k) && !/autre/.test(k)) { const prev = places.get(k); const rank = { commune: 1, zone: 2, quartier: 3 }; if (!prev || rank[level] > rank[prev]) places.set(k, level); } };
for (const b of listings) { if (b.commune) addPlace(b.commune, 'commune'); if (b.zone) addPlace(b.zone, 'zone'); if (b.quartier) addPlace(b.quartier, 'quartier'); }
const ALIAS = [['yop', 'yopougon'], ['2 plateaux', 'deux plateaux'], ['2plateaux', 'deux plateaux'], ['bingerville', 'bingerville'], ['port bouet', 'port-bouet'], ['zone 4', 'zone 4']];
const askedPlaces = firstHit(t => {
  const hits = [];
  for (const [k, level] of places) if (wordRe(k).test(t)) hits.push({ k, level });
  for (const [a, k] of ALIAS) if (wordRe(a).test(t) && !hits.some(h => h.k === n(k))) hits.push({ k: n(k), level: places.get(n(k)) || 'zone' });
  // on garde le nom le plus précis : « angre chateau » plutôt que « angre » seul
  const kept = hits.filter(h => !hits.some(o => o !== h && o.k.length > h.k.length && o.k.includes(h.k)));
  return kept.length ? new Set(kept.map(h => h.k + '|' + h.level)) : null;
}) || new Set();
const askedList = [...askedPlaces].map(s => { const [k, level] = s.split('|'); return { k, level }; });
const bText = b => n([b.titre, b.repere, b.quartier, b.zone, b.commune].join(' '));
const placeLevelMatch = (b, p) => {
  const fields = [b.commune, b.zone, b.quartier].filter(Boolean).map(n);
  // commune, zone ou quartier de l'annonce = le lieu demandé, ou le contient (« Riviera Faya » pour « Riviera »)
  if (fields.some(x => x === p.k || wordRe(p.k).test(x))) return true;
  // la commune de l'annonce contredit le lieu demandé
  const c = parentCommune(p);
  if (c && b.commune && n(b.commune) !== c) return false;
  // l'annonce a déjà une valeur précise et différente au niveau demandé
  const val = p.level === 'commune' ? b.commune : p.level === 'zone' ? b.zone : b.quartier;
  if (val) return false;
  // sinon on regarde le titre et le repère
  return wordRe(p.k).test(n([b.titre, b.repere].join(' ')));
};
// commune « parente » d'un lieu demandé (pour élargir prudemment : même commune)
const parentCommune = p => { if (p.level === 'commune') return p.k; const b = listings.find(x => n(p.level === 'zone' ? x.zone : x.quartier) === p.k); return b ? n(b.commune) : null; };
const parentZone = p => { if (p.level !== 'quartier') return null; const b = listings.find(x => n(x.quartier) === p.k); return b && b.zone ? n(b.zone) : null; };

// Communes voisines (pour proposer des alternatives quand le lieu demandé n'a pas assez d'annonces)
const NEIGH = { 'bingerville': ['cocody'], 'cocody': ['bingerville', 'plateau', 'adjame', 'abobo'], 'yopougon': ['attecoube', 'songon'], 'songon': ['yopougon'], 'anyama': ['abobo'], 'abobo': ['anyama', 'cocody', 'adjame'], 'adjame': ['plateau', 'abobo', 'attecoube', 'cocody'], 'plateau': ['adjame', 'cocody', 'treichville', 'attecoube'], 'attecoube': ['adjame', 'yopougon', 'plateau'], 'treichville': ['marcory', 'plateau', 'koumassi'], 'marcory': ['treichville', 'koumassi'], 'koumassi': ['marcory', 'port-bouet', 'treichville'], 'port-bouet': ['koumassi', 'marcory'] };
const neighbourOf = b => { if (!askedList.length || !b.commune) return false; const bc = n(b.commune); return askedList.some(p => { const c = parentCommune(p); return c && (NEIGH[c] || []).includes(bc); }); };

// --- Type de bien
const TYPES = [
  ['Studio', /\bstudios?\b/],
  ['Chambre', /\bchambres? salon\b|\bentree couchee\b|\bchambre simple\b/],
  ['Appartement', /\bap+art|\b0?\d\s*pieces?\b/],
  ['Appartement meublé', /\bap+art\w* meubles?\b/],
  ['Villa', /\bvillas?\b|\btownhouse|\bimmeuble/],
  ['Duplex', /\bduplex|\btriplex/],
  ['Maison', /\bmaisons?\b|\bbasse\b/],
  ['Terrain', /\bterrains?\b|\blots?\b|\bparcelles?\b/],
  ['Bureau', /\bbureaux?\b/],
  ['Magasin / local commercial', /\bmagasins?\b|\bboutiques?\b|\blocal commercial\b|\blocaux commerciaux\b|\bespaces? commerciaux?\b|\bcommerce\b/],
  ['Entrepôt', /\bentrepots?\b|\bhangars?\b/],
  ['Espace événementiel', /\bevenement|\bmariage|\bceremonie|\bsalle des fetes|\bfete\b/],
  ['Espace plein air', /\bplein air\b|\bjardin pour\b/],
  ['Résidence meublée / hôtel', /\bhotel|\bresidence meublee|\bappart.?hotel/],
  ['Salle de réunion / conférence', /\breunion\b|\bconference\b|\bseminaire/],
];
const types = firstHit(t => new Set(TYPES.filter(([, re]) => re.test(t)).map(([x]) => x))) || new Set();
if (types.has('Villa') || types.has('Duplex')) { types.add('Villa'); types.add('Duplex'); }
if (types.has('Appartement meublé')) { types.add('Appartement'); }

// --- Location / vente
const txOf = t => {
  if (/\bachet|\bachat\b|\bvendre\b|\ba vendre\b|\bvente\b/.test(t)) return 'Vente';
  if (/\bnuits?\b|\bnuitee|\bjournee\b|\bpar jour\b|\bweek.?end\b|\bun sejour\b|\bpour un sejour\b|\bvacances\b|\bcourte duree\b|\bquelques jours\b/.test(t)) return 'Location courte durée';
  if (/\blou(er|e|ez)\b|\blocation\b|\bloyer\b|\bmensuel|\bpar mois\b/.test(t)) return 'Location longue durée';
  return null;
};
let tx = firstHit(txOf);
// Meublé : seulement si le client le demande. Sinon on ne mélange jamais les meublés (souvent à la nuit) avec les locations classiques.
const meuble = firstHit(t => /\bnon meubl|\bvides?\b/.test(t) ? 'Non' : (/\bmeubl/.test(t) ? 'Oui' : null));
const wantsMeuble = meuble === 'Oui';
if (wantsMeuble && types.has('Appartement')) types.add('Appartement meublé');
const isMeuble = b => b.meuble === 'Oui' || /meubl/i.test(b.type || '') || (/\bmeubl/.test(n(b.titre)) && !/non meubl/.test(n(b.titre))) || b.type === 'Résidence meublée / hôtel';
const COURTE = b => /Journalier|Hebdomadaire/.test(b.periodicite || '') || /\/\s*(jour|nuit)|par (jour|nuit)|nuitee|demi.?journee|week.?end/.test(n(b.titre));

// --- Budget : « 60000F », « 60 000 », « 60k », « 60 mille », « 1,5 million », « 13M », « entre 50 et 80 mille », « max 100 000 »
const money = t => {
  const out = [];
  const re = /(\d{1,3}(?:[ .  ]\d{3})+|\d+(?:[.,]\d+)?)\s*(millions?|million|mil+e|k\b|m\b|f\b|fcfa|cfa|francs?|frs?\b)?/g;
  let m;
  while ((m = re.exec(t))) {
    const raw = m[1]; const unit = (m[2] || '').trim();
    const after = t.slice(re.lastIndex, re.lastIndex + 12);
    if (/^\s*(pieces?|chambres?|p\b|ch\b|m2|m²|metres?|personnes?|pers|nuits?|jours?|mois|ans?|etages?|studios?|villas?|apparts?|appartements?|biens?|maisons?|duplex|terrains?|lots?|sdb|salles?)/.test(after) && !unit) continue;
    let v = Number(/[ .  ]\d{3}/.test(raw) ? raw.replace(/[ .  ]/g, '') : raw.replace(',', '.'));
    if (!Number.isFinite(v)) continue;
    if (/^million/.test(unit) || unit === 'm') v *= 1e6; else if (/^mil+e$/.test(unit) || unit === 'k') v *= 1e3;
    if (v >= 5000) out.push({ v, i: m.index });
  }
  return out;
};
const budgetOf = t => {
  const ms = money(t); if (!ms.length) return null;
  const between = t.match(/entre\s+(.+?)\s+et\s+(.+?)(?:\s|$)/);
  if (ms.length >= 2 && /entre|de .* a /.test(t)) { const a = Math.min(ms[0].v, ms[1].v), b = Math.max(ms[0].v, ms[1].v); return { min: a, max: b }; }
  const v = ms[0].v;
  const before = t.slice(Math.max(0, ms[0].i - 25), ms[0].i);
  if (/(au moins|minimum|plus de|a partir de)\s*$/.test(before)) return { min: v, max: null };
  return { min: null, max: v };
};
const budget = firstHit(budgetOf);
// Sans précision : un budget de plusieurs millions = achat ; sinon un loyer au mois (pas la nuitée).
if (!tx && budget && (budget.max || budget.min) >= 5e6 && !types.has('Espace événementiel')) tx = 'Vente';
if (!tx && budget && !wantsMeuble && !types.has('Espace événementiel') && !types.has('Salle de réunion / conférence') && !types.has('Résidence meublée / hôtel')) tx = 'Location longue durée';

// --- Pièces / chambres / nombre de biens demandés
const pieces = firstHit(t => { const m = t.match(/\b0?(\d)\s*pieces?\b/); return m ? +m[1] : null; });
const chambres = firstHit(t => { const m = t.match(/\b0?(\d)\s*chambres?\b(?! salon)/); return m ? +m[1] : null; });
let wanted = (() => {
  const m = msg.match(/\b(\d{1,2})\s+(?:\w+\s+)?(studi\w*|vill\w*|ap+art\w*|biens?|maisons?|duplex|terrains?|chambres? salon|magasins?|bureaux?|annonces?|options?|propositions?|logements?|lots?|locaux|entrepots?|residences?)\b/) || msg.match(/\b(?:donne|montre|propose|trouve|envoie|cherche|veux|voudrais|faut)\w*\s+(?:moi\s+|nous\s+)?(\d{1,2})\s+(?![0-9])(?!pieces?|chambres?|mois|jours?|nuits?|ans?|m2)/);
  if (m && +m[1] >= 1 && +m[1] <= 99) return Math.min(50, +m[1]);
  if (/\b(tous|toutes)\b/.test(msg)) return 50;
  if (/\b(d.?autres|encore|suivant|suivantes|la suite)\b/.test(msg)) return 12;
  return 6;
})();

// « encore », « d'autres » : on ne repropose pas les annonces déjà montrées dans la conversation.
const more = /\b(encore|d.?autres|autres?|suivant|suivantes|la suite)\b/.test(msg);
const shown = new Set(more ? (String(g.transcript || '').match(/BIEN-\d+(?:-\d+)?/g) || []) : []);
// --- Notation de chaque annonce
const priceOk = b => {
  if (!budget) return 'ok';
  if (b.prix == null) return 'inconnu';
  if ((budget.max == null || b.prix <= budget.max) && (budget.min == null || b.prix >= budget.min)) return 'ok';
  if (budget.max != null && b.prix <= budget.max * 1.15 && (budget.min == null || b.prix >= budget.min)) return 'proche';
  return 'non';
};
// Le « Type de bien » du Sheet n'est pas toujours écrit comme dans le menu (« boutique », « local commercial », « Villa duplex »…) :
// on le reconnaît avec les mêmes mots que la demande du client.
const typeOk = b => {
  if (!types.size || types.has(b.type)) return true;
  const t = ' ' + n(b.type) + ' ';
  return TYPES.some(([x, re]) => types.has(x) && re.test(t));
};
const txOk = b => {
  if (!tx) return true;
  if (tx === 'Location longue durée') return b.typeTx !== 'Vente' && b.typeTx !== 'Location courte durée' && !COURTE(b);
  if (tx === 'Location courte durée') return b.typeTx === tx || COURTE(b);
  return b.typeTx === tx || (!b.typeTx && b.transaction === 'Vente');
};
const villeOk = b => !villes.size || villes.has(b.ville) || (!b.ville && !b.commune);
const placeScore = b => { // 3 = lieu exact, 2 = même zone, 1 = même commune, 0 = ailleurs
  if (!askedList.length) return 3;
  let best = 0;
  for (const p of askedList) {
    if (placeLevelMatch(b, p)) return 3;
    const z = parentZone(p); if (z && n(b.zone) === z) best = Math.max(best, 2);
    const c = parentCommune(p); if (c && n(b.commune) === c) best = Math.max(best, 1);
  }
  return best;
};
// 'ok' = conforme, 'inconnu' = non précisé dans l'annonce, 'non' = différent
const specOf = b => {
  const t = n(b.titre + ' ' + (b.description || ''));
  let st = 'ok';
  const chk = (want, val, re) => {
    if (want == null) return;
    let v = val;
    if (v == null) { const m = t.match(re); if (m) v = +m[1]; }
    if (v == null) { if (st === 'ok') st = 'inconnu'; return; }
    if (v !== want) st = 'non';
  };
  chk(pieces, b.pieces, /\b(\d)\s*pieces?\b/);
  chk(chambres, b.chambres, /\b(\d)\s*chambres?\b/);
  if (meuble === 'Oui' && !isMeuble(b)) st = 'non';
  if (meuble !== 'Oui' && tx !== 'Location courte durée' && isMeuble(b) && !types.has('Résidence meublée / hôtel')) st = 'non';
  return st;
};
const scored = [];
for (const b of listings) {
  if (shown.has(b.id)) continue;
  if (!typeOk(b) || !txOk(b)) continue;
  const ps = placeScore(b); const pr = priceOk(b); const sp = specOf(b);
  if (!villeOk(b) && ps < 3) continue;
  if (sp === 'non') continue;
  let tier;
  if (ps === 3 && pr === 'ok' && sp === 'ok') tier = 1;                 // correspond à tout
  else if (ps === 3 && (pr === 'ok' || pr === 'inconnu')) tier = 2;     // tout, mais prix ou nombre de pièces à confirmer
  else if (ps >= 1 && pr === 'ok') tier = 3;                            // même zone / commune, budget respecté
  else if (ps === 3 && pr === 'proche') tier = 4;                       // budget dépassé de 15 % au plus
  else if (ps >= 1 && pr !== 'non') tier = 5;
  else if (ps === 0 && neighbourOf(b) && pr === 'ok' && sp === 'ok') tier = 6;                        // commune voisine, dans le budget
  else if (ps === 3 && budget && budget.max != null && b.prix != null && b.prix <= budget.max * 1.5 && (budget.min == null || b.prix >= budget.min)) tier = 7; // même lieu, plus cher
  else continue;
  scored.push({ b, tier, ps });
}
// listings est déjà trié du plus récent au plus ancien : on garde cet ordre à l'intérieur de chaque niveau.
scored.sort((x, y) => (x.tier - y.tier) || (y.ps - x.ps));
let pick = scored.map(s => s.b);
let exact = scored.filter(s => s.tier === 1).map(s => s.b.id);
const exactPrixAConfirmer = scored.filter(s => s.tier === 2).map(s => s.b.id);
// Aucun critère compris ou rien trouvé : on revient aux plus récentes (filtre ville / type si possible).
if (!pick.length) pick = listings.filter(b => villeOk(b) && typeOk(b)).concat(listings.filter(b => !(villeOk(b) && typeOk(b))));
if (profilCommune && !askedList.length) pick = [...pick.filter(b => n(b.commune) === profilCommune), ...pick.filter(b => n(b.commune) !== profilCommune)];
// --- Lien direct vers un bien (« … (BIEN-1234) ») : ce bien d'abord, puis quelques biens similaires.
const askedIds = [...new Set(String(g.message || '').toUpperCase().match(/BIEN-\d{1,6}/g) || [])].slice(0, 5);
let idNote = '';
const reqLabel = {};
if (askedIds.length) {
  const byIdL = Object.fromEntries(listings.map(b => [String(b.id).toUpperCase(), b]));
  const autres = Array.isArray(cat.autres) ? cat.autres : [];
  const requested = [], notes = [];
  for (const id of askedIds) {
    const b = byIdL[id];
    if (b) { requested.push(b); continue; }
    const o = autres.find(x => x.id === id);
    notes.push(o ? id + ' (« ' + o.titre + ' ») n\'est plus disponible : statut « ' + o.statut + ' »' : id + ' est introuvable dans nos annonces');
  }
  const sameMeuble = (a, b) => isMeuble(a) === isMeuble(b);
  const similarTo = ref => listings.filter(b => b.id !== ref.id && !requested.includes(b)
    && n(b.type) === n(ref.type) && (!ref.commune || n(b.commune) === n(ref.commune)) && (b.typeTx || '') === (ref.typeTx || '') && sameMeuble(b, ref)
    && (!ref.prix || !b.prix || (b.prix >= ref.prix * 0.7 && b.prix <= ref.prix * 1.3))).slice(0, 3);
  let similar = [];
  for (const r of requested) similar.push(...similarTo(r));
  if (!requested.length && notes.length) {
    // Bien loué ou introuvable : on propose des biens proches d'après son titre (critères déjà compris plus haut).
    similar = pick.filter(b => !askedIds.includes(String(b.id).toUpperCase())).slice(0, 6);
  }
  similar = [...new Set(similar)];
  requested.forEach(b => { reqLabel[b.id] = '★ BIEN DEMANDÉ'; });
  similar.forEach(b => { if (!reqLabel[b.id]) reqLabel[b.id] = 'similaire au bien demandé'; });
  pick = [...requested, ...similar, ...pick.filter(b => !requested.includes(b) && !similar.includes(b))];
  exact = requested.map(b => b.id);
  if (!/\b(\d{1,2})\s+(studi|vill|ap+art|biens?|maisons?|terrains?)/.test(msg)) wanted = Math.max(1, requested.length + similar.length);
  idNote = ' LIEN DIRECT : le client demande ' + askedIds.join(', ') + '. ' + (requested.length ? 'Présente d\'abord le(s) bien(s) « ★ BIEN DEMANDÉ » avec ses détails (prix, conditions, contact si indiqué), puis les biens similaires. ' : '') + (notes.length ? notes.join(' ; ') + ' : dis-le clairement et propose les biens similaires. ' : '');
}
pick = pick.slice(0, 120);
const tierOf = Object.fromEntries(scored.map(s => [s.b.id, s.tier]));
const LABEL = { 1: '★ CORRESPOND', 2: '★ correspond, prix ou détails à confirmer', 3: 'lieu voisin', 4: 'un peu au-dessus du budget', 5: 'approchant', 6: 'commune voisine, dans le budget', 7: 'même lieu mais plus cher que le budget' };
const cut = (s, k) => { s = String(s || ''); return s.length > k ? s.slice(0, k) + '…' : s; };
const lines = pick.map((b, k) => ['#' + (k + 1), b.id, reqLabel[b.id] || LABEL[tierOf[b.id]] || '', b.publie ? 'publié ' + b.publie : '', b.typeTx || b.transaction, b.type, b.standing, cut(b.titre, 90), [b.ville, b.commune, b.zone, b.quartier].filter((x, i, a) => x && a.indexOf(x) === i).join(' / ') || 'lieu non précisé', cut(b.repere, 50), b.prix != null ? b.prix + ' FCFA' : 'prix à confirmer', b.periodicite, cut(b.conditions, 50), [b.pieces != null ? b.pieces + ' p' : '', b.chambres != null ? b.chambres + ' ch' : '', b.sdb != null ? b.sdb + ' sdb' : '', b.capacite ? b.capacite + ' pers.' : ''].filter(Boolean).join(' '), b.meuble === 'Oui' ? 'meublé' : '', cut(b.equipements, 70), cut(b.description, 90)].filter(Boolean).join(' | '));
const fmt = v => Math.round(v).toLocaleString('fr-FR').replace(/ | /g, ' ');
const critParts = [
  types.size ? 'type : ' + [...types].join('/') : '',
  askedList.length ? 'lieu : ' + askedList.map(p => p.k.replace(/(^|[\s-])\S/g, c => c.toUpperCase())).join(', ') : (villes.size ? 'ville : ' + [...villes].join('/') : ''),
  tx || '',
  budget ? 'budget : ' + (budget.min != null ? 'à partir de ' + fmt(budget.min) + ' ' : '') + (budget.max != null ? "jusqu'à " + fmt(budget.max) : '') + ' FCFA' : '',
  pieces != null ? pieces + ' pièces' : '', chambres != null ? chambres + ' chambres' : '', meuble === 'Oui' ? 'meublé' : (tx === 'Location courte durée' ? '' : 'non meublé'),
].filter(Boolean);
const head = '(Recherche faite par le système dans les ' + listings.length + ' annonces disponibles. Critères compris : ' + (critParts.join(', ') || 'aucun') + '. Annonces qui respectent TOUS les critères (★ CORRESPOND) : ' + exact.length + (exactPrixAConfirmer.length ? ' ; qui les respectent mais avec prix ou détails à confirmer : ' + exactPrixAConfirmer.length : '') + '. Nombre de biens à proposer : ' + wanted + '. Les meublés ne sont proposés que si le client demande un meublé ou une location à la nuit / au séjour.' + idNote + ')\n';
return [{ json: { ...cat, catalog: lines.length ? head + lines.join('\n') : (cat.catalog || '(aucun bien disponible pour le moment)'), preselection: pick.length, search: { exact, exactPrixAConfirmer: askedIds.length ? Object.keys(reqLabel).filter(id => reqLabel[id] !== '★ BIEN DEMANDÉ') : exactPrixAConfirmer, wanted, criteres: critParts, filled: [...new Set([...Object.keys(reqLabel), ...scored.filter(s => s.tier !== 4 && s.tier !== 5).map(s => s.b.id)])].slice(0, 60) } } }];
