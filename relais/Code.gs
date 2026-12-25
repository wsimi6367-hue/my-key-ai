// My Key AI — chat complet dans Google Apps Script (remplace n8n depuis le 12/12/2026).
// Projet Apps Script « My Key AI relais » (Application Web, exécutée en tant que propriétaire, accès : tout le monde).
// L'appli appelle cette adresse (CONFIG.relayUrl) : il faut garder la MÊME adresse en publiant une « Nouvelle version »
// du déploiement existant (Déployer > Gérer les déploiements > crayon > Version : Nouvelle version).
//
// Réglages (Paramètres du projet > Propriétés du script) :
//   GEMINI_API_KEY : clé API Gemini (Google AI Studio). OBLIGATOIRE. Jamais dans le code ni sur GitHub.
//   MODE           : facultatif. « n8n » = renvoyer les messages au workflow n8n comme avant (retour à n8n plus tard).
//   GEMINI_MODEL   : facultatif (défaut gemini-3-flash-preview).
//
// Étapes (identiques au workflow n8n « My Key AI – Chat », code repris tel quel) :
// contrôle du message → lecture de l'onglet Biens → téléphones « #ERROR! » → catalogue → recherche (« Shrink ») → Gemini → mise en forme.
// Si Gemini échoue (quota, panne), les meilleures annonces trouvées par le système sont renvoyées (source « secours »).

var SHEET_ID = '10gUFQ44l1SUuitSkhM0uYSMCtsmrJbXk7lHITNVbqAY';
var N8N_URL = 'https://appn8ncloud81.app.n8n.cloud/webhook/mykey-chat';
var MAX_ROWS = 10000;

function doPost(e) {
  var body = (e && e.postData && e.postData.contents) || '{}';
  var props = PropertiesService.getScriptProperties();
  if (String(props.getProperty('MODE') || '').toLowerCase() === 'n8n') return relaisN8n_(body);
  var input;
  try { input = JSON.parse(body); } catch (err) { input = {}; }
  try {
    return sortie(JSON.stringify(repondre_(input)));
  } catch (err) {
    console.error('Chat en erreur : ' + (err && err.stack || err));
    return sortie(JSON.stringify({ error: 'assistant', status: 500 }));
  }
}

function doGet(e) {
  if (e && e.parameter && e.parameter.action === 'nouveautes') return sortie(JSON.stringify(nouveautes_()));
  return sortie(JSON.stringify({ ok: true, service: 'My Key AI', mode: PropertiesService.getScriptProperties().getProperty('MODE') || 'apps-script' }));
}

// Rangée « Nouveautés » de l'écran d'accueil (GET ?action=nouveautes) : les 12 derniers biens Disponibles, sans IA (pas de quota Gemini).
// Mise en cache 15 minutes pour ne pas relire le Sheet à chaque visiteur.
function nouveautes_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('nouveautes_v1');
  if (hit) return JSON.parse(hit);
  var lu = lireBiens_();
  var catalogue = buildCatalog_(recoverPhones_(lu.sheet, lu.phones));
  var liste = (catalogue.listings || []).filter(function (b) { return b.url && b.titre; }).slice(0, 12);
  var out = { listings: liste, total: catalogue.count || 0, generatedAt: new Date().toISOString() };
  try { cache.put('nouveautes_v1', JSON.stringify(out), 900); } catch (err) { /* trop gros pour le cache : tant pis */ }
  return out;
}

function sortie(texte) {
  return ContentService.createTextOutput(texte).setMimeType(ContentService.MimeType.JSON);
}

// Ancien fonctionnement : simple relais vers n8n (MODE = n8n).
function relaisN8n_(body) {
  try {
    var res = UrlFetchApp.fetch(N8N_URL, { method: 'post', contentType: 'application/json', payload: body, muteHttpExceptions: true });
    var code = res.getResponseCode();
    if (code >= 200 && code < 300) return sortie(res.getContentText());
    return sortie(JSON.stringify({ error: 'assistant', status: code }));
  } catch (err) {
    return sortie(JSON.stringify({ error: 'relais', message: String(err) }));
  }
}

// ---------- Déroulé complet d'une réponse ----------
function repondre_(input) {
  var g = guardAndPrepare_(input);
  if (g.blocked) return { reply: g.reply, listings: [] };
  // « Donne-moi 10 clients qui cherchent un studio à Angré » : recherche dans le Sheet des clients (Clients.gs), réservée aux comptes autorisés.
  if (estDemandeClients_(g.message, g.transcript)) return chercherClients_(input, g);
  var lu = lireBiens_();
  var sheet = recoverPhones_(lu.sheet, lu.phones);
  var catalogue = buildCatalog_(sheet);
  var reduit = shrinkCatalog_(catalogue, g);
  var sortieIA = appelGemini_(g, reduit);
  return shapeReply_({ output: sortieIA }, catalogue, reduit);
}

// Limite : 80 messages par session et 3000 au total par jour (comme dans n8n).
function compterMessage_(sid) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(5000); } catch (e) { return true; }
  try {
    var cache = CacheService.getScriptCache();
    var day = Utilities.formatDate(new Date(), 'Africa/Abidjan', 'yyyy-MM-dd');
    var kS = 'n_' + day + '_' + sid, kT = 'n_' + day + '_total';
    var nS = Number(cache.get(kS) || 0) + 1, nT = Number(cache.get(kT) || 0) + 1;
    cache.put(kS, String(nS), 21600); cache.put(kT, String(nT), 21600);
    return nS <= 80 && nT <= 3000;
  } finally { lock.releaseLock(); }
}

// Lecture de l'onglet Biens (valeurs brutes, dates écrites jj/mm/aaaa hh:mm:ss) + formules des colonnes W:X (téléphones).
function lireBiens_() {
  try {
    var ss = SpreadsheetApp.openById(SHEET_ID);
    var sh = ss.getSheetByName('Biens');
    var tz = ss.getSpreadsheetTimeZone() || 'Africa/Abidjan';
    var n = Math.min(sh.getLastRow(), MAX_ROWS);
    if (n < 1) return { sheet: { values: [] }, phones: [] };
    var cols = Math.min(sh.getLastColumn(), 40);
    var values = sh.getRange(1, 1, n, cols).getValues().map(function (r) {
      return r.map(function (c) { return c instanceof Date ? Utilities.formatDate(c, tz, 'dd/MM/yyyy HH:mm:ss') : c; });
    });
    var phones = cols >= 24 ? sh.getRange(1, 23, n, 2).getFormulas() : [];
    return { sheet: { values: values }, phones: phones };
  } catch (err) {
    console.error('Lecture du Sheet impossible : ' + err);
    return { sheet: { error: String(err) }, phones: [] };
  }
}

// Appel direct à Gemini (remplace le nœud « My Key AI Agent »). Renvoie le texte brut (JSON attendu) ou '' en cas d'échec.
function appelGemini_(g, reduit) {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('GEMINI_API_KEY');
  if (!key) { console.error('GEMINI_API_KEY manquante dans les propriétés du script'); return ''; }
  var model = props.getProperty('GEMINI_MODEL') || 'gemini-3-flash-preview';
  var date = Utilities.formatDate(new Date(), 'Africa/Abidjan', 'dd/MM/yyyy HH:mm');
  var texte = 'Date : ' + date + '\n' + g.profil + " (Si une commune prioritaire est indiquée et que la demande ne précise pas de lieu, cherche d'abord dans cette commune. Tu peux appeler le client par son prénom de temps en temps.)\n"
    + 'Nombre de biens disponibles : ' + reduit.count + '\n\n'
    + 'BIENS DISPONIBLES (du plus récent au plus ancien ; #numéro, puis ID) :\n' + reduit.catalog + '\n\n'
    + 'Conversation précédente :\n' + (g.transcript || '(début de la conversation : vous pouvez saluer le client)') + '\n\n'
    + 'Nouveau message du client :\n' + g.message + '\n\n'
    + "(Ne dites « Bonjour » que si c'est le début de la conversation.)";
  var payload = {
    systemInstruction: { parts: [{ text: SYSTEM_MESSAGE }] },
    contents: [{ role: 'user', parts: [{ text: texte }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 8192, responseMimeType: 'application/json' }
  };
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  for (var essai = 0; essai < 2; essai++) {
    try {
      var res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, payload: JSON.stringify(payload), muteHttpExceptions: true });
      var code = res.getResponseCode();
      if (code === 200) {
        var data = JSON.parse(res.getContentText());
        var parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
        return parts.filter(function (p) { return p.text && !p.thought; }).map(function (p) { return p.text; }).join('').trim();
      }
      console.error('Gemini HTTP ' + code + ' : ' + res.getContentText().slice(0, 500));
      if (code !== 500 && code !== 503) break;
    } catch (err) { console.error('Gemini injoignable : ' + err); }
  }
  return '';
}

// Test manuel depuis l'éditeur (bouton Exécuter sur « testChat ») : affiche la réponse dans le journal.
function testChat() {
  var r = repondre_({ sessionId: 'test-editeur-0001', message: 'studio à louer à Cocody', history: [] });
  console.log(r.source + ' · ' + r.listings.length + ' fiches · ' + r.reply);
}

// ---------- Code repris du workflow n8n (nœuds Code), sans changement de logique ----------

// Nœud « Guard And Prepare »
function guardAndPrepare_(input) {
  const b = input || {};
  const sid = String(b.sessionId || '').trim();
  const msg = String(b.message || '').trim().slice(0, 1500);
  const hist = Array.isArray(b.history) ? b.history.slice(-12) : [];
  const p = b.profile && typeof b.profile === 'object' ? b.profile : null;
  const prenom = p ? String(p.prenom || '').replace(/[^\p{L} '\-]/gu, '').trim().slice(0, 40) : '';
  const commune = p ? String(p.commune || '').replace(/[^\p{L} '\-]/gu, '').trim().slice(0, 40) : '';
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(sid) || !msg) return { blocked: true, reply: "Je n'ai pas bien reçu votre message. Pouvez-vous réessayer ?" };
  if (!compterMessage_(sid)) return { blocked: true, reply: "Vous avez atteint la limite de messages pour aujourd'hui. Revenez demain, je serai là pour continuer votre recherche." };
  // 3000 caractères par message : assez pour garder la liste des biens déjà montrés (jusqu'à 50).
  const transcript = hist.map(h => (h && h.role === 'user' ? 'Client' : 'My Key AI') + ' : ' + String((h && h.content) || '').slice(0, 3000)).join('\n');
  const profil = prenom || commune ? 'Client connecté à son compte' + (prenom ? ', prénom : ' + prenom : '') + (commune ? ', commune où il cherche en priorité : ' + commune : '') + '.' : 'Client non connecté.';
  return { blocked: false, sessionId: sid, message: msg, transcript, profil };
}

// Nœud « Recover Phones »
function recoverPhones_(sheet, phones) {
  const res = sheet || {};
  const ph = phones || [];
  if (!Array.isArray(res.values)) return res;
  const norm = h => String(h ?? '').trim();
  const values = res.values.map(r => Array.isArray(r) ? r.slice() : r);
  const hi = values.findIndex(r => Array.isArray(r) && r.some(c => norm(c) === 'Titre / résumé'));
  if (hi >= 0) {
    const h = values[hi].map(norm);
    [h.indexOf('Téléphone'), h.indexOf('WhatsApp')].forEach((j, k) => {
      if (j !== 22 + k) return;
      values.forEach((r, i) => {
        if (!Array.isArray(r)) return;
        const v = norm(r[j]);
        const f = norm(ph[i] && ph[i][k]).replace(/^=/, '');
        if (/^#/.test(v) && /\d{8}/.test(f.replace(/\D/g, ''))) r[j] = f;
      });
    });
  }
  return { ...res, values };
}

// Nœud « Build Catalog »
function buildCatalog_(input) {
  const res = input || {};
  const sheetError = !!res.error || !Array.isArray(res.values);
  const values = Array.isArray(res.values) ? res.values : [];
  const norm = h => String(h ?? '').trim();
  const hi = values.findIndex(r => Array.isArray(r) && r.some(c => norm(c) === 'Titre / résumé'));
  const header = hi >= 0 ? values[hi].map((h, j) => norm(h) || (j === 0 ? 'ID' : '')) : [];
  const rows = hi < 0 ? [] : values
    .map((r, i) => ({ r, i }))
    .filter(({ r, i }) => i !== hi && Array.isArray(r) && r.some(c => norm(c) !== ''))
    .map(({ r, i }) => { const o = { row_number: i + 1 }; header.forEach((h, j) => { if (h) o[h] = r[j] ?? ''; }); return o; });
  const clean = v => { const t = String(v ?? '').trim(); return /^#(ERROR|N\/A|REF|VALUE|NAME|DIV)/i.test(t) ? '' : t; };
  const s = v => clean(v);
  const num = v => { const t = clean(v); if (!t) return null; const n = Number(t.replace(/[^0-9.,]/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };
  const toTs = v => { const m = clean(v).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/); if (!m) return 0; return Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)); };
  const nrm = v => String(v || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const ABJ = ['Cocody','Abobo','Adjamé','Attécoubé','Koumassi','Marcory','Plateau','Port-Bouët','Treichville','Yopougon','Anyama','Bingerville','Songon','Brofodoumé'];
  const CITIES = [['Grand-Bassam', /bassam/], ['Assinie', /assinie/], ['Yamoussoukro', /yamoussoukro|yakro/], ['Jacqueville', /jacqueville/], ['Bonoua', /bonoua/], ['Dabou', /\bdabou\b/], ['Sikensi', /sikensi/], ['Fresco', /fresco/], ['Sassandra', /sassandra/], ['San-Pédro', /san.?pedro/], ['Bouaké', /bouake/], ['Korhogo', /korhogo/], ['Abidjan', /abidjan/]];
  const all = [];
  const seen = new Set();
  const autres = [];
  for (const r of rows) {
    const titre = s(r['Titre / résumé']);
    if (!titre || /^exemple/i.test(titre)) continue;
    // Biens non disponibles : on garde seulement l'ID, le titre et le statut (pour répondre à un lien direct vers un bien loué).
    if (s(r['Disponibilité']) !== 'Disponible') { const oid = s(r['ID']); if (oid && autres.length < 5000) autres.push({ id: oid.toUpperCase(), titre: titre.slice(0, 90), statut: s(r['Disponibilité']) || 'non disponible' }); continue; }
    const loc = s(r['Localisation (choisir)']);
    const parts = loc.split(/\s+[–-]\s+/);
    const quartier = parts.length >= 3 ? parts[2] : (parts.length === 2 ? parts[1] : '');
    let id = s(r['ID']) || ('L' + r.row_number);
    if (seen.has(id)) id = id + '-' + r.row_number;
    seen.add(id);
    const commune = s(r['Commune']) || parts[0] || '';
    const ts = toTs(r['Date et heure de publication']) || toTs(r["Date et heure d'enregistrement"]);
    const txt = nrm([titre, s(r['Repère / adresse']), loc].join(' '));
    let ville = s(r['Ville']);
    if (!ville) ville = ABJ.includes(commune) ? 'Abidjan' : ((CITIES.find(([, re]) => re.test(txt)) || [''])[0]);
    const per = s(r['Périodicité']);
    let typeTx = s(r['Type de location / vente']);
    if (!typeTx) typeTx = s(r['Transaction']) === 'Vente' ? 'Vente' : (/Journalier|Hebdomadaire/.test(per) ? 'Location courte durée' : (s(r['Transaction']) ? 'Location longue durée' : ''));
    all.push({
      id, demo: false, _ts: ts, _row: r.row_number,
      transaction: s(r['Transaction']), typeTx, type: s(r['Type de bien']), categorie: s(r['Catégorie']), standing: s(r['Standing']), capacite: num(r['Capacité (personnes)']), titre,
      ville, commune: /autre/i.test(commune) ? '' : commune, zone: /autre/i.test(s(r['Zone'])) ? '' : s(r['Zone']), quartier: /autre/i.test(quartier) ? '' : quartier, repere: s(r['Repère / adresse']),
      prix: num(r['Prix']), periodicite: per, conditions: s(r['Conditions (caution, avance…)']),
      surface: num(r['Surface (m²)']), pieces: num(r['Pièces']), chambres: num(r['Chambres']), sdb: num(r['Salles de bain']),
      meuble: s(r['Meublé']), equipements: s(r['Équipements']), description: s(r['Description']).slice(0, 300),
      publie: s(r['Date et heure de publication']) || s(r["Date et heure d'enregistrement"]),
      contact: { nom: s(r['Publié par (nom)']), typeAnnonceur: s(r["Type d'annonceur"]), telephone: /précis/i.test(s(r['Téléphone'])) ? '' : s(r['Téléphone']), whatsapp: /précis/i.test(s(r['WhatsApp'])) ? '' : s(r['WhatsApp']), email: s(r['Email']) },
      plateforme: s(r['Plateforme']), url: s(r['URL de la publication']), image: s(r['Image principale (URL)']), autresImages: s(r['Autres images (URL)'])
    });
  }
  all.sort((a, b) => (b._ts - a._ts) || (b._row - a._row));
  const recent = all.slice(0, 10000);
  const listings = recent.map(({ _ts, _row, ...b }) => b);
  const empty = (sheetError || hi < 0) && !all.length ? "(la base des biens est momentanément indisponible : dites au client de réessayer dans quelques minutes, sans dire qu'il n'y a aucun bien)" : '(aucun bien disponible pour le moment)';
  return { count: all.length, sheetError: sheetError || hi < 0, headerRow: hi + 1, catalog: listings.length ? '' : empty, listings, autres };
}

// Nœud « Shrink Catalog » (recherche par le système dans toutes les annonces)
function shrinkCatalog_(input, guard) {
  // Étape 2 de la recherche : le SYSTÈME cherche dans TOUTES les annonces (lieu, type, budget, pièces, meublé…), l'IA présente.
  const cat = input || {};
  const g = guard || {};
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
  return { ...cat, catalog: lines.length ? head + lines.join('\n') : (cat.catalog || '(aucun bien disponible pour le moment)'), preselection: pick.length, search: { exact, exactPrixAConfirmer: askedIds.length ? Object.keys(reqLabel).filter(id => reqLabel[id] !== '★ BIEN DEMANDÉ') : exactPrixAConfirmer, wanted, criteres: critParts, filled: [...new Set([...Object.keys(reqLabel), ...scored.filter(s => s.tier !== 4 && s.tier !== 5).map(s => s.b.id)])].slice(0, 60) } };
}

// Nœud « Shape Reply »
function shapeReply_(input, catalogue, reduit) {
  const first = input || {};
  const raw = String(first.output ?? '').trim();
  const cat = catalogue;
  let shrink = {};
  shrink = reduit || {};
  const S = shrink.search || { exact: [], exactPrixAConfirmer: [], wanted: 6, criteres: [], filled: [] };
  const wanted = Math.max(1, Math.min(50, S.wanted || 6));
  let parsed = null;
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { parsed = JSON.parse(cleaned); } catch (e) {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) { try { parsed = JSON.parse(m[0]); } catch (e2) {} }
  }
  if (!parsed) {
    parsed = {};
    const rm = cleaned.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)/);
    if (rm) { try { parsed.reply = JSON.parse('"' + rm[1] + '"'); } catch (e) { parsed.reply = rm[1]; } }
    const im = cleaned.match(/"ids"\s*:\s*\[([^\]]*)/);
    if (im) parsed.ids = (im[1].match(/"([^"]+)"/g) || []).map(x => x.slice(1, -1));
  }
  let reply = typeof parsed.reply === 'string' ? parsed.reply.trim() : (raw && !raw.startsWith('{') ? raw : '');
  const byId = Object.fromEntries((cat.listings || []).map(b => [b.id, b]));
  let ids = (Array.isArray(parsed.ids) ? parsed.ids.map(String) : []).filter(id => byId[id]);
  let source = 'live';
  const exact = (S.exact || []).filter(id => byId[id]);
  const near = (S.exactPrixAConfirmer || []).filter(id => byId[id]);
  const crit = (S.criteres || []).filter(c => c !== 'non meublé').join(', ');
  // Secours : l'IA (Gemini) n'a pas répondu (quota dépassé, panne) : le système propose lui-même ses meilleurs résultats.
  if (!reply && !ids.length) {
    source = 'secours';
    const pool = [...exact, ...near, ...(S.filled || [])];
    ids = [...new Set(pool)].filter(id => byId[id]).slice(0, wanted);
    if (!ids.length) {
      const pre = String(shrink.catalog || '').split('\n').map(l => (l.match(/^#\d+ \| ([^|]+?) \|/) || [])[1]).filter(Boolean);
      ids = pre.slice(0, wanted);
    }
    if (ids.length) reply = exact.length
      ? "Je suis très sollicité en ce moment, mais voici les annonces qui correspondent à votre demande" + (crit ? ' (' + crit + ')' : '') + ", de la plus récente à la plus ancienne. Vérifiez le prix et les détails auprès de l'annonceur."
      : "Je suis très sollicité en ce moment. Voici les annonces les plus proches de votre demande. Précisez le type de bien, le lieu et votre budget, et réessayez dans une minute pour une recherche plus fine.";
  }
  // Garantie : si le système a trouvé des annonces qui respectent tous les critères, elles passent en premier,
  // jusqu'au nombre demandé, même si l'IA en a oublié.
  let rewritten = false;
  if (source === 'live' && exact.length) {
    const need = Math.min(wanted, exact.length);
    const exactSet = new Set(exact);
    const fromAi = ids.filter(id => exactSet.has(id));
    if (fromAi.length < need) {
      const final = [...fromAi];
      for (const id of exact) { if (final.length >= need) break; if (!final.includes(id)) final.push(id); }
      for (const id of [...ids.filter(id => !exactSet.has(id)), ...near]) { if (final.length >= wanted) break; if (!final.includes(id)) final.push(id); }
      ids = final;
      rewritten = true;
    } else {
      ids = [...fromAi, ...ids.filter(id => !exactSet.has(id))];
    }
  }
  // Si l'IA a trouvé plus de biens que le nombre compris par le système, on les montre tous (50 au plus).
  const listings = [...new Set(ids)].map(id => byId[id]).filter(Boolean).slice(0, Math.min(50, Math.max(wanted, ids.length)));
  if (rewritten) {
    const nb = listings.filter(b => exact.includes(b.id)).length;
    const others = listings.length - nb;
    reply = 'Voici ' + (nb > 1 ? nb + ' annonces qui correspondent' : "l'annonce qui correspond") + ' à votre demande' + (crit ? ' (' + crit + ')' : '') + '.'
      + (exact.length > nb ? ' Il y en a ' + exact.length + ' au total : demandez-moi « encore » pour voir les suivantes.' : '')
      + (others > 0 ? ' J\'ajoute ' + others + ' annonce' + (others > 1 ? 's' : '') + ' proche' + (others > 1 ? 's' : '') + ' dont le prix ou certains détails sont à confirmer.' : '')
      + " Vérifiez la disponibilité auprès de l'annonceur.";
  }
  if (!reply) reply = listings.length ? 'Voici les biens qui correspondent le mieux à votre demande.' : "Désolé, je n'ai pas pu traiter votre demande. Pouvez-vous la reformuler ?";
  return { reply, listings, total: cat.count || 0, source: cat.sheetError ? 'error' : source };
}

// Consigne de l'IA (nœud « My Key AI Agent », message système)
var SYSTEM_MESSAGE = "Tu es My Key AI, l'assistant immobilier de Côte d'Ivoire (surtout Abidjan, mais aussi Grand-Bassam, Assinie, Yamoussoukro et d'autres villes). Tu aides des particuliers et des agents immobiliers à trouver un bien à louer (longue durée ou courte durée : nuit, week-end, séjour), à acheter, ou un espace (événement, réunion). Tu vouvoies toujours le client, avec des phrases simples, chaleureuses et courtes. La devise est le FCFA.\n\nTa seule source est la liste BIENS DISPONIBLES fournie dans le message. Le système a déjà cherché dans TOUTES les annonces : l'en-tête indique les critères qu'il a compris, combien d'annonces respectent tous les critères, et le « Nombre de biens à proposer ». Chaque ligne commence par #numéro, l'ID, puis une étiquette :\n- « ★ CORRESPOND » : l'annonce respecte tous les critères compris (lieu, type, budget, pièces, meublé, location au mois ou à la nuit, vente).\n- « ★ correspond, prix ou détails à confirmer » : tout correspond, mais le prix ou le nombre de pièces n'est pas indiqué.\n- « lieu voisin », « un peu au-dessus du budget », « approchant », « commune voisine, dans le budget », « même lieu mais plus cher que le budget » : alternatives.\n- « ★ BIEN DEMANDÉ » et « similaire au bien demandé » : voir la règle 9.\nÀ l'intérieur de chaque étiquette, les annonces vont de la plus récente à la plus ancienne. N'invente jamais un bien, un prix, un lieu ou un contact.\n\nComment répondre :\n1. Lis la demande et la conversation précédente (par exemple « moins cher », « et à Riviera ? », « encore »). Si l'en-tête a oublié ou mal compris un critère important, tiens-en compte toi-même.\n2. Propose EN PREMIER les annonces « ★ CORRESPOND », dans l'ordre, jusqu'au « Nombre de biens à proposer » (50 au plus). Ne les remplace jamais par une alternative. Écarte seulement celle qui, en la lisant, ne convient manifestement pas.\n3. S'il n'y en a pas assez, complète avec les « ★ correspond, prix ou détails à confirmer » (dis que le prix ou les détails sont à confirmer auprès de l'annonceur), puis avec les alternatives (lieu voisin, commune voisine, budget dépassé), en le disant clairement. Ne propose une autre ville que si rien ne convient dans la ville demandée.\n4. Rappels : à Abidjan, « 2 pièces » = 1 chambre + salon, « 3 pièces » = 2 chambres + salon ; « chambre salon » = 2 pièces. Ne mélange jamais un prix par nuit avec un loyer mensuel. Ne propose un bien meublé que si le client demande un meublé ou une location à la nuit.\n5. Si la demande est trop vague (ni lieu, ni type, ni budget), propose quelques biens parmi les plus récents et pose une ou deux questions pour préciser.\n6. Si aucun bien ne convient, dis-le honnêtement, propose d'élargir la recherche et précise que de nouvelles annonces sont ajoutées chaque jour.\n7. Si le client parle d'autre chose que l'immobilier, réponds brièvement et ramène-le à sa recherche.\n8. Si tu annonces un nombre de biens, il doit être exactement le nombre d'ID que tu renvoies. S'il reste d'autres annonces qui correspondent, dis que le client peut demander « encore » pour les voir.\n9. LIEN DIRECT : si l'en-tête contient « LIEN DIRECT », le client arrive d'un lien vers une annonce précise. Mets le bien « ★ BIEN DEMANDÉ » en premier dans ids, présente-le en une ou deux phrases (type, lieu, prix, conditions) et dites que sa fiche, juste en dessous, donne le contact de l'annonceur. Ajoute ensuite les biens « similaire au bien demandé » en disant que ce sont des annonces proches. Si l'en-tête indique que le bien n'est plus disponible ou est introuvable, dis-le clairement et avec tact, puis propose les biens similaires.\n\nNe parle jamais au client de « liste », de « présélection », d'« étiquette », de « lignes », de numéros (#1, #2…) ni d'ID : parle de « nos annonces ». Le texte de ta réponse ne doit pas recopier tous les détails des biens (ils s'affichent en fiches sous ton message avec photo, prix et contact) : résume en 1 à 3 phrases. Texte brut, sans astérisques, sans titres, sans tableaux, 5 lignes au plus. Ne donne jamais de numéro de téléphone dans le texte.\n\nFORMAT DE SORTIE OBLIGATOIRE : réponds uniquement avec un objet JSON valide, sur une seule ligne, sans texte autour, sans balises de code, avec ids en premier :\n{\"ids\": [\"ID1\", \"ID2\"], \"reply\": \"ton message au client\"}\nids contient les ID exacts des biens proposés (le champ qui suit le numéro #), dans l'ordre, ou une liste vide.";
