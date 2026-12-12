const first = $input.first().json || {};
const raw = String(first.output ?? '').trim();
const cat = $('Build Catalog').first().json;
let shrink = {};
try { shrink = $('Shrink Catalog').first().json || {}; } catch (e) {}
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
return [{ json: { reply, listings, total: cat.count || 0, source: cat.sheetError ? 'error' : source } }];
