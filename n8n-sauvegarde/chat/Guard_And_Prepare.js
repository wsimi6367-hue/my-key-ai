const j = $input.first().json;
const b = j.body || j || {};
const sid = String(b.sessionId || '').trim();
const msg = String(b.message || '').trim().slice(0, 1500);
const hist = Array.isArray(b.history) ? b.history.slice(-12) : [];
const p = b.profile && typeof b.profile === 'object' ? b.profile : null;
const prenom = p ? String(p.prenom || '').replace(/[^\p{L} '\-]/gu, '').trim().slice(0, 40) : '';
const commune = p ? String(p.commune || '').replace(/[^\p{L} '\-]/gu, '').trim().slice(0, 40) : '';
if (!/^[a-zA-Z0-9_-]{8,64}$/.test(sid) || !msg) return [{ json: { blocked: true, reply: "Je n'ai pas bien reçu votre message. Pouvez-vous réessayer ?" } }];
const st = $getWorkflowStaticData('global');
const day = new Date().toISOString().slice(0, 10);
if (st.day !== day) { st.day = day; st.counts = {}; st.total = 0; }
st.counts = st.counts || {};
st.counts[sid] = (st.counts[sid] || 0) + 1;
st.total = (st.total || 0) + 1;
if (st.counts[sid] > 80 || st.total > 3000) return [{ json: { blocked: true, reply: "Vous avez atteint la limite de messages pour aujourd'hui. Revenez demain, je serai là pour continuer votre recherche." } }];
// 3000 caractères par message : assez pour garder la liste des biens déjà montrés (jusqu'à 50).
const transcript = hist.map(h => (h && h.role === 'user' ? 'Client' : 'My Key AI') + ' : ' + String((h && h.content) || '').slice(0, 3000)).join('\n');
const profil = prenom || commune ? 'Client connecté à son compte' + (prenom ? ', prénom : ' + prenom : '') + (commune ? ', commune où il cherche en priorité : ' + commune : '') + '.' : 'Client non connecté.';
return [{ json: { blocked: false, sessionId: sid, message: msg, transcript, profil } }];