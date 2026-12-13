// My Key AI — Gardien anti-écrasement dans Google Apps Script (remplace le workflow n8n « My Key AI – Gardien », 13/12/2026).
// Même logique que n8n : compare l'onglet Biens à la copie de référence ; si une ligne a été écrasée par un autre bien
// (même ligne, autre ID et autre titre + lien, et l'ancien bien n'existe plus nulle part) :
//   1) le bien écrasant est recopié en fin de tableau avec un nouvel ID ;
//   2) l'ancien bien est remis à sa place (seulement si la ligne n'a pas changé entre-temps).
// Jamais de suppression. Plus de 60 lignes touchées → rien n'est fait, c'est signalé dans le Journal.
// Après chaque passage, la copie de référence est réécrite ; l'onglet « Journal » de la copie garde chaque réparation.
//
// Mise en route (une seule fois) : choisir la fonction « installerGardien » puis Exécuter.
// Essai sans rien écrire : fonction « essaiGardien » (résultat dans le journal d'exécution).

var GARDIEN_REF_ID = '1-ktuFROd2SfG_BbY-zgMxr9TdagsEylyQMzv4sJNxH4';
var GARDIEN_NC = 38, GARDIEN_PH = [22, 23];

function installerGardien() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'gardien') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('gardien').timeBased().everyHours(1).create();
  console.log('Gardien programmé toutes les heures. Premier passage maintenant :');
  console.log(JSON.stringify(gardien()));
}

function essaiGardien() { console.log(JSON.stringify(gardien({ dryRun: true }))); }

function gardien(opts) {
  var dry = !!(opts && opts.dryRun);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(60000)) return { mode: 'occupe', message: 'Un autre passage du gardien est en cours.' };
  try { return gardienPasse_(dry); } finally { lock.releaseLock(); }
}

function gardienLire_(sh) {
  var n = Math.min(sh.getLastRow(), MAX_ROWS);
  if (n < 1) return { values: [], phones: [] };
  var cols = Math.min(Math.max(sh.getLastColumn(), 1), GARDIEN_NC);
  var values = sh.getRange(1, 1, n, cols).getDisplayValues();
  var phones = cols >= 24 ? sh.getRange(1, 23, n, 2).getFormulas() : [];
  return { values: values, phones: phones };
}

function gardienPasse_(dry) {
  const s = v => String(v ?? '').trim();
  const NC = GARDIEN_NC, PH = GARDIEN_PH;
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const main = ss.getSheetByName('Biens');
  const ref = SpreadsheetApp.openById(GARDIEN_REF_ID);
  const refSh = ref.getSheetByName('Biens');
  const okHeader = h => Array.isArray(h) && s(h[0]) === 'ID' && s(h[5]) === 'Titre / résumé' && s(h[37]) === 'Capacité (personnes)';
  const resolve = (rows, fx) => rows.map((r, i) => { const o = []; for (let j = 0; j < NC; j++) { let v = s(r && r[j]); if (PH.includes(j) && v.startsWith('#')) { let f = s(fx[i] && fx[i][j - 22]); if (f.startsWith('=')) f = f.slice(1); if (f && !f.startsWith('#')) v = f; } o.push(v); } return o; });
  const out = { mode: 'ok', dry, restaures: [], deplaces: [], disparus: [], message: '' };

  const lu = gardienLire_(main);
  const M = lu.values;
  if (!okHeader(M[0])) { out.mode = 'bloque'; out.message = "Titres de colonnes de l'onglet Biens inattendus : rien n'est fait."; gardienJournal_(ref, out, [], M.length); return out; }
  const cur = resolve(M, lu.phones);
  const full = r => r.some(v => v);
  const key = r => r[5] + '\u0001' + r[26];
  let last = 1; cur.forEach((r, i) => { if (full(r)) last = i + 1; });
  const S = gardienLire_(refSh).values;

  if (!S.length || !okHeader(S[0])) {
    out.mode = 'init'; out.message = 'Première copie de référence.';
    if (!dry) gardienCopie_(refSh, cur);
    return out;
  }
  const snap = S.map(r => { const o = []; for (let j = 0; j < NC; j++) o.push(s(r && r[j]).replace(/^'(?=[=+\-@])/, '')); return o; });
  const count = {}; cur.slice(1).forEach(r => { if (r[5]) count[key(r)] = (count[key(r)] || 0) + 1; });
  const over = [];
  for (let n = 2; n <= Math.min(cur.length, snap.length); n++) {
    const a = snap[n - 1], b = cur[n - 1];
    if (!a[5] || !b[5]) continue;
    if (key(a) === key(b) || a[0] === b[0]) continue;
    if (count[key(a)]) continue; // l'ancien bien existe encore ailleurs : simple déplacement, rien à faire
    over.push(n);
  }
  const overSet = new Set(over);
  snap.slice(1).forEach((a, i) => { if (a[5] && !count[key(a)] && !overSet.has(i + 2)) out.disparus.push(a[0] || ('ligne ' + (i + 2))); });
  if (over.length > 60) {
    out.mode = 'bloque'; out.message = over.length + ' lignes semblent écrasées : trop pour une réparation automatique, vérification humaine nécessaire.';
    if (!dry) gardienJournal_(ref, out, [], cur.length);
    return out;
  }
  let maxId = 0; cur.slice(1).forEach(r => { const m = r[0].match(/^BIEN-(\d+)$/); if (m) maxId = Math.max(maxId, +m[1]); });
  const toCell = (v, j) => { if (!v) return ''; if (PH.includes(j) || /^[=+\-@]/.test(v)) return "'" + v; if ([10, 13, 14, 15, 16, 37].includes(j)) { const d = v.replace(/[\s  ]/g, ''); if (/^\d+([.,]\d+)?$/.test(d)) return d; } return v; };
  const appendValues = [], restore = [];
  over.forEach(n => {
    const b = cur[n - 1], a = snap[n - 1];
    if (count[key(b)] === 1) { maxId += 1; const nid = 'BIEN-' + String(maxId).padStart(4, '0'); appendValues.push(b.map((v, j) => j === 0 ? nid : toCell(v, j))); out.deplaces.push({ ancienId: b[0], nouvelId: nid, titre: b[5].slice(0, 60), ligneEcrasee: n }); }
    restore.push({ row: n, expectId: b[0], expectTitle: b[5], values: a.map((v, j) => toCell(v, j)) });
    out.restaures.push({ ligne: n, id: a[0], titre: a[5].slice(0, 60) });
  });
  if (over.length) out.mode = 'repare';
  out.message = over.length ? over.length + ' bien(s) écrasé(s) détecté(s)' : 'Aucun écrasement.';
  if (dry) return out;

  const skipped = [], restored = [];
  if (over.length) {
    // 1) le bien écrasant est recopié en fin de tableau (lignes insérées : rien n'est écrasé)
    if (appendValues.length) {
      main.insertRowsAfter(last, appendValues.length);
      main.getRange(last + 1, 1, appendValues.length, NC).setValues(appendValues);
    }
    // 2) l'ancien bien est remis à sa place, seulement si la ligne n'a pas changé entre-temps
    restore.forEach(x => {
      const r = main.getRange(x.row, 1, 1, 6).getDisplayValues()[0];
      if (s(r[0]) === x.expectId && s(r[5]) === x.expectTitle) { try { main.getRange(x.row, 1, 1, NC).setValues([x.values]); restored.push(x.row); } catch (e) { skipped.push(x.row + ' (' + e.message + ')'); } }
      else skipped.push(x.row);
    });
    SpreadsheetApp.flush();
    out.mode = skipped.length ? 'réparé en partie' : 'réparé';
    if (skipped.length) out.message += ' ; non restaurées car modifiées entre-temps : lignes ' + skipped.join(', ');
  }
  // Nouvelle copie de référence, relue après réparation
  const apres = gardienLire_(main);
  const rows = resolve(apres.values, apres.phones);
  if (rows[0] && rows[0][0] === 'ID' && rows[0][5] === 'Titre / résumé') gardienCopie_(refSh, rows);
  const restoredIds = out.restaures.filter(x => restored.includes(x.ligne)).map(x => x.id);
  if (out.mode !== 'ok' || out.disparus.length) gardienJournal_(ref, out, restoredIds, rows.length);
  return out;
}

// Copie de référence : texte brut (format « texte » pour que rien ne soit converti).
function gardienCopie_(refSh, rows) {
  const NC = GARDIEN_NC;
  const max = Math.max(refSh.getMaxRows(), rows.length);
  if (refSh.getMaxRows() < rows.length) refSh.insertRowsAfter(refSh.getMaxRows(), rows.length - refSh.getMaxRows());
  if (refSh.getMaxColumns() < NC) refSh.insertColumnsAfter(refSh.getMaxColumns(), NC - refSh.getMaxColumns());
  // la copie contient les listes / règles de validation du vrai Sheet (ex. Prix « nombre uniquement ») : on les retire, ce n'est qu'une copie
  refSh.getRange(1, 1, max, refSh.getMaxColumns()).clearDataValidations();
  refSh.getRange(1, 1, max, NC).clearContent();
  // format « texte brut » : rien n'est interprété (ni formule, ni nombre, ni date), comme une écriture RAW
  const rg = refSh.getRange(1, 1, rows.length, NC);
  rg.setNumberFormat('@');
  rg.setValues(rows);
}

function gardienJournal_(ref, out, restoredIds, nbLignes) {
  let j = ref.getSheetByName('Journal');
  if (!j) { j = ref.insertSheet('Journal'); j.appendRow(['Date', 'Résultat', 'Biens remis en place', 'Biens déplacés en fin de tableau', 'Biens disparus', 'Lignes', 'Message']); }
  j.appendRow([
    Utilities.formatDate(new Date(), 'Africa/Abidjan', 'yyyy-MM-dd HH:mm'), out.mode, (restoredIds || []).join(', '),
    (out.deplaces || []).map(x => x.ancienId + ' → ' + x.nouvelId).join(', '), (out.disparus || []).slice(0, 40).join(', '),
    String(nbLignes), out.message
  ]);
}
