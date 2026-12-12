const res = $('Read Listings Sheet').first().json || {};
const ph = (($input.first().json || {}).values) || [];
if (!Array.isArray(res.values)) return [{ json: res }];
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
return [{ json: { ...res, values } }];