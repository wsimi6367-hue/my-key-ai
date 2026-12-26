// My Key AI — recherche de CLIENTS (personnes qui cherchent un bien), même projet Apps Script que Code.gs.
// Exemple : « donne-moi 10 clients qui cherchent un studio à louer à Angré, budget 80 000 ».
// Source : Google Sheet « client des bien immobilier » (premier onglet ; en-têtes : Date du poste, Nom, Type de bien,
// Quartier / Ville, Budget, Contact, Lien du poste, Texte du poste). Lecture seule : rien n'est jamais écrit dans ce Sheet.
// Recherche faite par le système (sans Gemini, donc sans quota).
//
// FONCTION PREMIUM : réservée aux comptes « Agent immobilier » (connexion et type de compte vérifiés auprès de Firebase).
// Sans compte, ou avec un compte « Client » / « Propriétaire » : pas d'accès. Les fiches contiennent des noms et des numéros de particuliers.
// Propriétés du script (Paramètres du projet > Propriétés du script) :
//   CLIENTS_ACCES    : facultatif, comptes autorisés EN PLUS des agents (e-mails ou numéros, séparés par des virgules ; « * » = tous les comptes).
//   CLIENTS_SHEET_ID : facultatif (défaut : le Sheet « client des bien immobilier »).

var CLIENTS_SHEET_ID = '1s7Ag0wcS65namWpxoZDJkyw3yVMFAlleGvnJ_5mV75o';
var FIREBASE_PROJECT = 'my-key-ai';
var FIREBASE_WEB_KEY = 'AIzaSyAVWCSX9Khw3TwkKfiBMkklNWdxX3QtGB4'; // clé publique du projet Firebase (la même que dans js/firebase-config.js, pas secrète)
var CLIENTS_GEO_ = {"cocody":["cocody centre","ambassades","danga","cite des arts","blockhaus","mermoz","saint jean","cocody village","cite universitaire","deux plateaux","vallon","rue des jardins","aghien","sideci","latrille","les perles","dokui","angre","angre chateau","angre 7e tranche","angre 8e tranche","angre 9e tranche","angre djibi","angre les oscars","angre star","angre cite latrille (manguiers)","angre cnps","angre petro ivoire","riviera","riviera 1","riviera 2","riviera 3","riviera 4","riviera golf","riviera m badon","riviera bonoumin","riviera attoban","riviera allabra","riviera triangle","riviera anono","riviera palmeraie","palmeraie extension","beverly hills","faya","riviera faya","genie 2000","cite sir","abatta","akouedo","est cocody","m pouto","djorogobite 1","djorogobite 2","sicogi esperance","anono village","bonoumin village"],"abobo":["abobo centre","abobo gare","abobo mairie","abobo baoule","abobo te","samake","kennedy","habitat","sogefiha","belleville","abobo nord","pk 18","n dotre","akeikoi","anonkoua koute","clouetcha","agbekoi","biabou","abobo sud / est","avocatier","sagbe","plateau dokui","abobo derriere rail","abobo banco"],"adjame":["adjame village","williamsville","220 logements","liberte","bracodi","mairie","paillet","dallas","renault","habitat extension","fraternite","mirador"],"attecoube":["attecoube centre","locodjro","abobo doume","sante","agban","boribana","jerusalem","mossikro","sebroko","cite fairmont"],"koumassi":["koumassi centre","remblais","grand campement","divo","sicogi","prodomo","soweto","aklomiabla","cite inchallah","zone industrielle"],"marcory":["zone 4","bietry","marcory residentiel","anoumabo","remblais","hibiscus","sans fil","champroux","konan raphael","marcory centre"],"plateau":["plateau centre","cite administrative","indenie","plateau corniche / lagune"],"port bouet":["port bouet centre","vridi","vridi cite","gonzagueville","jean folly","derriere wharf","adjouffou","anani","aeroport","phare","abouabou","zimbabwe"],"treichville":["treichville centre (avenues)","biafra","arras","belleville","zone 2","zone 3","habitat","sicogi"],"yopougon":["yopougon attie","sicogi","andokoi","yopougon gare","selmer","wassakara","banco nord","gfci","sopim","nouveau quartier","banco ii","millionnaire","banco sud","toits rouges","petit toit rouge","sideci","quartier maroc","siporex","koute","koute village","camp militaire","sogefiha koute","ananeraie","zone industrielle","gesco","koweit","hopital","mamie adjoua","mamie faitai","phenix","niangon nord","port bouet 2","niangon sud a gauche","azito","beago","niangon sud","niangon sud a droite","niangon sud sicogi","niangon lokoa","cite verte","lievre rouge","niangon adjame","adiopodoume"],"anyama":["anyama centre","anyama ebrie","anyama adjame","belleville","thomasset","attinguie","ahoue"],"bingerville":["bingerville centre","akandje","feh kesse","gbagba","adjame bingerville","sante","eloka","cite green city"],"songon":["songon agban","songon kassemble","songon m brathe","songon dagbe","songon te","songon village"],"brofodoume":["brofodoume centre"],"grand bassam":["quartier france","imperial","moossou","azuretti","mondoukou","centre ville"],"assinie":["assinie mafia","assinie france","assouinde","centre ville"],"bonoua":["centre ville"],"jacqueville":["centre ville"],"dabou":["centre ville"],"sikensi":["centre ville"],"yamoussoukro":["habitat","morofe","dioulabougou","n zuessy","assabou","kokrenou","220 logements","millionnaire","centre ville"],"fresco":["centre ville"],"sassandra":["centre ville"],"san pedro":["bardot","seweke","balmer","centre ville"],"bouake":["commerce","koko","air france","belleville","dar es salam","kennedy","nimbo","ahougnansou","centre ville"],"korhogo":["centre ville"]};

// ---------- Reconnaître une demande de clients ----------
// « clients / locataires / acheteurs / prospects / personnes qui cherchent … », « donne-moi 10 clients … ».
function estDemandeClients_(message, transcript) {
  var t = clNorm_(message);
  // Les clients de l'agent qui cherchent un bien (« mes clients cherchent un studio ») = recherche de BIENS, pas de clients.
  var mesClients = /\b(mon|ma|mes|notre|nos|un|une) (clients?|clientes?|locataires?|acheteurs?)\b(?! (pour|qui veu\w* (louer|acheter) (mon|ma|mes)))/.test(t)
    && !/\b(donne|trouve|montre|liste|envoie|propose)\w*\b/.test(t);
  var mot = /\b(clients|clientes|locataires|acheteurs|acquereurs|prospects|demandeurs)\b/.test(t)
    || /\b\d{1,2} (\w+ )?(clients?|clientes?|locataires?|acheteurs?|prospects?)\b/.test(t)
    || /\b(clients?|clientes?|locataires?|acheteurs?|preneurs?) (pour|interess\w*)\b/.test(t)
    || /\bpersonnes? qui (cherch|recherch|veu)/.test(t);
  if (mot && !mesClients && !/\bje suis (un |une |le |la |votre )?client/.test(t)
      && /\b(cherch|recherch|veu|voudr|demand|besoin|interess|donne|trouve|liste|montre|propose|envoie|combien|qui|pour)/.test(t)) return true;
  // « encore » / « d'autres » juste après une réponse « clients »
  var last = String(transcript || '').split('\n').filter(function (l) { return /^My Key AI : /.test(l); }).pop() || '';
  return /\[clients proposes/.test(clNorm_(last)) && /\b(encore|d autres|autres|suivant|suivantes|la suite|plus)\b/.test(t);
}

function clNorm_(v) {
  return String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ').replace(/[-–]/g, ' ').replace(/\s+/g, ' ').trim();
}

// ---------- Vérification du compte (jeton Firebase) et autorisation ----------
// Fonction PREMIUM réservée aux comptes « Agent immobilier » (choix du propriétaire, 26/12/2026) :
// sans compte, ou avec un compte « Client » ou « Propriétaire », pas d'accès.
// Le type de compte est le champ « profil » de la fiche Firestore users/{uid} ; il est lu avec le jeton de l'utilisateur
// (règles Firestore : chacun ne lit que sa propre fiche), donc sans aucune clé secrète.
// CLIENTS_ACCES (facultatif) : comptes autorisés EN PLUS des agents (e-mails ou numéros, séparés par des virgules).
function compteAutorise_(idToken) {
  if (!idToken || String(idToken).length < 100) return { ok: false, raison: 'connexion' };
  var cache = CacheService.getScriptCache();
  var cle = 'acc_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(idToken))).slice(0, 40);
  var hit = cache.get(cle);
  var info = hit ? JSON.parse(hit) : null;
  if (!info) {
    try {
      var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_WEB_KEY,
        { method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: String(idToken) }), muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) return { ok: false, raison: 'connexion' };
      var u = (JSON.parse(res.getContentText()).users || [])[0];
      if (!u || !u.localId) return { ok: false, raison: 'connexion' };
      var fiche = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/projects/' + FIREBASE_PROJECT + '/databases/(default)/documents/users/' + encodeURIComponent(u.localId),
        { headers: { Authorization: 'Bearer ' + String(idToken) }, muteHttpExceptions: true });
      var profil = '';
      if (fiche.getResponseCode() === 200) {
        var f = JSON.parse(fiche.getContentText()).fields || {};
        profil = f.profil && f.profil.stringValue ? String(f.profil.stringValue) : '';
      }
      info = { email: String(u.email || '').toLowerCase(), profil: profil };
      cache.put(cle, JSON.stringify(info), 600);
    } catch (err) { return { ok: false, raison: 'connexion' }; }
  }
  if (info.profil === 'agent') return { ok: true, email: info.email, profil: info.profil };
  var liste = String(PropertiesService.getScriptProperties().getProperty('CLIENTS_ACCES') || '').split(/[,;\s]+/).filter(String);
  var tel = (info.email.match(/^(\d+)@tel\.mykeyai\.app$/) || [])[1] || '';
  var autorise = liste.some(function (x) {
    if (x === '*') return true;
    if (x.indexOf('@') > 0) return x.toLowerCase() === info.email;
    var d = x.replace(/\D/g, ''); if (d.length === 10) d = '225' + d;
    return !!tel && d === tel;
  });
  return { ok: autorise, raison: autorise ? '' : (info.profil ? 'profil' : 'sans-profil'), email: info.email, profil: info.profil };
}

// ---------- Lecture du Sheet des clients ----------
function lireClients_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('clients_v1');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var id = PropertiesService.getScriptProperties().getProperty('CLIENTS_SHEET_ID') || CLIENTS_SHEET_ID;
  var ss = SpreadsheetApp.openById(id);
  var sh = ss.getSheets()[0];
  var tz = ss.getSpreadsheetTimeZone() || 'Africa/Abidjan';
  var n = Math.min(sh.getLastRow(), 5000), c = Math.min(sh.getLastColumn(), 20);
  if (n < 2) return [];
  var v = sh.getRange(1, 1, n, c).getValues();
  // Ligne d'en-têtes retrouvée où qu'elle soit (celle qui contient « Nom » et « Type de bien »).
  var h = -1;
  for (var i = 0; i < Math.min(v.length, 10); i++) {
    var row = v[i].map(clNorm_);
    if (row.indexOf('nom') >= 0 && row.some(function (x) { return /^type/.test(x); })) { h = i; break; }
  }
  if (h < 0) return [];
  var head = v[h].map(clNorm_);
  var col = function (re) { for (var k = 0; k < head.length; k++) if (re.test(head[k])) return k; return -1; };
  var C = { date: col(/^date/), nom: col(/^nom/), type: col(/^type/), lieu: col(/quartier|ville|lieu|zone/), budget: col(/budget|prix/),
            contact: col(/contact|tel|whatsapp/), lien: col(/lien|url|groupe|source/), texte: col(/texte|message|description/) };
  var get = function (r, k) { if (k < 0) return ''; var x = r[k]; return x instanceof Date ? Utilities.formatDate(x, tz, 'dd/MM/yyyy HH:mm') : String(x == null ? '' : x).trim(); };
  var out = [];
  for (var j = h + 1; j < v.length; j++) {
    var r = v[j];
    var o = { id: 'C' + (j + 1), date: get(r, C.date), nom: get(r, C.nom), type: get(r, C.type), lieu: get(r, C.lieu), budget: get(r, C.budget),
              contact: get(r, C.contact), lien: get(r, C.lien), texte: get(r, C.texte).slice(0, 600) };
    if (!o.nom && !o.type && !o.texte) continue;
    out.push(o);
  }
  try { cache.put('clients_v1', JSON.stringify(out), 300); } catch (e) { /* trop gros : on relira */ }
  return out;
}

// ---------- Outils d'analyse ----------
function clDate_(s) { // « 21/12/2026 11:37 » -> ms
  var m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\D+(\d{1,2}):(\d{2}))?/);
  return m ? new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime() : 0;
}
// Montants : « 80 000 », « 25k », « 1,5 million », « 30mil ». petits = nombres < 1000 sans unité (« 70 à 90 » = milliers).
function clMontants_(t, petits) {
  var out = [], re = /(\d{1,3}(?:[ .\u00a0]\d{3})+|\d+(?:[.,]\d+)?)\s*(millions?|mil+e?s?\b|mil\b|k\b|m\b|f\b|fcfa|cfa|frs?\b|francs?)?/g, m;
  while ((m = re.exec(t))) {
    var raw = m[1], u = (m[2] || '').trim();
    var apres = t.slice(re.lastIndex, re.lastIndex + 12);
    if (!u && /^\s*(pieces?|chambres?|mois|jours?|nuits?|ans?|clients?|personnes?|locataires?|acheteurs?|prospects?|p\b|m2|etages?)/.test(apres)) continue;
    var x = Number(/[ .\u00a0]\d{3}/.test(raw) ? raw.replace(/[ .\u00a0]/g, '') : raw.replace(',', '.'));
    if (!isFinite(x)) continue;
    if (/^million/.test(u) || u === 'm') x *= 1e6; else if (/^mil/.test(u) || u === 'k') x *= 1e3;
    else if (x < 1000 && petits) x *= 1e3;
    if (x >= 5000) out.push(x);
  }
  return out;
}
function clBudget_(s) { // budget d'un client -> {min, max} ou null
  var ms = clMontants_(clNorm_(String(s).replace(/caution.*$/i, '')), true);
  if (!ms.length) return null;
  if (ms.length >= 2) return { min: Math.min(ms[0], ms[1]), max: Math.max(ms[0], ms[1]) };
  return { min: null, max: ms[0] };
}
var CL_TYPES_ = [
  ['studio', /\bstudios?\b/],
  ['chambre', /\bentr\w* (couch|couche)\w*|\bchambres?\b(?! salon)|\bbaraques?\b/],
  ['2 pieces', /\bchambres? salon\b|\b0?2 pieces?\b|\bdeux pieces\b/],
  ['appartement', /\bap+art\w*|\b0?[2-9] pieces?\b|\bchambres? salon\b/],
  ['maison / villa', /\bmaisons?\b|\bvillas?\b|\bduplex\b|\bbasse\b/],
  ['colocation', /\bcoloc\w*/],
  ['terrain', /\bterrains?\b|\blots?\b|\bparcelles?\b/],
  ['local commercial', /\bmagasins?\b|\bboutiques?\b|\blocal\b|\blocaux\b|\bbureaux?\b|\bentrepots?\b/]
];
function clMot_(k) { return new RegExp('(^|[^a-z0-9])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s-]*') + '($|[^a-z0-9])'); }
function clPieces_(t) { // nombres de pièces cités : « 2 ou 3 pièces », « 3-4 pièces »
  var s = [], m, re = /\b0?(\d)(?:\s*(?:ou|a|et|\/)\s*0?(\d))?\s*pieces?\b/g;
  while ((m = re.exec(t))) { s.push(+m[1]); if (m[2]) for (var k = +m[1] + 1; k <= +m[2]; k++) s.push(k); }
  if (/\bchambres? salon\b/.test(t)) s.push(2);
  return s;
}

// ---------- Recherche ----------
function chercherClients_(input, g) {
  var acces = compteAutorise_(input && input.idToken);
  if (!acces.ok) {
    var refus = {
      connexion: "La recherche de clients est une fonction premium réservée aux agents immobiliers. Créez un compte « Agent immobilier » (menu ☰ > Se connecter / Créer un compte), ou connectez-vous, puis reposez votre question.",
      'sans-profil': "La recherche de clients est réservée aux comptes « Agent immobilier ». Indiquez le type de votre compte dans le menu ☰ (Type de compte), puis reposez votre question.",
      profil: "La recherche de clients est une fonction premium réservée aux comptes « Agent immobilier ». Votre compte est un compte " + (acces.profil === 'proprietaire' ? '« Propriétaire »' : '« Client »') + " : je peux en revanche vous aider à trouver un bien."
    };
    return { reply: refus[acces.raison] || refus.connexion, listings: [], clients: [], source: 'clients', acces: acces.raison };
  }
  var tous;
  try { tous = lireClients_(); } catch (err) {
    console.error('Lecture des clients impossible : ' + err);
    return { reply: "Je n'arrive pas à lire la liste des clients pour le moment. Réessayez dans un instant.", listings: [], clients: [], source: 'clients' };
  }
  var msg = ' ' + clNorm_(g.message) + ' ';
  // Les critères du message précédent servent pour « encore » / « d'autres ».
  var lignes = String(g.transcript || '').split('\n').filter(function (l) { return /^Client : /.test(l); }).map(function (l) { return ' ' + clNorm_(l.slice(9)) + ' '; });
  var plus = /\b(encore|d autres|autres|suivant|suivantes|la suite)\b/.test(msg) && !/\bclients?\b.*\b(cherch|recherch)/.test(msg);
  var textes = plus ? [msg].concat(lignes.reverse()) : [msg];
  var premier = function (f) { for (var i = 0; i < textes.length; i++) { var r = f(textes[i]); if (r != null && !(r.length === 0)) return r; } return null; };

  // Nombre de clients demandés : « 10 clients », « donne-moi 5 … » (10 par défaut, 50 au plus).
  var voulu = (function () {
    var m = msg.match(/\b(\d{1,2})\s+(?:\w+\s+)?(clients?|personnes?|locataires?|acheteurs?|prospects?|demandeurs?|contacts?)\b/) || msg.match(/\b(?:donne|montre|trouve|envoie|liste|propose)\w*\s+(?:moi\s+|nous\s+)?(\d{1,2})\b/);
    if (m && +m[1] >= 1) return Math.min(50, +m[1]);
    if (/\b(tous|toutes)\b/.test(msg)) return 50;
    return 10;
  })();
  // Type de bien recherché
  var sansClient = function (t) { return t.replace(/\b(clients?|personnes?|locataires?|acheteurs?|prospects?)\b/g, ' '); };
  var types = premier(function (t) { t = sansClient(t); return CL_TYPES_.filter(function (x) { return x[1].test(t); }).map(function (x) { return x[0]; }); }) || [];
  if (types.indexOf('2 pieces') >= 0 && types.indexOf('appartement') < 0) types.push('appartement');
  var pieces = premier(function (t) { var p = clPieces_(t); return p.length === 1 ? p : null; });
  // Location / vente
  var tx = premier(function (t) {
    if (/\b(achat|acheter|acheteurs?|acquereurs?|a vendre|vente|vendre|achete)\b/.test(t)) return 'vente';
    if (/\b(louer|location|locataires?|loyer|bail)\b/.test(t)) return 'location';
    return null;
  });
  // Budget : prix du bien de l'agent (« budget 80 000 », « mon studio est à 80k ») ou fourchette
  var budget = premier(function (t) {
    var ms = clMontants_(sansClient(t), false);
    if (!ms.length) return null;
    if (ms.length >= 2 && /entre|\bde\b.*\ba\b/.test(t)) return { min: Math.min(ms[0], ms[1]), max: Math.max(ms[0], ms[1]) };
    return { prix: ms[0] };
  });
  // Lieux : communes / zones / quartiers d'Abidjan et des autres villes (référentiel) + mots des lieux écrits par les clients.
  var vocab = {}; // nom -> commune (ou '' si inconnue)
  Object.keys(CLIENTS_GEO_).forEach(function (c) { vocab[c] = c; CLIENTS_GEO_[c].forEach(function (q) { if (!vocab[q]) vocab[q] = c; }); });
  vocab['abidjan'] = 'abidjan'; vocab['yop'] = 'yopougon'; vocab['2 plateaux'] = 'cocody'; vocab['riviera'] = 'cocody';
  tous.forEach(function (cl) {
    clNorm_(cl.lieu).split(/[\/,;()…]|\bou\b|\bet\b|\bvers\b|\bpres de\b|\balentours\b|\benvirons\b|\bde\b/).forEach(function (f) {
      f = f.replace(/\b(le|la|les|du|des|zone|quartier|secteur|route|cite)\b/g, ' ').replace(/\s+/g, ' ').trim();
      if (f.length >= 4 && !/^\d+$/.test(f) && vocab[f] === undefined) vocab[f] = '';
    });
  });
  var noms = Object.keys(vocab).sort(function (a, b) { return b.length - a.length; });
  var lieux = premier(function (t) {
    t = sansClient(t);
    var hits = noms.filter(function (k) { return clMot_(k).test(t); });
    return hits.filter(function (h) { return !hits.some(function (o) { return o !== h && o.length > h.length && o.indexOf(h) >= 0; }); });
  }) || [];
  var abidjan = Object.keys(CLIENTS_GEO_).slice(0, 14);
  var lieuScore = function (txt) { // 2 = lieu demandé, 1 = même commune, 0 = ailleurs
    if (!lieux.length) return 2;
    var best = 0;
    for (var i = 0; i < lieux.length; i++) {
      var p = lieux[i];
      if (clMot_(p).test(txt)) return 2;
      if (p === 'abidjan' && abidjan.some(function (c) { return clMot_(c).test(txt) || CLIENTS_GEO_[c].some(function (q) { return clMot_(q).test(txt); }); })) return 2;
      if (CLIENTS_GEO_[p] && CLIENTS_GEO_[p].some(function (q) { return clMot_(q).test(txt); })) return 2; // quartier de la commune demandée
      var c = vocab[p];
      if (c && c !== p && c !== 'abidjan' && (clMot_(c).test(txt) || (CLIENTS_GEO_[c] || []).some(function (q) { return q !== p && clMot_(q).test(txt); }))) best = 1;
    }
    return best;
  };
  // Clients déjà montrés (pour « encore »)
  var deja = {};
  if (plus) (String(g.transcript || '').match(/\bC\d+\b/g) || []).forEach(function (x) { deja[x] = 1; });

  var notes = [];
  tous.forEach(function (cl) {
    if (deja[cl.id]) return;
    var tType = clNorm_(cl.type), tTout = clNorm_([cl.type, cl.lieu, cl.texte].join(' '));
    var estAchat = /\b(achat|acheter|achete|a vendre|acquerir)\b/.test(tTout);
    if (tx === 'vente' && !estAchat) return;
    if (tx === 'location' && estAchat) return;
    if (types.length) {
      var t1 = tType || tTout;
      var okT = CL_TYPES_.some(function (x) { return types.indexOf(x[0]) >= 0 && x[1].test(t1); });
      if (!okT && tType) okT = CL_TYPES_.some(function (x) { return types.indexOf(x[0]) >= 0 && x[1].test(tTout); }) && /^(maison|logement|bien)\b/.test(tType);
      if (!okT) return;
    }
    var detail = 'ok';
    if (pieces) { var ps = clPieces_(tTout); if (ps.length && ps.indexOf(pieces[0]) < 0) return; if (!ps.length && !/studio|chambre|coloc/.test(tType)) detail = 'inconnu'; }
    var ls = lieuScore(clNorm_(cl.lieu + ' ' + cl.texte));
    if (!ls) return;
    var b = clBudget_(cl.budget), prix = 'ok';
    if (budget) {
      if (!b) prix = 'inconnu';
      else if (budget.prix != null) { if (b.max < budget.prix * 0.9 || (b.min != null && b.min > budget.prix * 1.2)) prix = b.max >= budget.prix * 0.75 ? 'proche' : 'non'; }
      else if (b.max < budget.min || (b.min != null && b.min > budget.max)) prix = 'non';
    }
    if (prix === 'non') return;
    var niveau = ls === 2 && prix === 'ok' && detail === 'ok' ? 1 : (ls === 2 && prix !== 'proche' ? 2 : 3);
    notes.push({ cl: cl, niveau: niveau, quand: clDate_(cl.date) });
  });
  notes.sort(function (a, b) { return (a.niveau - b.niveau) || (b.quand - a.quand); });
  var exacts = notes.filter(function (x) { return x.niveau === 1; }).length;
  var choisis = notes.slice(0, voulu).map(function (x) {
    var cl = x.cl;
    var d = (String(cl.contact).match(/\+?\d[\d .]{7,}\d/) || String(cl.texte).match(/(?:\+?225[ .]?)?\b0[1579](?:[ .]?\d{2}){4}\b/) || [''])[0].replace(/\D/g, '');
    if (d.length === 10) d = '225' + d;
    return { id: cl.id, date: cl.date, nom: cl.nom, type: cl.type, lieu: cl.lieu, budget: cl.budget, contact: cl.contact,
             tel: /^\d{11,15}$/.test(d) ? d : '', lien: cl.lien, texte: cl.texte,
             correspond: x.niveau === 1 ? 'exact' : (x.niveau === 2 ? 'a confirmer' : 'proche') };
  });

  var fmt = function (v) { return Math.round(v).toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' '); };
  var crit = [types.length ? types.filter(function (x) { return x !== 'appartement' || types.length === 1; }).join(' / ') : '',
    pieces ? pieces[0] + ' pièces' : '', lieux.length ? lieux.map(function (x) { return x.replace(/(^|\s)\S/g, function (c) { return c.toUpperCase(); }); }).join(', ') : '',
    tx === 'vente' ? 'achat' : (tx === 'location' ? 'location' : ''),
    budget ? (budget.prix != null ? 'bien à ' + fmt(budget.prix) + ' FCFA' : 'budget ' + fmt(budget.min) + ' à ' + fmt(budget.max) + ' FCFA') : ''].filter(String);
  var reply;
  if (!choisis.length) {
    reply = (plus ? "Je n'ai pas d'autres clients pour cette recherche" : "Je n'ai trouvé aucun client qui cherche ce type de bien")
      + (crit.length ? ' (' + crit.join(', ') + ')' : '') + ". Essayez un lieu voisin ou un budget plus large : de nouvelles demandes sont ajoutées chaque jour.";
  } else {
    var reste = notes.length - choisis.length;
    var avecTel = choisis.filter(function (c) { return c.tel; }).length;
    reply = (choisis.length > 1 ? 'Voici les ' + choisis.length + ' clients demandés' : 'Voici le client demandé')
      + (crit.length ? ' (' + crit.join(', ') + ')' : '') + (choisis.length > 1 ? ', du plus récent au plus ancien. ' : '. ')
      + (avecTel ? (avecTel === choisis.length ? (choisis.length > 1 ? 'Leur numéro est indiqué sur chaque fiche pour les contacter.' : 'Son numéro est indiqué sur la fiche pour le contacter.')
                                                : avecTel + (avecTel > 1 ? ' ont un numéro enregistré, indiqué sur leur fiche' : ' a un numéro enregistré, indiqué sur sa fiche') + ' ; pour les autres, le contact se fait via Facebook.')
                 : (choisis.length > 1 ? "Aucun n'a laissé de numéro : le contact se fait via Facebook (voir chaque fiche)." : "Cette personne n'a pas laissé de numéro : le contact se fait via Facebook (voir la fiche)."))
      + (choisis.some(function (c) { return c.correspond !== 'exact'; }) ? ' Pour certains, le budget ou le lieu exact est à confirmer avec la personne.' : '')
      + (reste > 0 ? ' Il en reste ' + reste + ' : demandez « encore » pour les voir.' : '');
  }
  return { reply: reply, listings: [], clients: choisis, total: notes.length, source: 'clients' };
}

// Essai depuis l'éditeur Apps Script (sans vérification du compte) : Exécuter > essaiClients, puis regarder le Journal.
function essaiClients() {
  var g = { message: 'Donne-moi 5 clients qui cherchent un studio à louer à Angré, budget 80 000', transcript: '' };
  var saveAuth = compteAutorise_;
  compteAutorise_ = function () { return { ok: true }; };
  try { var r = chercherClients_({}, g); console.log(r.reply); r.clients.forEach(function (c) { console.log([c.id, c.date, c.nom, c.type, c.lieu, c.budget, c.correspond].join(' | ')); }); }
  finally { compteAutorise_ = saveAuth; }
}
