const res = $input.first().json || {};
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
return [{ json: { count: all.length, sheetError: sheetError || hi < 0, headerRow: hi + 1, catalog: listings.length ? '' : empty, listings, autres } }];
