import { CONFIG } from "./config.js";
import { GEO } from "./geo.js";
import { ICONS, TYPE_ICON } from "./icons.js";
import { PLACES, norm } from "./search.js";
import { askAssistant, newSessionId } from "./api.js";
import { authEnabled, watchUser, signUp, signIn, signOutUser, resetPassword, saveConversation, listConversations, getConversation, deleteConversation, deleteAccount, getIdToken, setProfil, PROFILS } from "./auth.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- Mémoire locale (facultative : l'appli marche sans) ---------- */
const STORE_KEY = "mykeyai.chat.v1";
const store = {
  read() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || "null"); } catch { return null; } },
  write(v) { try { localStorage.setItem(STORE_KEY, JSON.stringify(v)); } catch {} },
  clear() { try { localStorage.removeItem(STORE_KEY); } catch {} },
};

const saved = store.read();
const newConvId = () => "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const state = {
  sessionId: saved?.sessionId || newSessionId(),
  convId: saved?.convId || newConvId(),
  convs: [],
  messages: Array.isArray(saved?.messages) ? saved.messages.slice(-40) : [], // { role, content, listings? }
  tx: "Location", types: new Set(), place: null,
  tts: false, busy: false,
};
const persist = () => {
  // Jusqu'à 50 fiches par réponse : on limite la taille gardée sur l'appareil (environ 3 Mo).
  let msgs = state.messages.slice(-40);
  while (msgs.length > 2 && JSON.stringify(msgs).length > 3000000) msgs = msgs.slice(2);
  store.write({ sessionId: state.sessionId, convId: state.convId, messages: msgs });
  if (state.user && state.messages.length) {
    saveConversation(state.user.uid, state.convId, state.messages);
    // Mise à jour immédiate de la liste affichée dans le menu.
    const i = state.convs.findIndex((c) => c.id === state.convId);
    const item = { id: state.convId, title: (state.convs[i]?.title) || convTitleLocal(), updatedAt: Date.now(), count: state.messages.length };
    if (i >= 0) state.convs.splice(i, 1);
    state.convs.unshift(item);
    renderConvs();
  }
};
const convTitleLocal = () => {
  const t = String(state.messages.find((m) => m.role === "user")?.content || "Conversation").replace(/\s+/g, " ").trim();
  return t.length > 60 ? t.slice(0, 57) + "…" : t;
};
const profileForApi = () => (state.user ? { prenom: state.user.prenom || "", commune: state.user.commune || "" } : null);

/* ---------- Mise en place ---------- */
function paintIcons(root = document) {
  $$("[data-icon]", root).forEach((el) => { el.innerHTML = ICONS[el.dataset.icon] || ""; });
  $$("[data-logo]", root).forEach((el) => { el.innerHTML = '<span class="logo-mark" aria-hidden="true"></span><div class="word">my key ai</div>'; });
}

const TYPES = ["Terrain", "Studio", "Villa", "Duplex", "Appartement", "Maison", "Chambre", "Bureau"];
function renderTypeChips() {
  $("#type-chips").innerHTML = TYPES.map((t) => `<button class="chip${state.types.has(t) ? " on" : ""}" data-type="${t}" aria-pressed="${state.types.has(t)}">${t}</button>`).join("");
}

const SUGGESTIONS = [
  [["Louer un studio", "Je veux louer un studio"], ["Acheter une villa", "Je veux acheter une villa"], ["Trouver un terrain", "Je cherche un terrain à acheter"], ["Louer un duplex", "Je veux louer un duplex"]],
  [["Nouveautés", "Montrez-moi les annonces les plus récentes"], ["Quartiers populaires", "Dans quelles communes avez-vous le plus de biens disponibles ?"], ["Petit budget", "Je veux louer pour moins de 100 000 FCFA par mois"], ["Meublés", "Je cherche un appartement ou un studio meublé à louer"]],
];
function renderSuggestions() {
  $("#suggestions").innerHTML = SUGGESTIONS.map((row) =>
    `<div class="chips">${row.map(([label, q]) => `<button class="chip" data-suggest="${esc(q)}">${esc(label)}</button>`).join("")}</div>`).join("");
}

/* ---------- Navigation ---------- */
const SCREENS = ["assistant", "recherche", "vocal"];
function route() {
  const name = SCREENS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "assistant";
  $$(".screen").forEach((s) => s.classList.toggle("active", s.id === "screen-" + name));
  $$("[data-nav]").forEach((a) => a.classList.toggle("current", a.dataset.nav === name));
  closeAll();
  if (name !== "vocal") stopListening();
}
const go = (name) => { if (location.hash !== "#" + name) location.hash = name; else route(); };

function closeAll() {
  $("#overlay").classList.remove("show");
  $("#place-sheet").classList.remove("show");
  $("#drawer").classList.remove("show");
  $("#account-sheet")?.classList.remove("show");
  $("#delete-sheet")?.classList.remove("show");
}

/* ---------- Lecture à voix haute ---------- */
// Le bouton haut-parleur active la lecture des réponses. Le choix est gardé sur l'appareil.
// Robustesse : voix française choisie explicitement, texte découpé en phrases (Chrome coupe les textes longs),
// « déblocage » au moment du clic (obligatoire sur mobile), relance si Chrome se met en pause.
const TTS_KEY = "mykeyai.tts";
const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
let frVoice = null, keepAlive = null;
function pickVoice() {
  if (!synth) return;
  const voices = synth.getVoices() || [];
  frVoice = voices.find((v) => /^fr[-_]FR/i.test(v.lang) && /google|natural|neural|online/i.test(v.name))
    || voices.find((v) => /^fr[-_]FR/i.test(v.lang))
    || voices.find((v) => /^fr/i.test(v.lang)) || null;
}
if (synth) { pickVoice(); try { synth.addEventListener("voiceschanged", pickVoice); } catch { synth.onvoiceschanged = pickVoice; } }

function chunks(text) {
  const clean = String(text || "").replace(/[*_#>`]/g, " ").replace(/\s+/g, " ").trim();
  const parts = clean.match(/[^.!?…]+[.!?…]*\s*/g) || [clean];
  const out = [];
  for (let part of parts) {
    part = part.trim();
    while (part.length > 180) {
      let cut = part.lastIndexOf(",", 180); if (cut < 60) cut = part.lastIndexOf(" ", 180); if (cut < 60) cut = 180;
      out.push(part.slice(0, cut + 1).trim()); part = part.slice(cut + 1).trim();
    }
    if (part) out.push(part);
  }
  return out;
}
function stopSpeaking() {
  clearInterval(keepAlive); keepAlive = null;
  try { synth && synth.cancel(); } catch {}
}
function say(text, { force = false } = {}) {
  if (!synth || (!state.tts && !force)) return;
  stopSpeaking();
  const list = chunks(text);
  if (!list.length) return;
  list.forEach((t, i) => {
    const u = new SpeechSynthesisUtterance(t);
    u.lang = frVoice?.lang || CONFIG.speechLang;
    if (frVoice) u.voice = frVoice;
    u.rate = 1; u.pitch = 1; u.volume = 1;
    if (i === list.length - 1) u.onend = u.onerror = () => { clearInterval(keepAlive); keepAlive = null; };
    synth.speak(u);
  });
  try { synth.resume(); } catch {}
  // Chrome (ordinateur) arrête parfois la lecture au bout de ~15 s : on la relance.
  keepAlive = setInterval(() => { if (!synth.speaking) { clearInterval(keepAlive); keepAlive = null; return; } if (synth.paused) synth.resume(); }, 5000);
}
function renderTTS() {
  const on = state.tts;
  $$('[data-action="tts"]').forEach((b) => {
    b.classList.toggle("on", on); b.innerHTML = on ? ICONS.speaker : ICONS.speakerOff;
    b.setAttribute("aria-pressed", on);
    b.setAttribute("aria-label", on ? "Désactiver la lecture à voix haute" : "Activer la lecture à voix haute");
    b.title = on ? "Lecture à voix haute activée" : "Lecture à voix haute désactivée";
  });
}
function setTTS(on, { announce = true } = {}) {
  if (on && !synth) { toast("La lecture à voix haute n'est pas disponible sur ce navigateur."); on = false; }
  state.tts = on;
  try { localStorage.setItem(TTS_KEY, on ? "1" : "0"); } catch {}
  renderTTS();
  if (!on) { stopSpeaking(); if (announce) toast("Lecture à voix haute désactivée"); return; }
  if (announce) {
    // Dit quelque chose tout de suite, pendant le clic : c'est ce qui autorise la lecture sur mobile.
    say("Lecture à voix haute activée. Je vous lirai mes réponses.", { force: true });
    toast("Lecture à voix haute activée");
  }
}
function speak(text) { say(text); }
// Sur mobile, la lecture n'est autorisée qu'après un geste de l'utilisateur : on « débloque » la voix au premier toucher.
const unlockVoice = () => {
  if (!synth || !state.tts) return;
  try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; u.lang = CONFIG.speechLang; synth.speak(u); } catch {}
};
document.addEventListener("pointerdown", unlockVoice, { once: true, capture: true });

let toastTimer = null;
function toast(msg) {
  let t = $("#toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

/* ---------- Fiches de biens (format renvoyé par le chat n8n) ---------- */
const PER = { Mensuel: " / mois", Journalier: " / jour", Hebdomadaire: " / semaine", Annuel: " / an" };
const fmtPrice = (b) => b.prix ? `${Number(b.prix).toLocaleString("fr-FR").replace(/ | /g, " ")} FCFA${PER[b.periodicite] || ""}` : "Prix sur demande";
const safeUrl = (u) => /^https?:\/\//i.test(String(u || "").trim()) ? String(u).trim() : "";

function listingCard(b) {
  const isSale = b.transaction === "Vente";
  const loc = [b.quartier && b.quartier !== "Autre / non précisé" ? b.quartier : null, b.zone && b.zone !== b.commune ? b.zone : null, b.commune, b.ville && b.ville !== b.commune && b.ville !== "Abidjan" ? b.ville : null].filter(Boolean).join(", ");
  const facts = [
    b.chambres ? `${b.chambres} ch.` : null,
    b.pieces ? `${b.pieces} pièce${b.pieces > 1 ? "s" : ""}` : null,
    b.surface ? `${b.surface} m²` : null,
    b.meuble === "Oui" ? "Meublé" : null,
  ].filter(Boolean);
  const c = b.contact || {};
  const phone = c.whatsapp || c.telephone || "";
  const digits = phone.replace(/\D/g, "");
  const img = safeUrl(b.image);
  const url = safeUrl(b.url);
  const waText = encodeURIComponent(`Bonjour, je vous contacte via My Key AI au sujet de votre annonce : ${b.titre}`);
  return `
  <article class="listing">
    <div class="media">
      ${TYPE_ICON[b.type] || TYPE_ICON.default}
      ${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}
      <span class="tag ${isSale ? "sale" : "rent"}">${isSale ? "À vendre" : "À louer"} · ${esc(b.type)}</span>
      ${b.demo ? '<span class="tag demo">Démo</span>' : ""}
    </div>
    <div class="body">
      <h3>${esc(b.titre)}</h3>
      <div class="loc">${esc(loc)}${b.repere ? ` · ${esc(b.repere)}` : ""}</div>
      <div class="price">${esc(fmtPrice(b))}</div>
      ${facts.length ? `<div class="facts">${facts.map((f) => `<span>${esc(f)}</span>`).join("")}</div>` : ""}
      ${b.conditions ? `<div class="cond">${esc(b.conditions)}</div>` : ""}
      <div class="actions">
        ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">Voir l'annonce</a>` : `<span class="off">Annonce non liée</span>`}
        ${b.demo || !digits ? `<span class="off">${b.demo ? "Contact (démo)" : "Pas de numéro"}</span>` : `<a class="wa" href="https://wa.me/${digits}?text=${waText}" target="_blank" rel="noopener">WhatsApp</a>`}
      </div>
      ${!b.demo && phone ? `<div class="contact">${esc(c.nom || "Annonceur")}${c.typeAnnonceur ? ` (${esc(c.typeAnnonceur)})` : ""} · <a href="tel:${esc(phone.replace(/[^\d+]/g, ""))}">${esc(phone)}</a></div>` : ""}
    </div>
  </article>`;
}

/* ---------- Nouveautés (écran d'accueil) ----------
   Avant toute question, le visiteur voit les derniers biens en carrousel animé (photos qui défilent, vidéos qui jouent).
   Lus par le relais Google (GET ?action=nouveautes : sans IA, cache 15 min), gardés 10 min sur le téléphone. En cas d'échec : rien. */
async function loadNews() {
  const box = $("#news");
  if (!box || !CONFIG.relayUrl) return;
  let data = null;
  try { const c = JSON.parse(sessionStorage.getItem("mykeyai.news") || "null"); if (c && Date.now() - c.t < 600000) data = c.d; } catch {}
  if (!data) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 15000);
      const r = await fetch(`${CONFIG.relayUrl}?action=nouveautes`, { signal: ctrl.signal });
      clearTimeout(t);
      data = r.ok ? await r.json() : null;
      if (data?.listings?.length) { try { sessionStorage.setItem("mykeyai.news", JSON.stringify({ t: Date.now(), d: data })); } catch {} }
    } catch { data = null; }
  }
  const list = (data?.listings || []).slice(0, CONFIG.newsCount || 12);
  if (!list.length) return;
  const row = $("#news-row");
  row.innerHTML = "";
  addCards(list, row, { noScroll: true });
  box.hidden = false;
  $("#hero").classList.add("with-news"); // accueil plus compact : les cartes se voient dès l'ouverture
}

/* ---------- Assistant ---------- */
function showConversationStarted(started) {
  $("#hero").classList.toggle("hidden", started);
  $("#suggestions").classList.toggle("hidden", started);
}
function scrollChat() { const sc = $("#chat-scroll"); sc.scrollTop = sc.scrollHeight; }
function addMsg(html, who) {
  showConversationStarted(true);
  const el = document.createElement("div");
  el.className = "msg " + who;
  el.innerHTML = html;
  $("#chat").appendChild(el);
  scrollChat();
  return el;
}
/* ---------- Carrousel de biens dans le chat ----------
   Construit à partir des fiches déjà renvoyées par le chat (data.listings : image, titre, prix, lien, contact).
   Rien n'est demandé à l'IA ni à Facebook : une image absente laisse une vignette grise. */
const PLATFORM_ICON = {
  facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="currentColor"/><path d="M13.4 19.5v-6h2l.3-2.4h-2.3V9.6c0-.7.2-1.2 1.2-1.2h1.2V6.3c-.2 0-1-.1-1.8-.1-1.8 0-3 1.1-3 3.1v1.8H9v2.4h2v6z" fill="var(--post-bg)"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.3" cy="6.7" r="1.2" fill="currentColor"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3h3c.3 2 1.6 3.4 3.5 3.6v3c-1.3 0-2.5-.4-3.5-1v6.2A5.3 5.3 0 1 1 11.7 9.5v3.1a2.3 2.3 0 1 0 2.3 2.3z" fill="currentColor"/></svg>',
  web: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 12h18M12 3c2.5 2.6 2.5 15.4 0 18M12 3c-2.5 2.6-2.5 15.4 0 18" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
};
const WA_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.3-.5 0-1 .3-3.3-.7-2.8-1.1-4.5-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.8s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.1.1.3 0 .5l-.3.5-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.7-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.3z" fill="currentColor"/></svg>';
function platformOf(b, url) {
  const p = `${b.plateforme || ""} ${domainOf(url)}`.toLowerCase();
  if (/facebook|fb\.|marketplace/.test(p)) return { key: "facebook", label: "Facebook" };
  if (/instagram/.test(p)) return { key: "instagram", label: "Instagram" };
  if (/tiktok/.test(p)) return { key: "tiktok", label: "TikTok" };
  return { key: "web", label: b.plateforme && !/^autre$/i.test(b.plateforme) ? b.plateforme : (domainOf(url) || "Annonce") };
}
function initials(name) {
  const w = String(name || "").replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] || "") + (w[1]?.[0] || "")).toUpperCase() || "MK";
}
/* Affiche My Key : montrée quand la publication n'a pas d'image accessible (groupe Facebook, publication privée,
   lien sans aperçu). Faite à partir des infos du bien : type, à louer / à vendre, prix, lieu. */
const KIND_ICON = {
  maison: '<path d="M8 30 32 10l24 20M14 26v28h36V26" /><path d="M27 54V40h10v14" />',
  immeuble: '<rect x="16" y="8" width="32" height="48" rx="2" /><path d="M23 17h6M35 17h6M23 27h6M35 27h6M23 37h6M35 37h6M28 56v-8h8v8" />',
  terrain: '<path d="M6 50 22 26l10 12 8-10 18 22z" /><path d="M40 12v14M40 12l10 4-10 4" />',
  commerce: '<path d="M10 24h44l-4-12H14zM12 24v30h40V24M24 54V38h16v16" /><path d="M10 24c0 4 4 6 7.3 6s7.3-2 7.3-6c0 4 4 6 7.4 6s7.3-2 7.3-6c0 4 4 6 7.4 6S54 28 54 24" />',
};
function kindOf(b) {
  const t = `${b.type || ""} ${b.categorie || ""}`.toLowerCase();
  if (/terrain|lot/.test(t)) return "terrain";
  if (/magasin|boutique|local|bureau|commerc|entrep/.test(t)) return "commerce";
  if (/appart|studio|chambre|immeuble|résidence|residence/.test(t)) return "immeuble";
  return "maison";
}
function posterHtml(b, url, pf, loc) {
  const vente = /vente/i.test(`${b.transaction || ""} ${b.typeTx || ""}`);
  const kind = [b.type, b.pieces ? `${b.pieces} pièce${b.pieces > 1 ? "s" : ""}` : null].filter(Boolean).join(" · ");
  return `<div class="ph-fallback poster ${vente ? "tx-vente" : "tx-loc"}">
        <span class="badge">${vente ? "À vendre" : (/court/i.test(b.typeTx || "") ? "Location courte durée" : "À louer")}</span>
        <svg class="kind-ic" viewBox="0 0 64 64" aria-hidden="true">${KIND_ICON[kindOf(b)]}</svg>
        ${kind ? `<span class="kind">${esc(kind)}</span>` : ""}
        <span class="price">${esc(fmtPrice(b))}</span>
        ${loc ? `<span class="where">${esc(loc)}</span>` : ""}
        <span class="src">Photos sur l'annonce · <span class="dom">${esc(domainOf(url) || pf.label)}</span></span>
      </div>`;
}
function postCard(b) {
  const c = b.contact || {};
  const phone = c.whatsapp || c.telephone || "";
  const digits = phone.replace(/\D/g, "");
  const img = safeUrl(b.image);
  const url = safeUrl(b.url);
  const loc = [b.quartier && b.quartier !== "Autre / non précisé" ? b.quartier : null, b.zone && b.zone !== b.commune ? b.zone : null, b.commune].filter(Boolean).join(", ");
  const author = c.nom || "Annonceur";
  const pf = platformOf(b, url);
  const waText = encodeURIComponent(`Bonjour, je vous contacte via My Key AI au sujet de votre annonce : ${b.titre}`);
  return `
  <article class="post${url ? " linked" : ""}"${url ? ` data-url="${esc(url)}" role="link" tabindex="0" aria-label="${esc(b.titre)} : ouvrir l'annonce"` : ""}>
    <header class="who">
      <span class="avatar" aria-hidden="true">${esc(initials(author))}</span>
      <span class="names"><b>${esc(author)}</b><small class="pf pf-${pf.key}">${PLATFORM_ICON[pf.key]}${esc(pf.label)}</small></span>
    </header>
    <p class="text">${esc(b.titre)}</p>
    <div class="ph">
      ${posterHtml(b, url, pf, loc)}
      ${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
    </div>
    <footer class="meta">
      <span class="mp"><b>${esc(fmtPrice(b))}</b>${loc ? `<small>${esc(loc)}</small>` : ""}<span class="mk-badge"><i aria-hidden="true"></i>Trouvé par My Key AI</span></span>
      ${!b.demo && digits ? `<a class="wa" href="https://wa.me/${digits}?text=${waText}" target="_blank" rel="noopener" aria-label="Contacter l'annonceur sur WhatsApp">${WA_ICON}</a>` : ""}
    </footer>
  </article>`;
}
function addCards(listings, root = $("#chat"), opts = {}) {
  const wrap = document.createElement("div");
  wrap.className = "carousel";
  wrap.innerHTML = `<div class="track">${listings.map(postCard).join("")}</div>
    <button class="nav prev" type="button" aria-label="Biens précédents" hidden>‹</button>
    <button class="nav next" type="button" aria-label="Biens suivants" hidden>›</button>`;
  const track = wrap.querySelector(".track");
  const prev = wrap.querySelector(".prev"), next = wrap.querySelector(".next");
  const update = () => {
    prev.hidden = track.scrollLeft < 8;
    next.hidden = track.scrollLeft + track.clientWidth >= track.scrollWidth - 8;
  };
  const step = () => (track.querySelector(".post")?.offsetWidth || 260) + 12;
  prev.addEventListener("click", () => track.scrollBy({ left: -step(), behavior: "smooth" }));
  next.addEventListener("click", () => track.scrollBy({ left: step(), behavior: "smooth" }));
  track.addEventListener("scroll", update, { passive: true });
  // Toucher une carte (hors boutons) : visionneuse plein écran dans l'appli (photos en grand) ; l'annonce d'origine reste à un bouton.
  wrap.querySelectorAll(".post").forEach((card, i) => { card._bien = listings[i]; });
  const open = (e) => {
    const card = e.target.closest(".post");
    if (!card || e.target.closest("a, button")) return;
    openViewer(card);
  };
  track.addEventListener("click", open);
  track.addEventListener("keydown", (e) => { if (e.key === "Enter") open(e); });
  // Image : celle du Sheet d'abord ; si elle manque ou ne s'affiche pas, aperçu du lien (/api/preview), sinon carte grise.
  wrap.querySelectorAll(".post").forEach((card) => {
    const img = card.querySelector(".ph img");
    if (!img) return previewImage(card);
    img.addEventListener("error", () => { (card._badImg ||= new Set()).add(img.src); img.remove(); previewImage(card); }, { once: true });
  });
  root.appendChild(wrap);
  wrap.querySelectorAll(".post").forEach(watchCard); // animation : photos qui défilent, vidéos qui jouent (cartes visibles)
  requestAnimationFrame(update);
  if (!opts.noScroll) scrollChat();
}
/* ---------- Visionneuse plein écran ----------
   Photos du bien en grand, à faire défiler (glisser, flèches, clavier), sans quitter l'appli.
   Photos : celles du Sheet (Image principale + Autres images) et l'aperçu du lien. Publication Facebook publique sans photo enregistrée :
   le lecteur officiel de Facebook en grand. Sinon l'affiche My Key. Bouton « Voir l'annonce » pour aller sur la plateforme. */
function bienImages(b, card) {
  const list = [];
  const add = (u) => { u = safeUrl(u); if (u && !list.includes(u)) list.push(u); };
  add(b.image);
  String(b.autresImages || "").match(/https?:\/\/[^\s,;|"'<>]+/g)?.forEach(add);
  const shown = card.querySelector(".ph img");
  if (shown?.complete && shown.naturalWidth) add(shown.src);
  return list.filter((u) => !card._badImg?.has(u));
}
let viewerEl = null;
function closeViewer(fromPop) {
  if (!viewerEl) return;
  viewerEl.remove(); viewerEl = null;
  document.body.classList.remove("viewer-open");
  pauseAllCards();
  if (!fromPop && history.state?.viewer) history.back();
}
window.addEventListener("popstate", () => closeViewer(true)); // bouton Retour du téléphone : ferme la visionneuse
function openViewer(card) {
  const b = card._bien || {};
  const url = card.dataset.url || "";
  const imgs = bienImages(b, card);
  const fbOn = card.querySelector(".fbwrap.on");
  const c = b.contact || {};
  const digits = String(c.whatsapp || c.telephone || "").replace(/\D/g, "");
  const loc = [b.quartier && b.quartier !== "Autre / non précisé" ? b.quartier : null, b.zone && b.zone !== b.commune ? b.zone : null, b.commune].filter(Boolean).join(", ");
  const pf = platformOf(b, url);
  const waText = encodeURIComponent(`Bonjour, je vous contacte via My Key AI au sujet de votre annonce : ${b.titre}`);
  // Sans photo utilisable : publication Facebook en grand si elle est publique, sinon l'affiche My Key.
  const fallbackStage = () => fbOn ? `<div class="v-fb"></div>` : `<div class="v-poster post">${posterHtml(b, url, pf, loc)}</div>`;
  closeViewer(true);
  viewerEl = document.createElement("div");
  viewerEl.className = "viewer";
  viewerEl.setAttribute("role", "dialog");
  viewerEl.setAttribute("aria-modal", "true");
  viewerEl.setAttribute("aria-label", b.titre || "Annonce");
  viewerEl.innerHTML = `
    <header class="v-top">
      <button class="v-close" type="button" aria-label="Fermer">✕</button>
      <span class="v-count">${imgs.length > 1 ? `1 / ${imgs.length}` : ""}</span>
    </header>
    <div class="v-stage">
      ${imgs.length
        ? `<div class="v-track">${imgs.map((u) => `<figure class="v-slide"><img src="${esc(u)}" alt="" referrerpolicy="no-referrer"></figure>`).join("")}</div>
           ${imgs.length > 1 ? `<button class="v-nav prev" type="button" aria-label="Photo précédente">‹</button><button class="v-nav next" type="button" aria-label="Photo suivante">›</button>` : ""}`
        : fallbackStage()}
    </div>
    <footer class="v-info">
      <p class="v-title">${esc(b.titre || "")}</p>
      <p class="v-mp"><b>${esc(fmtPrice(b))}</b>${loc ? ` · ${esc(loc)}` : ""}</p>
      ${b.description ? `<p class="v-desc">${esc(String(b.description).slice(0, 600))}</p>` : ""}
      <div class="v-actions">
        ${!b.demo && digits ? `<a class="v-btn wa" href="https://wa.me/${digits}?text=${waText}" target="_blank" rel="noopener">${WA_ICON}<span>WhatsApp</span></a>` : ""}
        ${url ? `<a class="v-btn" href="${esc(url)}" target="_blank" rel="noopener">${PLATFORM_ICON[pf.key]}<span>Voir l'annonce</span></a>` : ""}
      </div>
    </footer>`;
  document.body.appendChild(viewerEl);
  document.body.classList.add("viewer-open");
  pauseAllCards();
  history.pushState({ ...(history.state || {}), viewer: 1 }, "");
  const v = viewerEl;
  v.querySelector(".v-close").addEventListener("click", () => closeViewer());
  v.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeViewer();
    if (e.key === "ArrowRight") go(1);
    if (e.key === "ArrowLeft") go(-1);
  });
  v.tabIndex = -1; v.focus();
  // Défilement des photos
  const track = v.querySelector(".v-track");
  const count = v.querySelector(".v-count");
  const cur = () => (track ? Math.round(track.scrollLeft / Math.max(1, track.clientWidth)) : 0);
  const go = (d) => { if (track) track.scrollTo({ left: (cur() + d) * track.clientWidth, behavior: "smooth" }); };
  if (track) {
    v.querySelector(".v-nav.prev")?.addEventListener("click", () => go(-1));
    v.querySelector(".v-nav.next")?.addEventListener("click", () => go(1));
    track.addEventListener("scroll", () => { const n = track.children.length; if (n > 1) count.textContent = `${cur() + 1} / ${n}`; }, { passive: true });
    // Photo qui ne charge pas (lien expiré…) : retirée ; s'il n'en reste aucune, on montre la publication ou l'affiche (jamais d'écran noir).
    let left = imgs.length;
    const fail = (im) => {
      (card._badImg ||= new Set()).add(im.getAttribute("src"));
      im.closest(".v-slide")?.remove();
      left--;
      if (left <= 0) {
        v.querySelector(".v-stage").innerHTML = fallbackStage();
        count.textContent = "";
        if (fbOn) mountFb();
      } else if (left > 1) count.textContent = `${cur() + 1} / ${left}`;
      else { count.textContent = ""; v.querySelectorAll(".v-nav").forEach((n) => n.remove()); }
    };
    track.querySelectorAll("img").forEach((im) => {
      if (im.complete && !im.naturalWidth) fail(im);
      else im.addEventListener("error", () => fail(im), { once: true });
    });
  }
  // Publication Facebook publique : son lecteur officiel en grand (toutes ses photos, sa vidéo)
  function mountFb() {
  const fbBox = v.querySelector(".v-fb");
  if (fbBox) {
    loadFbSdk().then((FB) => {
      if (!viewerEl || !fbBox.isConnected) return;
      const w = Math.max(350, Math.min(500, fbBox.clientWidth || 350));
      const video = /\/(reel|reels|videos|watch)\b|\/share\/(v|r)\//i.test(card._fbHref || url);
      fbBox.innerHTML = `<div class="${video ? "fb-video" : "fb-post"}" data-href="${esc(card._fbHref || url)}" data-width="${w}" data-show-text="true"${video ? ' data-allowfullscreen="true"' : ""}></div>`;
      const fit = () => { const k = Math.min(1, (fbBox.clientWidth || w) / w); fbBox.firstElementChild.style.transform = `scale(${k})`; };
      fit();
      FB.XFBML.parse(fbBox);
    }).catch(() => {});
  }
  }
  mountFb();
}

const domainOf = (u) => { try { return new URL(u).hostname.replace(/^(www|m|web|mobile)\./i, ""); } catch { return ""; } };

/* ---------- Aperçu des liens (image de l'annonce) ----------
   Point d'accès Cloudflare du projet my-key-ai (functions/api/preview.js), appelé aussi depuis GitHub Pages.
   3 demandes à la fois au plus ; résultat gardé en mémoire pendant la visite. Un échec laisse simplement la carte grise. */
const previewCache = new Map();
const previewQueue = [];
let previewActive = 0;
function fetchPreview(url) {
  if (!previewCache.has(url)) {
    previewCache.set(url, new Promise((resolve) => {
      previewQueue.push(async () => {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 12000);
          const r = await fetch(`${CONFIG.previewUrl}?url=${encodeURIComponent(url)}`, { signal: ctrl.signal });
          clearTimeout(t);
          resolve(r.ok ? await r.json() : { image: null });
        } catch { resolve({ image: null }); }
      });
      pumpPreviews();
    }));
  }
  return previewCache.get(url);
}
function pumpPreviews() {
  while (previewActive < 3 && previewQueue.length) {
    const job = previewQueue.shift();
    previewActive++;
    job().finally(() => { previewActive--; pumpPreviews(); });
  }
}
/* Aperçu officiel des réseaux sociaux (comme WhatsApp) : lecteur intégré public fourni par Facebook, Instagram, TikTok.
   Rien n'est téléchargé : le téléphone du client affiche directement l'aperçu de la publication (photo ou vidéo jouable). */
function embedUrl(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const h = u.hostname.replace(/^(www|m|web|mobile)\./i, "");
  // Facebook : son lecteur intégré est refusé pour la plupart des annonces (groupes, publications non publiques :
  // « www.facebook.com n'autorise pas la connexion »), et l'appli ne peut pas le détecter → affiche My Key à la place.
  if (/^(facebook\.com|fb\.com|fb\.watch)$/i.test(h)) return null;
  if (/^instagram\.com$/i.test(h)) {
    const m = u.pathname.match(/\/(p|reel|reels|tv)\/([\w-]+)/i);
    return m ? `https://www.instagram.com/${m[1].toLowerCase() === "reels" ? "reel" : m[1].toLowerCase()}/${m[2]}/embed/` : null;
  }
  if (/tiktok\.com$/i.test(h)) {
    const m = u.pathname.match(/\/video\/(\d+)/);
    return m ? `https://www.tiktok.com/player/v1/${m[1]}?autoplay=1&loop=1&music_info=0&description=0&rel=0` : null; // lecteur officiel, lecture automatique
  }
  return null;
}
function showEmbed(card) {
  const src = embedUrl(card.dataset.url);
  if (!src) return false;
  const f = document.createElement("iframe");
  f.src = src;
  f.loading = "lazy";
  f.title = "Aperçu de la publication";
  f.setAttribute("scrolling", "no");
  f.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture; fullscreen");
  f.allowFullscreen = true;
  const ph = card.querySelector(".ph");
  ph.appendChild(f);
  card.classList.add("embed");
  return true;
}
/* Facebook : lecteur officiel via le SDK Facebook (connect.facebook.net), sur le téléphone du client.
   Le lecteur reste INVISIBLE tant que Facebook ne l'a pas réellement affiché (publication publique) ;
   s'il refuse (privée, supprimée, « n'autorise pas la connexion »), il est retiré et l'affiche My Key reste. */
let fbSdk = null;
// Le cadre gris de Facebook « Cette publication n'est plus disponible… » (privée, supprimée) mesure environ 245 px de haut
// sur 350 px de large (mesuré sur la capture du 14/12/2026). On écarte cette hauteur précise (215 à 275 px), pas les autres :
// une vraie publication, même courte, reste affichée.
const FB_MIN_H = 120, FB_ERR_MIN = 215, FB_ERR_MAX = 275;
function loadFbSdk() {
  if (!fbSdk) fbSdk = new Promise((resolve, reject) => {
    if (window.FB?.XFBML) return resolve(window.FB);
    const t = setTimeout(() => reject(new Error("sdk")), 12000);
    window.fbAsyncInit = () => { try { window.FB.init({ xfbml: false, version: "v19.0" }); clearTimeout(t); resolve(window.FB); } catch (e) { reject(e); } };
    const sc = document.createElement("script");
    sc.src = "https://connect.facebook.net/fr_FR/sdk.js";
    sc.async = true; sc.defer = true; sc.crossOrigin = "anonymous";
    sc.onerror = () => { clearTimeout(t); reject(new Error("sdk")); };
    document.head.appendChild(sc);
  }).catch((e) => { fbSdk = null; throw e; });
  return fbSdk;
}
/* ---------- Cartes animées ----------
   Dès l'arrivée, sans toucher : les photos de chaque carte défilent toutes seules (fondu toutes les 3 s) et les vidéos
   Facebook / TikTok jouent sans le son. Seules les cartes visibles à l'écran s'animent (économie de données et de batterie) ;
   une carte qui sort de l'écran s'arrête. Rien ne bouge si le téléphone demande de réduire les animations. */
const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
let fbVideoSeq = 0;
const fbVideoCards = new Map();   // id du lecteur → carte
let fbVideoListening = false;
function listenFbVideos(FB) {
  if (fbVideoListening) return;
  fbVideoListening = true;
  try {
    FB.Event.subscribe("xfbml.ready", (msg) => {
      if (msg.type !== "video") return;
      const card = fbVideoCards.get(msg.id);
      if (!card) return;
      card._player = msg.instance;
      try { msg.instance.mute(); } catch {}
      if (card._visible && !calm && !viewerEl) { try { msg.instance.play(); } catch {} } else { try { msg.instance.pause(); } catch {} }
    });
  } catch {}
}
function cardSlides(card) {
  const b = card._bien || {};
  const list = [];
  const add = (u) => { u = safeUrl(u); if (u && !list.includes(u) && !card._badImg?.has(u)) list.push(u); };
  add(b.image);
  String(b.autresImages || "").match(/https?:\/\/[^\s,;|"'<>]+/g)?.forEach(add);
  return list;
}
function slideNext(card) {
  const ph = card.querySelector(".ph");
  const cur = ph.querySelector("img.on, img:not(.slide)");
  if (!cur || card.classList.contains("embed")) return; // pas de photo à faire défiler (aperçu Facebook, affiche…)
  const list = cardSlides(card);
  if (list.length < 2) return;
  const at = list.indexOf(cur.getAttribute("src"));
  const nextUrl = list[(at + 1) % list.length];
  const im = new Image();
  im.alt = ""; im.referrerPolicy = "no-referrer"; im.decoding = "async";
  im.className = "slide";
  im.onload = () => {
    if (!cur.isConnected) return;
    ph.appendChild(im);
    requestAnimationFrame(() => { im.classList.add("on"); cur.classList.remove("on"); });
    setTimeout(() => cur.remove(), 700);
    let dots = ph.querySelector(".dots");
    if (!dots) { dots = document.createElement("span"); dots.className = "dots"; ph.appendChild(dots); }
    const i = list.indexOf(nextUrl);
    dots.innerHTML = list.slice(0, 8).map((_, k) => `<i${k === i ? ' class="on"' : ""}></i>`).join("");
  };
  im.onerror = () => { (card._badImg ||= new Set()).add(nextUrl); }; // photo cassée : ignorée au tour suivant
  im.src = nextUrl;
}
function setCardActive(card, visible) {
  card._visible = visible;
  applyCard(card);
}
function applyCard(card) {
  const on = card._visible && !viewerEl && !document.hidden;
  clearInterval(card._timer);
  card._timer = null;
  if (calm) return;
  if (on) {
    card._timer = setInterval(() => slideNext(card), 3000 + Math.round(Math.random() * 600)); // léger décalage entre cartes
    try { card._player?.play(); } catch {}
  } else {
    try { card._player?.pause(); } catch {}
  }
}
const cardSeen = window.IntersectionObserver ? new IntersectionObserver((entries) => {
  for (const e of entries) setCardActive(e.target, e.isIntersecting && e.intersectionRatio >= 0.5);
}, { threshold: [0, 0.5] }) : null;
function watchCard(card) { if (cardSeen) cardSeen.observe(card); }
// Visionneuse ouverte : tout s'arrête ; fermée : les cartes visibles repartent.
function pauseAllCards() {
  document.querySelectorAll(".carousel .post").forEach(applyCard);
}
document.addEventListener("visibilitychange", pauseAllCards); // appli en arrière-plan : tout s'arrête

const fbSeen = window.IntersectionObserver ? new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { fbSeen.unobserve(e.target); e.target._fbGo?.(); }
}, { rootMargin: "200px 400px" }) : null;
function fbEmbed(card, href, sur = false) {
  card._fbHref = href;
  const ph = card.querySelector(".ph");
  const video = /\/(reel|reels|videos|watch)\b|\/share\/(v|r)\//i.test(href) || /fb\.watch/i.test(href);
  const go = async () => {
    let FB;
    try { FB = await loadFbSdk(); } catch { return; } // SDK bloqué (bloqueur de pubs…) : l'affiche reste
    const wrap = document.createElement("div");
    wrap.className = "fbwrap";
    const el = document.createElement("div");
    el.className = video ? "fb-video" : "fb-post";
    el.dataset.href = href; el.dataset.width = "350"; el.dataset.showText = "false";
    if (video) { el.dataset.allowfullscreen = "true"; el.dataset.autoplay = "true"; el.id = `fbv-${++fbVideoSeq}`; fbVideoCards.set(el.id, card); listenFbVideos(FB); }
    wrap.appendChild(el);
    ph.appendChild(wrap);
    const fit = () => { if (!ph.clientWidth) return; const k = ph.clientWidth / 350; wrap.style.transform = `scale(${k})`; wrap.style.minHeight = `${ph.clientHeight / k}px`; };
    fit();
    if (window.ResizeObserver) new ResizeObserver(fit).observe(ph);
    try { FB.XFBML.parse(wrap); } catch { wrap.remove(); return; }
    // Facebook rend l'iframe visible et lui donne sa hauteur seulement quand la publication s'affiche vraiment.
    const t0 = Date.now();
    let lastH = -1;
    const check = () => {
      const f = wrap.querySelector("iframe");
      const h = f ? f.offsetHeight : 0;
      const ready = f && getComputedStyle(f).visibility !== "hidden" && el.getAttribute("fb-xfbml-state") === "rendered" && h >= FB_MIN_H;
      // Hauteur stable sur deux mesures (Facebook ajuste la taille en plusieurs fois) avant de décider.
      if (ready && h === lastH) {
        // Cadre « plus disponible » → affiche My Key. Si le serveur a déjà vu le contenu de la publication (sur), on l'affiche
        // quelle que soit sa hauteur (annonce courte, « prix sur demande »…).
        if (!sur && h >= FB_ERR_MIN && h <= FB_ERR_MAX) { wrap.remove(); return; }
        wrap.classList.add("on"); card.classList.add("embed"); return;
      }
      lastH = ready ? h : -1;
      if (Date.now() - t0 > 20000) { wrap.remove(); return; } // refusé ou trop long (20 s : réseau mobile lent) : affiche My Key
      setTimeout(check, 400);
    };
    setTimeout(check, 600);
  };
  if (fbSeen) { card._fbGo = go; fbSeen.observe(card); } else go();
}
const isMeta = (url) => /(^|\.)(facebook\.com|fb\.com|fb\.watch|instagram\.com)$/i.test(domainOf(url));

async function previewImage(card) {
  const url = card.dataset.url;
  if (!url) return;
  if (/(^|\.)instagram\.com$/i.test(domainOf(url))) { showEmbed(card); return; } // Instagram : son lecteur officiel
  if (!CONFIG.previewUrl) { showEmbed(card); return; }
  card.classList.add("loading");
  const data = await fetchPreview(url);
  card.classList.remove("loading");
  // Facebook : privée ou groupe (sûr) → l'affiche My Key reste ; sinon le téléphone essaie le lecteur officiel.
  if (isMeta(url)) { if (!data?.prive) fbEmbed(card, safeUrl(data?.href) || url, !!data?.embed); return; }
  const src = data && safeUrl(data.image);
  if (!src) {
    if (data?.site) card.querySelector(".ph-fallback .dom").textContent = data.site;
    showEmbed(card); // ex. TikTok sans miniature : lecteur officiel
    return;
  }
  const img = new Image();
  img.alt = ""; img.referrerPolicy = "no-referrer"; img.decoding = "async";
  img.onload = () => card.querySelector(".ph").appendChild(img);
  img.src = src;
}
/* ---------- Clients qui cherchent un bien (réservé aux agents autorisés) ----------
   Fiches renvoyées par le relais (relais/Clients.gs) d'après le Sheet « client des bien immobilier ». */
const CLIENT_WORDS = /\b(clients|clientes|locataires|acheteurs|acquereurs|prospects|demandeurs)\b|\b\d{1,2}\s+(\w+\s+)?(clients?|locataires?|acheteurs?|prospects?)\b|\b(clients?|locataires?|acheteurs?|preneurs?)\s+(pour|interess)|\bpersonnes?\s+qui\s+(cherch|recherch|veu)/;
function wantsClients(text) {
  const t = norm(text);
  if (CLIENT_WORDS.test(t)) return true;
  const last = [...state.messages].reverse().find((m) => m.role === "assistant");
  return !!last?.clients?.length && /\b(encore|autres?|suivant|suite|plus)\b/.test(t);
}
function agoText(s) {
  const m = String(s || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return "";
  const d = Math.floor((Date.now() - new Date(+m[3], +m[2] - 1, +m[1]).getTime()) / 864e5);
  return d <= 0 ? "aujourd'hui" : d === 1 ? "hier" : d < 31 ? `il y a ${d} jours` : `le ${m[1]}/${m[2]}/${m[3]}`;
}
const fmtTel = (d) => (d.startsWith("225") && d.length === 13 ? `+225 ${d.slice(3).replace(/(\d{2})(?=\d)/g, "$1 ")}` : `+${d}`);
// Carte client simple (demande du propriétaire, 26/12/2026) : une phrase claire, le numéro s'il existe, et des boutons.
const FEM = /^(chambre|maison|villa|colocation|coloc|baraque|grande?|petite?|residence|cour)\b/i;
function clientPhrase(c) {
  let type = String(c.type || "un bien").replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim();
  const achat = /^achat\b/i.test(type);
  type = type.replace(/^achat\s+(de\s+)?/i, "").trim();
  type = type.charAt(0).toLowerCase() + type.slice(1);
  if (!/^(un|une|des|le|la)\b/i.test(type)) type = (FEM.test(norm(type)) ? "une " : "un ") + type;
  let lieu = String(c.lieu || "").replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ").trim();
  if (/^a preciser/i.test(norm(lieu))) lieu = "";
  return `${achat ? "Cette personne veut acheter" : "Cette personne cherche"} ${type}${lieu ? ` à ${lieu}` : ""}, comme vous l'avez demandé.`;
}
// Bouton vers la plateforme : lien direct si le Sheet en contient un, sinon le groupe ou le profil Facebook.
function clientSource(c) {
  const src = String(c.lien || ""), url = safeUrl(src);
  const plat = /tiktok/i.test(src) ? "TikTok" : /instagram/i.test(src) ? "Instagram" : /whatsapp|wa\.me/i.test(src) ? "WhatsApp"
    : /facebook|fb\b|groupe fb/i.test(src + " " + (c.contact || "")) ? "Facebook" : "";
  if (url) return { href: url, label: plat ? `Voir sur ${plat}` : "Voir la demande" };
  const groupe = (src.match(/groupe\s*fb\s*:\s*(.+)$/i) || [])[1];
  if (groupe) return { href: `https://www.facebook.com/search/groups/?q=${encodeURIComponent(groupe.replace(/\s*\(\+.*?\)\s*$/, "").trim())}`, label: "Voir sur Facebook" };
  const nom = String(c.nom || "").replace(/\s*\(.*?\)\s*/g, " ").trim();
  if (plat === "Facebook" && nom && !/anonyme/i.test(nom)) return { href: `https://www.facebook.com/search/people/?q=${encodeURIComponent(nom)}`, label: "Voir sur Facebook" };
  if (plat === "Facebook") return { href: "https://www.facebook.com/", label: "Voir sur Facebook" };
  return null;
}
function clientCard(c) {
  const tel = /^\d{11,15}$/.test(c.tel || "") ? c.tel : "";
  const nom = String(c.nom || "Client").replace(/\s*\(.*?\)\s*/g, " ").trim() || "Client";
  const anonyme = /anonyme/i.test(nom);
  const wa = encodeURIComponent(`Bonjour${anonyme ? "" : " " + nom}, j'ai vu votre recherche (${c.type || "bien"}${c.lieu ? `, ${c.lieu}` : ""}). J'ai peut-être ce qu'il vous faut.`);
  const srcBtn = clientSource(c);
  return `
  <article class="post client">
    <header class="who">
      <span class="avatar" aria-hidden="true">${esc(initials(nom))}</span>
      <span class="names"><b>${esc(anonyme ? "Personne anonyme" : nom)}</b><small>${esc(agoText(c.date) || "")}</small></span>
    </header>
    <p class="cl-msg">${esc(clientPhrase(c))}</p>
    ${c.budget ? `<p class="cl-budget">Budget : <b>${esc(c.budget)}</b></p>` : ""}
    ${tel ? `<a class="cl-tel" href="tel:+${tel}">${esc(fmtTel(tel))}</a>` : ""}
    <footer class="cl-actions">
      ${tel ? `<a class="cl-btn wa" href="https://wa.me/${tel}?text=${wa}" target="_blank" rel="noopener">${WA_ICON}<span>WhatsApp</span></a>
               <a class="cl-btn call" href="tel:+${tel}">Appeler</a>` : ""}
      ${srcBtn ? `<a class="cl-btn src" href="${esc(srcBtn.href)}" target="_blank" rel="noopener">${esc(srcBtn.label)}</a>` : ""}
    </footer>
  </article>`;
}
function addClientCards(clients, root = $("#chat")) {
  const wrap = document.createElement("div");
  wrap.className = "carousel clients";
  wrap.innerHTML = `<div class="track">${clients.map(clientCard).join("")}</div>
    <button class="nav prev" type="button" aria-label="Clients précédents" hidden>‹</button>
    <button class="nav next" type="button" aria-label="Clients suivants" hidden>›</button>`;
  const track = wrap.querySelector(".track");
  const prev = wrap.querySelector(".prev"), next = wrap.querySelector(".next");
  const update = () => { prev.hidden = track.scrollLeft < 8; next.hidden = track.scrollLeft + track.clientWidth >= track.scrollWidth - 8; };
  const step = () => (track.querySelector(".post")?.offsetWidth || 260) + 12;
  prev.addEventListener("click", () => track.scrollBy({ left: -step(), behavior: "smooth" }));
  next.addEventListener("click", () => track.scrollBy({ left: step(), behavior: "smooth" }));
  track.addEventListener("scroll", update, { passive: true });
  root.appendChild(wrap);
  requestAnimationFrame(update);
  scrollChat();
}
function renderHistory() {
  $("#chat").innerHTML = "";
  showConversationStarted(state.messages.length > 0);
  for (const m of state.messages) {
    if (m.listings?.length) addCards(m.listings); // carrousel au-dessus, texte de l'agent en dessous
    if (m.clients?.length) addClientCards(m.clients);
    addMsg(esc(m.content), m.role === "user" ? "user" : "bot");
  }
}

function historyForApi() {
  return state.messages.slice(-12).map((m) => ({
    role: m.role,
    // Les 8 premiers biens avec leur titre (contexte pour l'IA), puis les ID des suivants (pour « encore »).
    content: m.listings?.length
      ? `${m.content} [biens proposés : ${m.listings.slice(0, 8).map((b) => `${b.id} ${b.titre} ${fmtPrice(b)}`).join(" ; ")}`
        + (m.listings.length > 8 ? ` ; et aussi : ${m.listings.slice(8).map((b) => b.id).join(", ")}` : "") + "]"
      : m.clients?.length ? `${m.content} [clients proposés : ${m.clients.map((c) => c.id).join(", ")}]` // pour « encore » (aucun nom ni numéro renvoyé)
      : m.content,
  }));
}

async function answer(text) {
  text = String(text || "").trim();
  if (!text || state.busy) return;
  state.busy = true;
  setComposerBusy(true);
  const history = historyForApi();
  state.messages.push({ role: "user", content: text });
  persist();
  addMsg(esc(text), "user");
  const typing = addMsg("<span></span><span></span><span></span>", "bot typing");
  typing.setAttribute("aria-label", "My Key AI écrit…");
  try {
    // Recherche de clients (« donne-moi 10 clients qui cherchent… ») : le compte connecté est vérifié par le relais.
    const idToken = state.user && wantsClients(text) ? await getIdToken() : null;
    const data = await askAssistant({ sessionId: state.sessionId, message: text, history, profile: profileForApi(), idToken });
    typing.remove();
    const listings = Array.isArray(data.listings) ? data.listings : [];
    const clients = Array.isArray(data.clients) ? data.clients : [];
    if (clients.length) { // message court et direct au-dessus des fiches clients
      const n = clients.length, reste = Math.max(0, (data.total || n) - n);
      data.reply = `Voici ${n > 1 ? `les ${n} clients` : "le client"} demandé${n > 1 ? "s" : ""}. Contactez-${n > 1 ? "les" : "le"} directement depuis ${n > 1 ? "leur" : "sa"} fiche.`
        + (reste ? ` Il en reste ${reste} : écrivez « encore ».` : "");
    }
    state.messages.push({ role: "assistant", content: data.reply, listings, ...(clients.length ? { clients } : {}) });
    persist();
    if (listings.length) addCards(listings); // carrousel au-dessus, texte de l'agent en dessous
    if (clients.length) addClientCards(clients);
    addMsg(esc(data.reply), "bot");
    speak(data.reply);
  } catch (err) {
    typing.remove();
    state.messages.pop(); persist();
    const el = addMsg(`${esc(err.userMessage || "La connexion a échoué. Vérifiez votre connexion internet et réessayez.")} <button class="retry" type="button">Réessayer</button>${err.detail ? `<small class="err-detail">${esc(err.detail)}</small>` : ""}`, "bot error");
    el.querySelector(".retry").addEventListener("click", () => { el.previousElementSibling?.remove(); el.remove(); state.busy = false; answer(text); }, { once: true });
  } finally {
    state.busy = false;
    setComposerBusy(false);
  }
}

function setComposerBusy(busy) {
  $("#composer").classList.toggle("busy", busy);
  $$("[data-suggest]").forEach((b) => (b.disabled = busy));
}

function updateMicSend() {
  const btn = $("#mic-or-send");
  const hasText = $("#chat-input").value.trim().length > 0;
  btn.dataset.action = hasText ? "send" : "goto-vocal";
  btn.innerHTML = hasText ? ICONS.send : ICONS.mic;
  btn.setAttribute("aria-label", hasText ? "Envoyer" : "Parler");
}

function resetConversation() {
  state.messages = [];
  state.sessionId = newSessionId();
  state.convId = newConvId();
  store.clear(); persist();
  renderHistory();
  closeAll();
  go("assistant");
}

/* ---------- Recherche détaillée (passe aussi par l'IA) ---------- */
function formQuery() {
  const parts = [state.tx === "Vente" ? "Je veux acheter" : "Je veux louer"];
  parts.push(state.types.size ? [...state.types].join(" ou ").toLowerCase() : "un bien");
  if (state.place) parts.push(state.place.level === "commune" ? `à ${state.place.name}` : `à ${state.place.name} (${state.place.commune})`);
  const desc = $("#search-desc").value.trim();
  return parts.join(" ") + "." + (desc ? " " + desc : "");
}
async function runFormSearch() {
  const box = $("#search-results");
  const btn = $('[data-action="search"]');
  if (btn.disabled) return;
  const q = formQuery();
  btn.disabled = true; btn.textContent = "Recherche en cours…";
  box.innerHTML = '<p class="note">My Key AI cherche les biens qui vous correspondent…</p>';
  try {
    const data = await askAssistant({ sessionId: state.sessionId, message: q, history: [], profile: profileForApi() });
    const listings = Array.isArray(data.listings) ? data.listings : [];
    box.innerHTML = `<div class="msg bot">${esc(data.reply)}</div><div class="results"></div>
      <button class="secondary" data-action="continue-chat">Continuer avec l'assistant</button>`;
    box.querySelector(".results").innerHTML = listings.map(listingCard).join("");
    box.dataset.query = q;
    state.lastSearch = { q, data };
    speak(data.reply);
  } catch (err) {
    box.innerHTML = `<p class="note">${esc(err.userMessage || "La connexion a échoué. Vérifiez votre connexion internet et réessayez.")}</p>`;
  } finally {
    btn.disabled = false; btn.textContent = "Rechercher des biens";
  }
  const sc = box.closest(".scroll"); sc.scrollTo({ top: box.offsetTop - sc.offsetTop - 8, behavior: "smooth" });
}
function continueSearchInChat() {
  const s = state.lastSearch;
  if (s) {
    state.messages.push({ role: "user", content: s.q }, { role: "assistant", content: s.data.reply, listings: s.data.listings || [] });
    persist(); renderHistory();
  }
  go("assistant");
  setTimeout(() => { scrollChat(); $("#chat-input").focus(); }, 50);
}

/* ---------- Choix du lieu ---------- */
function openPlaces(level = "communes", commune = null, zone = null) {
  $("#overlay").classList.add("show");
  $("#place-sheet").classList.add("show");
  renderPlaces(level, commune, zone);
}
function placeItem(label, payload, sub = "", cls = "") {
  return `<li><button class="${cls}" data-place='${esc(JSON.stringify(payload))}'><span>${esc(label)}</span><small>${esc(sub)}</small></button></li>`;
}
function renderPlaces(level, commune, zone) {
  const list = $("#place-list");
  const title = $("#sheet-title");
  $("#place-search").value = "";
  if (level === "communes") {
    title.textContent = "Où cherchez-vous ?";
    list.innerHTML = placeItem("Tous les lieux", { clear: true }, "", "all") +
      Object.keys(GEO).map((c) => placeItem(c, { open: "zones", commune: c }, Object.keys(GEO[c]).length > 1 ? `${Object.keys(GEO[c]).length} zones` : "")).join("");
  } else if (level === "zones") {
    const zones = Object.keys(GEO[commune]);
    if (zones.length === 1) return renderPlaces("quartiers", commune, zones[0]);
    title.innerHTML = `<button class="back" data-place='{"open":"communes"}'>‹ Lieux</button> ${esc(commune)}`;
    list.innerHTML = placeItem(`Tout ${commune}`, { pick: { level: "commune", name: commune, commune } }, "", "all") +
      zones.map((z) => placeItem(z, { open: "quartiers", commune, zone: z }, `${GEO[commune][z].length} quartiers`)).join("");
  } else {
    const multi = Object.keys(GEO[commune]).length > 1;
    title.innerHTML = `<button class="back" data-place='${esc(JSON.stringify(multi ? { open: "zones", commune } : { open: "communes" }))}'>‹ ${multi ? esc(commune) : "Lieux"}</button> ${esc(zone)}`;
    const all = multi ? { level: "zone", name: zone, commune, zone } : { level: "commune", name: commune, commune };
    list.innerHTML = placeItem(`Tout ${zone}`, { pick: all }, "", "all") +
      GEO[commune][zone].map((q) => placeItem(q, { pick: { level: "quartier", name: q, commune, zone, quartier: q } })).join("");
  }
}
function filterPlaces(q) {
  const n = norm(q);
  if (!n) return renderPlaces("communes");
  const hits = PLACES.filter((p) => norm(p.name).includes(n)).slice(0, 40);
  $("#sheet-title").textContent = "Résultats";
  $("#place-list").innerHTML = hits.map((p) =>
    placeItem(p.name, { pick: p }, p.level === "commune" ? "Commune" : p.level === "zone" ? `Zone · ${p.commune}` : `${p.zone !== p.commune ? p.zone + " · " : ""}${p.commune}`)).join("") ||
    `<li class="note">Aucun lieu trouvé. Essayez un autre nom.</li>`;
}
function setPlace(p) {
  state.place = p;
  $("#place-value").textContent = p ? (p.level === "commune" ? p.name : `${p.name}, ${p.commune}`) : "";
  closeAll();
}

/* ---------- Vocal ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, listening = false, finalText = "";
function startListening() {
  if (!SR) return voiceFallback("La reconnaissance vocale n'est pas disponible sur ce navigateur. Tapez votre demande ci-dessous.");
  try {
    rec = new SR();
    rec.lang = CONFIG.speechLang; rec.interimResults = true; rec.continuous = false;
    finalText = "";
    rec.onresult = (e) => {
      let interim = "";
      for (const r of e.results) (r.isFinal ? (finalText = r[0].transcript) : (interim += r[0].transcript));
      $("#transcript").textContent = finalText || interim;
    };
    rec.onerror = (e) => voiceFallback(e.error === "not-allowed" || e.error === "service-not-allowed"
      ? "Le micro n'est pas autorisé. Autorisez-le dans le navigateur, ou tapez votre demande." : "Je n'ai pas bien entendu. Réessayez ou tapez votre demande.");
    rec.onend = () => {
      setListening(false);
      const said = (finalText || $("#transcript").textContent).trim();
      if (said) { $("#transcript").textContent = ""; go("assistant"); answer(said); }
    };
    rec.start(); setListening(true);
    $("#voice-status").textContent = "Je vous écoute…";
  } catch { voiceFallback("Le micro n'est pas disponible ici."); }
}
function stopListening() { if (rec && listening) try { rec.stop(); } catch {} setListening(false); }
function setListening(on) { listening = on; $("#big-mic").classList.toggle("listening", on); if (!on) $("#voice-status").textContent = ""; }
function voiceFallback(msg) {
  setListening(false);
  $("#voice-status").textContent = msg;
  $("#voice-fallback").classList.add("show");
  $("#voice-text").focus();
}

function animateWave() {
  const cv = $("#wave"), ctx = cv.getContext("2d");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let t = 0;
  const draw = () => {
    const w = (cv.width = cv.clientWidth * devicePixelRatio), h = (cv.height = cv.clientHeight * devicePixelRatio);
    ctx.clearRect(0, 0, w, h);
    const amp = (listening ? 0.28 : 0.1) * h;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      for (let x = 0; x <= w; x += 4) {
        const env = Math.sin((x / w) * Math.PI) ** 2;
        const y = h / 2 + Math.sin(x / (w / (6 + k)) + t * (1.2 + k * 0.3)) * amp * env * (1 - k * 0.2);
        x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.strokeStyle = `rgba(${k ? "91,234,91" : "160,255,140"},${0.9 - k * 0.2})`;
      ctx.lineWidth = (k ? 1.5 : 2.5) * devicePixelRatio;
      ctx.shadowColor = "rgba(91,234,91,.8)"; ctx.shadowBlur = 12;
      ctx.stroke();
    }
    if (!reduce) t += 0.04;
    if ($("#screen-vocal").classList.contains("active") && !document.hidden) requestAnimationFrame(draw);
    else setTimeout(() => requestAnimationFrame(draw), 500);
  };
  draw();
}

/* ---------- Compte utilisateur ---------- */
function renderAccount() {
  const box = $("#account-box");
  if (!authEnabled()) { box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  const u = state.user;
  if (u) {
    const ident = u.identifiant || "";
    // Type de compte : « Agent immobilier » donne accès à la recherche de clients (fonction premium).
    const profilHtml = PROFILS[u.profil]
      ? `<p class="profil-line">Type de compte : <b>${esc(PROFILS[u.profil])}</b>${u.profil === "agent" ? " · recherche de clients incluse" : ""}</p>`
      : `<label class="profil-set">Type de compte (à choisir une seule fois)<select id="profil-select"><option value="">Choisir…</option>${Object.entries(PROFILS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></label>
         <button class="link" data-action="set-profil">Enregistrer le type de compte</button>`;
    box.innerHTML = `<div class="who">${esc([u.prenom, u.nom].filter(Boolean).join(" ") || "Mon compte")}<small>${esc(ident)}${u.commune ? " · " + esc(u.commune) : ""}</small></div>
      ${profilHtml}
      <button class="link" data-action="logout">Se déconnecter</button>
      <button class="link danger-link" data-action="delete-account">Supprimer mon compte</button>`;
  } else {
    box.innerHTML = `<div class="who">Votre compte<small>Retrouvez vos recherches sur tous vos appareils.</small></div>
      <button class="primary" data-action="account">Se connecter / Créer un compte</button>`;
  }
  const hello = $("#hero p");
  if (hello) hello.textContent = u?.prenom ? `Bonjour ${u.prenom}, je suis My Key AI !` : "Bonjour, je suis My Key AI !";
}
function openAccount(tab = "login") {
  closeAll();
  $("#overlay").classList.add("show");
  $("#account-sheet").classList.add("show");
  setAuthTab(tab);
}
function openDelete() {
  closeAll();
  const f = $("#delete-form");
  f.reset(); f.querySelector(".auth-msg").textContent = "";
  $("#overlay").classList.add("show");
  $("#delete-sheet").classList.add("show");
  setTimeout(() => f.password.focus(), 250);
}
function setAuthTab(tab) {
  $$("[data-auth-tab]").forEach((b) => b.classList.toggle("on", b.dataset.authTab === tab));
  $("#login-form").classList.toggle("hidden", tab !== "login");
  $("#signup-form").classList.toggle("hidden", tab !== "signup");
  $$(".auth-msg").forEach((m) => { m.textContent = ""; m.classList.toggle("ok", false); });
  setTimeout(() => $(`#${tab}-form input`)?.focus(), 250);
}
function onUser(user) {
  const wasLogged = !!state.user;
  state.user = user;
  if (user) {
    // Ancienne sauvegarde unique (avant la liste des conversations) : on la reprend une fois.
    if (user.chat && !state.messages.length) {
      try { const msgs = JSON.parse(user.chat); if (Array.isArray(msgs) && msgs.length) { state.messages = msgs; renderHistory(); } } catch {}
    }
    if (state.messages.length) persist(); // la conversation en cours rejoint le compte
    refreshConvs();
  } else {
    state.convs = [];
    if (wasLogged) resetConversation(); // déconnexion : on ne laisse pas la discussion sur l'appareil
  }
  renderAccount();
  renderConvs();
}

/* ---------- Liste des conversations du compte (menu) ---------- */
const fmtDate = (ms) => {
  if (!ms) return "";
  const d = new Date(ms), now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const yest = new Date(now - 86400000).toDateString() === d.toDateString();
  const hm = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return sameDay ? `Aujourd'hui ${hm}` : yest ? `Hier ${hm}` : d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
};
async function refreshConvs() {
  if (!state.user) return;
  try {
    const list = await listConversations(state.user.uid);
    // garde en tête la conversation en cours si elle n'est pas encore enregistrée
    const cur = state.convs.find((c) => c.id === state.convId && !list.some((x) => x.id === c.id));
    state.convs = cur ? [cur, ...list] : list;
    state.convsError = false;
  } catch { state.convsError = true; }
  renderConvs();
}
function renderConvs() {
  const box = $("#conv-box");
  if (!box) return;
  if (!state.user) { box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  const list = $("#conv-list");
  if (state.convsError) { list.innerHTML = `<li class="conv-empty">Impossible de charger vos conversations pour le moment.</li>`; return; }
  if (!state.convs.length) { list.innerHTML = `<li class="conv-empty">Vos conversations apparaîtront ici.</li>`; return; }
  list.innerHTML = state.convs.map((c) => `
    <li class="${c.id === state.convId ? "current" : ""}">
      <button class="conv-open" data-conv-open="${esc(c.id)}"><span class="t">${esc(c.title)}</span><small>${esc(fmtDate(c.updatedAt))}</small></button>
      <button class="conv-del" data-conv-del="${esc(c.id)}" aria-label="Supprimer cette conversation" title="Supprimer">${ICONS.trash}</button>
    </li>`).join("");
}
async function openConv(id) {
  if (id === state.convId) { closeAll(); go("assistant"); return; }
  try {
    const msgs = await getConversation(state.user.uid, id);
    if (!msgs) { toast("Conversation introuvable."); refreshConvs(); return; }
    state.convId = id;
    state.sessionId = newSessionId();
    state.messages = msgs;
    store.write({ sessionId: state.sessionId, convId: state.convId, messages: msgs.slice(-40) });
    renderHistory(); renderConvs();
    closeAll(); go("assistant");
    setTimeout(scrollChat, 50);
  } catch { toast("Impossible d'ouvrir cette conversation. Réessayez."); }
}
async function removeConv(id) {
  if (!confirm("Supprimer définitivement cette conversation ?")) return;
  try {
    await deleteConversation(state.user.uid, id);
    state.convs = state.convs.filter((c) => c.id !== id);
    if (id === state.convId) { state.messages = []; state.convId = newConvId(); state.sessionId = newSessionId(); store.clear(); renderHistory(); }
    renderConvs();
    toast("Conversation supprimée");
  } catch { toast("Suppression impossible pour le moment. Réessayez."); }
}
async function submitAuth(form, fn, okMsg) {
  const msg = form.querySelector(".auth-msg");
  const btn = form.querySelector("button[type=submit]");
  const data = Object.fromEntries(new FormData(form));
  msg.textContent = ""; msg.classList.toggle("ok", false);
  btn.disabled = true;
  try {
    const user = await fn(data);
    onUser(user);
    msg.classList.toggle("ok", true); msg.textContent = okMsg(user);
    form.reset();
    setTimeout(closeAll, 900);
  } catch (e) {
    msg.textContent = e.userMessage || "Une erreur est survenue. Réessayez.";
  } finally { btn.disabled = false; }
}
$("#signup-commune").insertAdjacentHTML("beforeend", Object.keys(GEO).map((c) => `<option>${esc(c)}</option>`).join(""));
$("#login-form").addEventListener("submit", (e) => { e.preventDefault(); submitAuth(e.target, signIn, (u) => `Bienvenue ${u.prenom || ""} !`); });
$("#signup-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.password.value !== f.password2.value) { f.querySelector(".auth-msg").textContent = "Les deux mots de passe ne sont pas identiques."; return; }
  submitAuth(f, signUp, (u) => `Compte créé. Bienvenue ${u.prenom} !`);
});

/* ---------- Thème clair / sombre ---------- */
const THEME_KEY = "mykeyai.theme";
function applyTheme(theme) {
  const light = theme === "light";
  if (light) document.documentElement.dataset.theme = "light"; else delete document.documentElement.dataset.theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = light ? "#ffffff" : "#050505";
  const btn = $("#theme-btn");
  if (btn) {
    btn.querySelector("[data-icon]").innerHTML = light ? ICONS.moon : ICONS.sun;
    btn.querySelector(".label").textContent = light ? "Mode sombre (fond noir)" : "Mode clair (fond blanc)";
  }
}
function toggleTheme() {
  const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  try { localStorage.setItem(THEME_KEY, next); } catch {}
  applyTheme(next);
}

/* ---------- Installation (PWA) ---------- */
let installPrompt = null;
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function refreshInstallUI() {
  const show = !isStandalone() && (installPrompt || isIOS());
  $$("[data-action='install']").forEach((b) => b.classList.toggle("hidden", !show));
}
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; refreshInstallUI(); });
window.addEventListener("appinstalled", () => { installPrompt = null; refreshInstallUI(); });
async function install() {
  if (installPrompt) {
    installPrompt.prompt();
    try { await installPrompt.userChoice; } catch {}
    installPrompt = null; refreshInstallUI(); closeAll();
  } else {
    closeAll();
    $("#overlay").classList.add("show");
    $("#install-help").classList.add("show");
  }
}

/* ---------- Événements ---------- */
document.addEventListener("click", (e) => {
  const convOpen = e.target.closest("[data-conv-open]");
  if (convOpen) return openConv(convOpen.dataset.convOpen);
  const convDel = e.target.closest("[data-conv-del]");
  if (convDel) return removeConv(convDel.dataset.convDel);
  const tabBtn = e.target.closest("[data-auth-tab]");
  if (tabBtn) return setAuthTab(tabBtn.dataset.authTab);
  const el = e.target.closest("[data-action],[data-type],[data-tx],[data-suggest],[data-place],[data-nav]");
  if (!el) return;
  if (el.dataset.nav) return; // lien #hash géré par hashchange
  if (el.dataset.type) { const t = el.dataset.type; state.types.has(t) ? state.types.delete(t) : state.types.add(t); return renderTypeChips(); }
  if (el.dataset.tx) { state.tx = el.dataset.tx; $$("[data-tx]").forEach((b) => { b.classList.toggle("on", b === el); b.setAttribute("aria-selected", b === el); }); return; }
  if (el.dataset.suggest) return answer(el.dataset.suggest);
  if (el.dataset.place) {
    const p = JSON.parse(el.dataset.place);
    if (p.clear) return setPlace(null);
    if (p.pick) return setPlace(p.pick);
    return renderPlaces(p.open, p.commune, p.zone);
  }
  switch (el.dataset.action) {
    case "menu": $("#overlay").classList.add("show"); $("#drawer").classList.add("show"); refreshConvs(); break;
    case "tts": setTTS(!state.tts); break;
    case "pick-place": openPlaces(); break;
    case "search": runFormSearch(); break;
    case "continue-chat": continueSearchInChat(); break;
    case "goto-recherche": go("recherche"); break;
    case "goto-assistant": go("assistant"); break;
    case "goto-vocal": go("vocal"); break;
    case "send": $("#composer").requestSubmit(); break;
    case "voice-stop": stopListening(); break;
    case "install": install(); break;
    case "theme": toggleTheme(); break;
    case "account": openAccount("login"); break;
    case "logout": signOutUser().then(() => onUser(null)); break;
    case "set-profil": {
      const v = $("#profil-select")?.value;
      if (!v || !state.user) { toast("Choisissez d'abord le type de compte."); break; }
      setProfil(state.user.uid, v).then(() => { state.user = { ...state.user, profil: v }; renderAccount(); toast(`Type de compte enregistré : ${PROFILS[v]}.`); })
        .catch((e) => toast(e.userMessage || "Enregistrement impossible. Réessayez."));
      break;
    }
    case "delete-account": openDelete(); break;
    case "close-delete": closeAll(); break;
    case "forgot": {
      const f = $("#login-form"), m = f.querySelector(".auth-msg");
      resetPassword(f.identifiant.value)
        .then(() => { m.classList.toggle("ok", true); m.textContent = "Un e-mail pour choisir un nouveau mot de passe vient de vous être envoyé."; })
        .catch((err) => { m.classList.toggle("ok", false); m.textContent = err.userMessage || "Indiquez d'abord votre e-mail ci-dessus."; });
      break;
    }
    case "close-help": $("#install-help").classList.remove("show"); closeAll(); break;
    case "reset": resetConversation(); break;
  }
});
$("#overlay").addEventListener("click", () => { $("#install-help").classList.remove("show"); closeAll(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { $("#install-help").classList.remove("show"); closeAll(); } });
$("#delete-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, m = f.querySelector(".auth-msg"), b = f.querySelector("button[type=submit]");
  if (!confirm("Supprimer définitivement votre compte My Key AI et toutes vos conversations ?")) return;
  b.disabled = true; b.textContent = "Suppression en cours…"; m.textContent = "";
  try {
    await deleteAccount(f.password.value);
    closeAll();
    onUser(null); // efface aussi la discussion de l'appareil
    store.clear();
    toast("Votre compte a été supprimé.");
  } catch (err) {
    m.textContent = err.userMessage || "La suppression n'a pas abouti. Réessayez.";
  } finally { b.disabled = false; b.textContent = "Supprimer définitivement"; }
});
$("#composer").addEventListener("submit", (e) => {
  e.preventDefault();
  const v = $("#chat-input").value.trim();
  if (!v || state.busy) return;
  $("#chat-input").value = ""; updateMicSend(); answer(v);
});
$("#chat-input").addEventListener("input", updateMicSend);
$("#photo-input").addEventListener("change", () => {
  addMsg("Photo envoyée", "user");
  addMsg("La recherche par photo arrive bientôt. En attendant, décrivez le bien en quelques mots (type, quartier, budget).", "bot");
  $("#photo-input").value = "";
});
$("#place-search").addEventListener("input", (e) => filterPlaces(e.target.value));
$("#big-mic").addEventListener("click", () => (listening ? stopListening() : startListening()));
$("#voice-fallback").addEventListener("submit", (e) => {
  e.preventDefault();
  const v = $("#voice-text").value.trim();
  if (!v) return;
  $("#voice-text").value = ""; go("assistant"); answer(v);
});
window.addEventListener("hashchange", route);

/* ---------- Démarrage ---------- */
// L'écran d'ouverture s'anime en CSS ; on le retire du DOM à la fin (ou au clic pour passer).
(() => {
  const sp = document.getElementById("splash");
  if (!sp) return;
  const end = () => sp.classList.add("done");
  sp.addEventListener("animationend", (e) => { if (e.target === sp) end(); });
  sp.addEventListener("click", end);
  setTimeout(end, 6000);
})();
// Lien direct vers un bien (site My Key, IA, partage) : …/?bien=BIEN-1234&t=Titre
// Le message est pré-rempli dans le chat ; la personne n'a plus qu'à l'envoyer.
function openBienLink() {
  let q;
  try { q = new URLSearchParams(location.search); } catch { return; }
  const id = String(q.get("bien") || "").trim().toUpperCase();
  if (!/^BIEN-\d{1,6}$/.test(id)) return;
  const titre = String(q.get("t") || "").replace(/[<>{}\[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, 100);
  const text = `Bonjour, je suis intéressé(e) par ce bien : ${titre ? titre + " " : ""}(${id}). Pouvez-vous me donner tous les détails et le contact de l'annonceur ?`;
  try { history.replaceState(null, "", location.pathname + "#assistant"); } catch {}
  go("assistant");
  const input = $("#chat-input");
  input.value = text;
  updateMicSend();
  setTimeout(() => { input.focus(); try { input.setSelectionRange(text.length, text.length); } catch {} }, 400);
  setTimeout(() => toast("Message prêt : appuyez sur Envoyer"), 4800);
}

paintIcons();
applyTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark");
renderTypeChips();
renderSuggestions();
renderHistory();
loadNews(); // rangée « Nouveautés » de l'écran d'accueil
route();
openBienLink();
animateWave();
refreshInstallUI();
renderAccount();
watchUser(onUser);
try { state.tts = localStorage.getItem(TTS_KEY) === "1" && !!synth; } catch {}
renderTTS();
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  // Mise à jour automatique : dès qu'une nouvelle version est publiée, l'appli se recharge une fois.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController && !reloaded && !state.busy) { reloaded = true; location.reload(); }
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
      const check = () => reg.update().catch(() => {});
      document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
      setInterval(check, 30 * 60 * 1000);
    }).catch(() => {});
  });
}
