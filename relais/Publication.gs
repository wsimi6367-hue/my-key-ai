// My Key — publication du site public dans Google Apps Script (remplace le workflow n8n « My Key – Publication », 13/12/2026).
// Lit l'onglet Biens, garde les biens Disponibles de 60 jours au plus (ID uniques, sans doublon) et écrit un fichier JSON public sur Drive,
// lu par le site https://my-key-7s8.pages.dev (projet Cloudflare « my-key », mykey-site/functions/[[path]].js, constante DATA_URL).
// JAMAIS de téléphone, e-mail, lien d'origine, photo ni nom d'annonceur (retirés aussi des textes). Moins de 50 biens → rien n'est publié.
// Ensuite, IndexNow (Bing → ChatGPT / Copilot) est prévenu des fiches nouvelles ou retirées.
//
// Mise en route (une seule fois) : fonction « installerPublication » puis Exécuter (crée le fichier public au premier passage).
// Essai sans rien écrire : fonction « essaiPublication ».

var PUB_NOM = 'My Key - annonces publiques (Apps Script).json';
// Changer HOST quand le vrai nom de domaine sera relié au projet Cloudflare « my-key ».
var INDEXNOW_HOST = 'my-key-7s8.pages.dev';
var INDEXNOW_KEY = '64f37f38ebd1828c4b61dd14aeca126b';

function installerPublication() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'publierSite') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('publierSite').timeBased().everyHours(1).create();
  console.log('Publication programmée toutes les heures. Premier passage maintenant :');
  console.log(JSON.stringify(publierSite()));
}

function essaiPublication() {
  var data = construirePublic_(lireBiens_().sheet.values || []);
  console.log(JSON.stringify({ total: data.total, exclus: data.exclus, octets: JSON.stringify(data).length, exemple: data.biens.slice(0, 2) }));
}

function publierSite() {
  var lu = lireBiens_();
  if (lu.sheet.error) throw new Error('Lecture du Sheet impossible : ' + lu.sheet.error);
  // lève une erreur (rien n'est publié, l'ancien fichier reste en ligne) si en-têtes introuvables ou moins de 50 biens
  var data = construirePublic_(lu.sheet.values || []);
  var json = JSON.stringify(data);
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PUB_FILE_ID'), file = null;
  if (id) { try { file = DriveApp.getFileById(id); if (file.isTrashed()) file = null; } catch (e) { file = null; } }
  if (!file) {
    file = DriveApp.createFile(PUB_NOM, json, 'application/json');
    props.setProperty('PUB_FILE_ID', file.getId());
  } else {
    file.setContent(json);
  }
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { console.warn('Partage public impossible : ' + e); }
  var out = { fichier: file.getId(), total: data.total, exclus: data.exclus, octets: json.length };
  try { out.indexNow = indexNow_(data.biens.map(function (b) { return b.id; })); } catch (e) { out.indexNow = 'erreur : ' + e; }
  return out;
}

// IndexNow : la liste des ID envoyés n'est mémorisée qu'après acceptation (200 / 202) ; sinon tout est renvoyé la fois suivante.
// Mémoire répartie sur plusieurs propriétés du script (9 ko max chacune).
function indexNow_(ids) {
  var props = PropertiesService.getScriptProperties();
  var meta = JSON.parse(props.getProperty('INDEXNOW_META') || '{}');
  var prevList = [];
  for (var k = 0; k < (meta.parts || 0); k++) prevList = prevList.concat((props.getProperty('INDEXNOW_' + k) || '').split(',').filter(String));
  var base = 'https://' + INDEXNOW_HOST;
  var first = meta.host !== INDEXNOW_HOST || !meta.parts;
  var prev = new Set(first ? [] : prevList), now = new Set(ids);
  var nouveaux = ids.filter(function (i) { return !prev.has(i); });
  var retires = first ? [] : prevList.filter(function (i) { return !now.has(i); });
  var urls;
  if (first) {
    urls = ['/', '/nouveautes', '/marche', '/recherche', '/biens', '/a-propos', '/llms.txt'].map(function (p) { return base + p; })
      .concat(ids.map(function (i) { return base + '/biens/' + i; }));
  } else {
    if (!nouveaux.length && !retires.length) return { envoye: 0 };
    urls = [base + '/', base + '/nouveautes', base + '/marche'].concat(nouveaux.concat(retires).map(function (i) { return base + '/biens/' + i; }));
  }
  var r = UrlFetchApp.fetch('https://api.indexnow.org/indexnow', {
    method: 'post', contentType: 'application/json; charset=utf-8', muteHttpExceptions: true,
    payload: JSON.stringify({ host: INDEXNOW_HOST, key: INDEXNOW_KEY, keyLocation: base + '/' + INDEXNOW_KEY + '.txt', urlList: urls.slice(0, 10000) })
  });
  var code = r.getResponseCode();
  if (code === 200 || code === 202) {
    var parts = []; // 600 ID par propriété (≈ 6 ko), sans jamais couper un ID
    for (var p = 0; p < ids.length; p += 600) parts.push(ids.slice(p, p + 600).join(','));
    for (var q = 0; q < (meta.parts || 0); q++) props.deleteProperty('INDEXNOW_' + q);
    var o = {}; parts.forEach(function (x, j) { o['INDEXNOW_' + j] = x; });
    o.INDEXNOW_META = JSON.stringify({ host: INDEXNOW_HOST, parts: parts.length });
    props.setProperties(o);
  }
  return { envoye: urls.length, nouveaux: nouveaux.length, retires: retires.length, statut: code };
}

// Code repris du nœud n8n « Build Public Data », sans changement de logique.
function construirePublic_(values) {
  // My Key – données publiques : biens Disponibles, SANS contact, lien d'origine, photo ni nom d'annonceur.
  const norm = h => String(h ?? '').trim();
  const hi = values.findIndex(r => Array.isArray(r) && r.some(c => norm(c) === 'Titre / résumé'));
  if (hi < 0) throw new Error('En-têtes introuvables : rien n\'est publié (le fichier public garde la version précédente).');
  const header = values[hi].map((h, j) => norm(h) || (j === 0 ? 'ID' : ''));
  const clean = v => { const t = String(v ?? '').trim(); return /^#(ERROR|N\/A|REF|VALUE|NAME|DIV)/i.test(t) ? '' : t; };
  const num = v => { const t = clean(v); if (!t) return null; const x = Number(t.replace(/[^0-9.,]/g, '').replace(',', '.')); return Number.isFinite(x) && x > 0 ? x : null; };
  const toIso = v => { const m = clean(v).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/); if (!m) return null; const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0))); return isNaN(d) ? null : d.toISOString(); };
  const nrm = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const ABJ = ['Cocody','Abobo','Adjamé','Attécoubé','Koumassi','Marcory','Plateau','Port-Bouët','Treichville','Yopougon','Anyama','Bingerville','Songon','Brofodoumé'];
  // Retire téléphones, e-mails, liens et le nom de l'annonceur. Les prix (« 13 000 000 ») sont gardés.
  const scrub = (t, names) => {
    let s = String(t || '');
    s = s.replace(/https?:\/\/\S+|www\.\S+/gi, ' ').replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, ' ');
    s = s.replace(/(?:\+|00)?\d[\d\s.\-\/]{6,}\d/g, m => {
      const d = m.replace(/\D/g, '');
      if (/^\d{1,3}(?:[ .\u00a0\u202f]\d{3})+$/.test(m.trim()) && !/^0[1-9]/.test(m.trim()) && d.length <= 12) return m;
      return d.length >= 8 ? ' ' : m;
    });
    for (const nm of names) if (nm && nm.length >= 3) s = s.split(nm).join(' ');
    s = s.replace(/\b(whats?app|wa|tel|tél|téléphone|contact|appel(ez|er)?)\s*[:\-]?\s*(?=[\s,.;]|$)/gi, ' ');
    return s.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1').trim();
  };
  const TIME = /\b\d{1,2}\s*[h:]\s*\d{0,2}\b/i;
  const cleanTitle = (titre, names) => {
    const parts = titre.split(/\s+[-–]\s+/);
    const kept = parts.filter((p, i) => i === 0 || !(TIME.test(p) || names.some(nm => nm && nm.length >= 3 && nrm(p).includes(nrm(nm)))));
    return scrub(kept.join(' – '), names).slice(0, 140);
  };
  const now = Date.now();
  const MAX_AGE = 60 * 864e5; // annonces de plus de 60 jours retirées du site
  const seenId = new Set(), seenUrl = new Set();
  const biens = [];
  let exclus = { nonDisponible: 0, sansId: 0, doublonId: 0, doublonLien: 0, tropVieux: 0 };
  values.forEach((r, i) => {
    if (i === hi || !Array.isArray(r) || !r.some(c => norm(c) !== '')) return;
    const o = {}; header.forEach((h, j) => { if (h) o[h] = r[j] ?? ''; });
    const titre = clean(o['Titre / résumé']);
    if (!titre || /^exemple/i.test(titre)) return;
    const id = clean(o['ID']).toUpperCase();
    if (!/^BIEN-\d{1,6}$/.test(id)) { exclus.sansId++; return; }
    const dup = seenId.has(id); seenId.add(id);
    if (clean(o['Disponibilité']) !== 'Disponible') { exclus.nonDisponible++; return; }
    if (dup) { exclus.doublonId++; return; }
    // Même lien ET même titre ET même prix = la même annonce saisie deux fois (une publication peut présenter plusieurs biens).
    const url = clean(o['URL de la publication']).toLowerCase().replace(/[?#].*$/, '').replace(/\/+$/, '');
    const key = url + '|' + nrm(titre).replace(/[^a-z0-9]/g, '') + '|' + num(o['Prix']);
    if (url && seenUrl.has(key)) { exclus.doublonLien++; return; }
    if (url) seenUrl.add(key);
    const publie = toIso(o['Date et heure de publication']) || toIso(o["Date et heure d'enregistrement"]);
    if (publie && now - Date.parse(publie) > MAX_AGE) { exclus.tropVieux++; return; }
    const names = [clean(o['Publié par (nom)'])].filter(Boolean);
    const loc = clean(o['Localisation (choisir)']);
    const parts = loc.split(/\s+[–-]\s+/);
    let quartier = parts.length >= 3 ? parts[2] : (parts.length === 2 ? parts[1] : '');
    let commune = clean(o['Commune']) || parts[0] || '';
    let zone = clean(o['Zone']);
    if (/autre|\?/i.test(commune)) commune = ''; if (/autre|\?/i.test(zone)) zone = ''; if (/autre|\?/i.test(quartier)) quartier = '';
    let ville = clean(o['Ville']) || (ABJ.includes(commune) ? 'Abidjan' : '');
    const per = clean(o['Périodicité']);
    let typeTx = clean(o['Type de location / vente']);
    if (!typeTx) typeTx = clean(o['Transaction']) === 'Vente' ? 'Vente' : (/Journalier|Hebdomadaire/.test(per) ? 'Location courte durée' : (clean(o['Transaction']) ? 'Location longue durée' : ''));
    const meubleTxt = clean(o['Meublé']);
    const meuble = meubleTxt === 'Oui' ? true : (meubleTxt === 'Non' ? false : (/meubl/i.test(clean(o['Type de bien'])) ? true : null));
    biens.push({
      id, type: clean(o['Type de bien']), transaction: typeTx, categorie: clean(o['Catégorie']), standing: clean(o['Standing']),
      resume: cleanTitle(titre, names),
      ville, commune, zone, quartier, repere: scrub(clean(o['Repère / adresse']), names).slice(0, 100),
      prix: num(o['Prix']), periodicite: per, conditions: scrub(clean(o['Conditions (caution, avance…)']), names).slice(0, 160),
      surface: num(o['Surface (m²)']), pieces: num(o['Pièces']), chambres: num(o['Chambres']), sdb: num(o['Salles de bain']),
      meuble, capacite: num(o['Capacité (personnes)']),
      equipements: scrub(clean(o['Équipements']), names).slice(0, 200), description: scrub(clean(o['Description']), names).slice(0, 500),
      publieLe: publie, verifieLe: toIso(o['Dernière vérification']),
      source: clean(o['Plateforme']) || 'Réseaux sociaux',
      typeAnnonceur: clean(o["Type d'annonceur"]),
    });
  });
  if (biens.length < 50) throw new Error('Moins de 50 biens trouvés (' + biens.length + ') : publication annulée par prudence.');
  biens.sort((a, b) => (Date.parse(b.publieLe || 0) || 0) - (Date.parse(a.publieLe || 0) || 0));
  return { version: 1, generatedAt: new Date(now).toISOString(), total: biens.length, exclus, biens };
}
