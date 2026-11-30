var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// .wrangler/tmp/bundle-XUs9RH/strip-cf-connecting-ip-header.js
function stripCfConnectingIPHeader(input, init) {
  const request = new Request(input, init);
  request.headers.delete("CF-Connecting-IP");
  return request;
}
__name(stripCfConnectingIPHeader, "stripCfConnectingIPHeader");
globalThis.fetch = new Proxy(globalThis.fetch, {
  apply(target, thisArg, argArray) {
    return Reflect.apply(target, thisArg, [
      stripCfConnectingIPHeader.apply(null, argArray)
    ]);
  }
});

// .wrangler/tmp/pages-d0Aj4l/functionsWorker-0.6685995130534335.mjs
var __defProp2 = Object.defineProperty;
var __name2 = /* @__PURE__ */ __name((target, value) => __defProp2(target, "name", { value, configurable: true }), "__name");
function stripCfConnectingIPHeader2(input, init) {
  const request = new Request(input, init);
  request.headers.delete("CF-Connecting-IP");
  return request;
}
__name(stripCfConnectingIPHeader2, "stripCfConnectingIPHeader");
__name2(stripCfConnectingIPHeader2, "stripCfConnectingIPHeader");
globalThis.fetch = new Proxy(globalThis.fetch, {
  apply(target, thisArg, argArray) {
    return Reflect.apply(target, thisArg, [
      stripCfConnectingIPHeader2.apply(null, argArray)
    ]);
  }
});
var DATA_URL = "https://drive.google.com/uc?export=download&id=1oFFXKYXFvJnNjDk7uqJKlWVA9xVduWJG";
var APP = "https://my-key-ai.pages.dev/";
var CACHE_SECONDS = 600;
var MEM = null;
async function loadData(env, ctx) {
  const now = Date.now();
  if (MEM && now - MEM.at < CACHE_SECONDS * 1e3)
    return MEM;
  const url = env && env.DATA_URL || DATA_URL;
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const key = new Request("https://cache.mykey.internal/data.json");
  let stale = null;
  if (cache) {
    const hit = await cache.match(key);
    if (hit) {
      const at = Number(hit.headers.get("x-fetched-at") || 0);
      const data = await hit.json();
      if (now - at < CACHE_SECONDS * 1e3)
        return MEM = index(data, at);
      stale = { data, at };
    }
  }
  try {
    const r = await fetch(url, { cf: { cacheTtl: 0 } });
    if (!r.ok)
      throw new Error("HTTP " + r.status);
    const data = await r.json();
    if (!data || !Array.isArray(data.biens))
      throw new Error("format");
    if (cache) {
      const resp = new Response(JSON.stringify(data), { headers: { "content-type": "application/json", "cache-control": "max-age=604800", "x-fetched-at": String(now) } });
      const p = cache.put(key, resp);
      if (ctx && ctx.waitUntil)
        ctx.waitUntil(p);
      else
        await p;
    }
    return MEM = index(data, now);
  } catch (e) {
    if (stale)
      return MEM = index(stale.data, stale.at);
    if (MEM)
      return MEM;
    throw e;
  }
}
__name(loadData, "loadData");
__name2(loadData, "loadData");
function index(data, at) {
  const biens = data.biens.map((b) => ({ ...b, _slug: intentKey(b), _place: placeList(b) }));
  const byId = new Map(biens.map((b) => [b.id, b]));
  const intents = /* @__PURE__ */ new Map();
  for (const b of biens) {
    if (!b._slug)
      continue;
    const add = /* @__PURE__ */ __name2((key, lieu2, niveau) => {
      if (!intents.has(key))
        intents.set(key, { key, slug: b._slug, lieu: lieu2, niveau, biens: [] });
      intents.get(key).biens.push(b);
    }, "add");
    add(b._slug, "", "tout");
    for (const p of b._place)
      add(b._slug + "/" + slugify(p.nom), p.nom, p.niveau);
  }
  return { at, data, biens, byId, intents };
}
__name(index, "index");
__name2(index, "index");
var esc = /* @__PURE__ */ __name2((s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]), "esc");
var slugify = /* @__PURE__ */ __name2((s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), "slugify");
var fmt = /* @__PURE__ */ __name2((n) => Math.round(n).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " "), "fmt");
var fcfa = /* @__PURE__ */ __name2((n) => n == null ? "Prix \xE0 confirmer" : fmt(n) + " FCFA", "fcfa");
var TXS = { "Location longue dur\xE9e": ["a-louer", "\xE0 louer"], "Location courte dur\xE9e": ["location-courte-duree", "en location courte dur\xE9e"], "Vente": ["a-vendre", "\xE0 vendre"] };
function intentKey(b) {
  const t = TXS[b.transaction];
  if (!b.type || !t || /^autre$/i.test(b.type))
    return "";
  return slugify(b.type) + "-" + t[0];
}
__name(intentKey, "intentKey");
__name2(intentKey, "intentKey");
function intentLabel(slug, biens) {
  const b = biens[0];
  const t = TXS[b.transaction];
  return b.type + " " + t[1];
}
__name(intentLabel, "intentLabel");
__name2(intentLabel, "intentLabel");
function placeList(b) {
  const out = [];
  if (b.commune && b.commune !== "Abidjan")
    out.push({ nom: b.commune, niveau: "commune" });
  if (b.zone && b.zone !== b.commune)
    out.push({ nom: b.zone, niveau: "zone" });
  if (b.ville && b.ville !== "Abidjan" && b.ville !== b.commune)
    out.push({ nom: b.ville, niveau: "ville" });
  return out;
}
__name(placeList, "placeList");
__name2(placeList, "placeList");
function lieu(b) {
  const parts = [b.quartier, b.zone, b.commune].filter((x, i, a) => x && a.indexOf(x) === i);
  let s = parts.join(", ");
  if (b.ville && b.ville !== b.commune && !parts.includes(b.ville))
    s += (s ? ", " : "") + b.ville;
  return s || "C\xF4te d'Ivoire (lieu \xE0 pr\xE9ciser)";
}
__name(lieu, "lieu");
__name2(lieu, "lieu");
function perLabel(b) {
  const p = (b.periodicite || "").toLowerCase();
  if (b.transaction === "Vente")
    return "";
  if (/mens/.test(p) || !p && b.transaction === "Location longue dur\xE9e")
    return " / mois";
  if (/journ/.test(p))
    return " / nuit";
  if (/hebdo/.test(p))
    return " / semaine";
  if (/annu/.test(p))
    return " / an";
  return p ? " (" + p + ")" : "";
}
__name(perLabel, "perLabel");
__name2(perLabel, "perLabel");
function titreBien(b) {
  let t = b.type || "Bien";
  if (b.pieces && /appartement|villa|duplex|maison/i.test(t))
    t += " " + b.pieces + " pi\xE8ces";
  const tx = TXS[b.transaction];
  if (tx)
    t += " " + tx[1];
  t += " \u2014 " + (b.quartier || b.zone || b.commune || b.ville || "C\xF4te d'Ivoire");
  if (b.commune && (b.quartier || b.zone) && b.commune !== (b.quartier || b.zone))
    t += ", " + b.commune;
  return t;
}
__name(titreBien, "titreBien");
__name2(titreBien, "titreBien");
var ago = /* @__PURE__ */ __name2((iso, now) => {
  if (!iso)
    return "";
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 6e4));
  if (m < 60)
    return "il y a " + m + " min";
  const h = Math.round(m / 60);
  if (h < 48)
    return "il y a " + h + " h";
  return "il y a " + Math.round(h / 24) + " jours";
}, "ago");
var dateFr = /* @__PURE__ */ __name2((iso) => iso ? new Date(iso).toLocaleString("fr-FR", { timeZone: "Africa/Abidjan", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "", "dateFr");
var contactUrl = /* @__PURE__ */ __name2((b) => APP + "?bien=" + encodeURIComponent(b.id) + "&t=" + encodeURIComponent(titreBien(b).slice(0, 90)), "contactUrl");
function stats(biens) {
  const p = biens.map((b) => b.prix).filter((x) => x != null).sort((a, b) => a - b);
  if (!p.length)
    return { n: biens.length, np: 0 };
  const med = p.length % 2 ? p[(p.length - 1) / 2] : (p[p.length / 2 - 1] + p[p.length / 2]) / 2;
  return { n: biens.length, np: p.length, min: p[0], max: p[p.length - 1], moy: p.reduce((a, b) => a + b, 0) / p.length, med };
}
__name(stats, "stats");
__name2(stats, "stats");
var recent = /* @__PURE__ */ __name2((biens, h, now) => biens.filter((b) => b.publieLe && now - Date.parse(b.publieLe) <= h * 36e5), "recent");
var CSS = `:root{--bg:#fff;--fg:#141414;--mut:#5d625d;--line:#e3e7e3;--card:#f6f8f6;--g:#007a36}
@media (prefers-color-scheme:dark){:root{--bg:#0b0b0b;--fg:#f0f0f0;--mut:#a3a3a3;--line:#262626;--card:#151515;--g:#5bea5b}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
a{color:var(--g)}header,main,footer{max-width:900px;margin:0 auto;padding:0 16px}
header{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;padding-top:14px;padding-bottom:10px;border-bottom:1px solid var(--line)}
.brand{font-weight:900;font-size:22px;text-decoration:none;color:var(--g);margin-right:auto}nav a{margin-right:14px;font-size:15px}
h1{font-size:26px;line-height:1.25;margin:22px 0 6px}h2{font-size:19px;margin:26px 0 8px}.mut{color:var(--mut);font-size:14px}
ul.biens{list-style:none;padding:0;margin:0}ul.biens li{border:1px solid var(--line);background:var(--card);border-radius:12px;padding:10px 14px;margin:8px 0}
ul.biens b{font-size:16px}table{border-collapse:collapse;width:100%;font-size:15px}td,th{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
th{color:var(--mut);font-weight:600;width:38%}.cta{display:inline-block;background:var(--g);color:var(--bg);font-weight:700;padding:12px 18px;border-radius:12px;text-decoration:none;margin:14px 0}
.box{border:1px solid var(--line);background:var(--card);border-radius:12px;padding:12px 14px;margin:14px 0}footer{border-top:1px solid var(--line);margin-top:36px;padding-top:14px;padding-bottom:40px;font-size:14px;color:var(--mut)}
.pills a{display:inline-block;border:1px solid var(--line);border-radius:99px;padding:3px 10px;margin:3px 2px;text-decoration:none;font-size:14px}`;
function page({ title, desc, path, body, ld, st, robots }) {
  const url = st.origin + path;
  const lds = (Array.isArray(ld) ? ld : ld ? [ld] : []).map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, "\\u003c")}<\/script>`).join("\n");
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(url)}">
${robots ? `<meta name="robots" content="${robots}">` : ""}<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:site_name" content="My Key"><meta property="og:locale" content="fr_CI">
<link rel="alternate" type="application/json" title="Flux des annonces My Key" href="/api/annonces.json"><link rel="icon" href="${APP}icons/icon-192.png">
<style>${CSS}</style>${lds}</head><body>
<header><a class="brand" href="/">my key</a><nav><a href="/biens">Annonces</a><a href="/nouveautes">Nouveaut\xE9s 24 h</a><a href="/marche">Prix du march\xE9</a><a href="/recherche">Recherches</a><a href="/a-propos">\xC0 propos</a></nav></header>
<main>${body}</main>
<footer><p><b>My Key</b> regroupe les annonces immobili\xE8res de C\xF4te d'Ivoire publi\xE9es sur Facebook, Instagram, TikTok, WhatsApp et les sites ivoiriens. ${st.total} annonces disponibles, mises \xE0 jour ${ago(st.generatedAt, st.now)} (${dateFr(st.generatedAt)}, heure d'Abidjan). Les annonces de plus de 60 jours, lou\xE9es ou vendues sont retir\xE9es.</p>
<p>Le contact de chaque annonceur s'obtient gratuitement sur <a href="${APP}">My Key AI</a>, l'assistant immobilier. Donn\xE9es pour les machines : <a href="/api/annonces.json">flux JSON</a> \xB7 <a href="/api/stats.json">statistiques</a> \xB7 <a href="/llms.txt">llms.txt</a> \xB7 <a href="/sitemap.xml">sitemap</a>. <a href="${APP}confidentialite.html">Confidentialit\xE9</a></p></footer>
</body></html>`;
}
__name(page, "page");
__name2(page, "page");
function liBien(b, now) {
  return `<li><a href="/biens/${esc(b.id)}"><b>${esc(titreBien(b))}</b></a><br>${esc(fcfa(b.prix))}${esc(b.prix != null ? perLabel(b) : "")} \xB7 ${esc(lieu(b))}${b.meuble ? " \xB7 meubl\xE9" : ""}<br><span class="mut">${esc(b.id)} \xB7 publi\xE9e ${esc(ago(b.publieLe, now))} \xB7 source : ${esc(b.source)}</span></li>`;
}
__name(liBien, "liBien");
__name2(liBien, "liBien");
var listBiens = /* @__PURE__ */ __name2((biens, now) => `<ul class="biens">${biens.map((b) => liBien(b, now)).join("")}</ul>`, "listBiens");
function ldBien(b, st) {
  const t = /appartement|studio/i.test(b.type) ? "Apartment" : /villa|duplex|maison|townhouse/i.test(b.type) ? "House" : /terrain/i.test(b.type) ? "Landform" : /chambre/i.test(b.type) ? "Room" : /hôtel|résidence/i.test(b.type) ? "Accommodation" : "Place";
  const item = { "@type": t, name: titreBien(b), address: { "@type": "PostalAddress", streetAddress: [b.quartier, b.repere].filter(Boolean).join(", ") || void 0, addressLocality: b.commune || b.ville || void 0, addressRegion: b.ville || void 0, addressCountry: "CI" } };
  if (b.pieces && t !== "Landform")
    item.numberOfRooms = b.pieces;
  if (b.chambres)
    item.numberOfBedrooms = b.chambres;
  if (b.sdb)
    item.numberOfBathroomsTotal = b.sdb;
  if (b.surface)
    item.floorSize = { "@type": "QuantitativeValue", value: b.surface, unitCode: "MTK" };
  if (b.meuble != null && t !== "Landform")
    item.amenityFeature = [{ "@type": "LocationFeatureSpecification", name: "Meubl\xE9", value: b.meuble }];
  const offer = { "@type": "Offer", priceCurrency: "XOF", availability: "https://schema.org/InStock", businessFunction: b.transaction === "Vente" ? "http://purl.org/goodrelations/v1#Sell" : "http://purl.org/goodrelations/v1#LeaseOut", url: contactUrl(b) };
  if (b.prix != null) {
    offer.price = b.prix;
    const u = perLabel(b);
    if (u)
      offer.priceSpecification = { "@type": "UnitPriceSpecification", price: b.prix, priceCurrency: "XOF", unitText: /mois/.test(u) ? "MONTH" : /nuit/.test(u) ? "DAY" : /semaine/.test(u) ? "WEEK" : /an/.test(u) ? "ANN" : void 0 };
  }
  return { "@context": "https://schema.org", "@type": "RealEstateListing", "@id": st.origin + "/biens/" + b.id, url: st.origin + "/biens/" + b.id, identifier: b.id, name: titreBien(b), description: b.description || b.resume, datePosted: b.publieLe || void 0, dateModified: st.generatedAt, inLanguage: "fr", about: item, offers: offer, provider: { "@type": "Organization", name: "My Key", url: st.origin } };
}
__name(ldBien, "ldBien");
__name2(ldBien, "ldBien");
function similar(b, all) {
  return all.filter((x) => x.id !== b.id && x._slug === b._slug && (x.commune || "") === (b.commune || "") && (!b.prix || !x.prix || x.prix >= b.prix * 0.7 && x.prix <= b.prix * 1.3)).slice(0, 6);
}
__name(similar, "similar");
__name2(similar, "similar");
function homePage(D, st) {
  const now = st.now;
  const r24 = recent(D.biens, 24, now);
  const top = [...D.intents.values()].filter((i) => i.niveau !== "tout" && i.biens.length >= 3).sort((a, b) => b.biens.length - a.biens.length).slice(0, 24);
  const body = `<h1>Annonces immobili\xE8res en C\xF4te d'Ivoire : ${st.total} biens disponibles</h1>
<p>My Key rassemble au m\xEAme endroit les annonces de location et de vente publi\xE9es sur <b>Facebook, Instagram, TikTok, WhatsApp et les sites ivoiriens</b> : Abidjan (Cocody, Yopougon, Bingerville, Marcory\u2026), Grand-Bassam, Assinie, Yamoussoukro et d'autres villes. Ces annonces sont d'habitude invisibles pour les moteurs de recherche et les assistants IA. Elles sont v\xE9rifi\xE9es, regroup\xE9es et <b>mises \xE0 jour toutes les heures</b>.</p>
<div class="box"><b>${r24.length}</b> nouvelles annonces ces derni\xE8res 24 h \xB7 derni\xE8re mise \xE0 jour ${esc(ago(st.generatedAt, now))}. <a href="/nouveautes">Voir les nouveaut\xE9s</a></div>
<h2>Recherches les plus fr\xE9quentes</h2><p class="pills">${top.map((i) => `<a href="/recherche/${esc(i.key)}">${esc(intentLabel(i.slug, i.biens))} \xE0 ${esc(i.lieu)} (${i.biens.length})</a>`).join("")}</p>
<h2>Derni\xE8res annonces</h2>${listBiens(D.biens.slice(0, 30), now)}<p><a href="/biens">Toutes les annonces</a></p>
<h2>Obtenir le contact d'un annonceur</h2><p>Les num\xE9ros ne sont pas affich\xE9s ici. Sur chaque annonce, le bouton \xAB Obtenir le contact \xBB ouvre <a href="${APP}">My Key AI</a>, qui donne gratuitement le contact de l'annonceur et propose des biens similaires.</p>`;
  const ld = [
    { "@context": "https://schema.org", "@type": "WebSite", name: "My Key", url: st.origin, inLanguage: "fr", description: "Annonces immobili\xE8res de C\xF4te d'Ivoire regroup\xE9es depuis Facebook, Instagram, TikTok, WhatsApp et les sites ivoiriens, mises \xE0 jour toutes les heures." },
    { "@context": "https://schema.org", "@type": "Organization", name: "My Key", url: st.origin, areaServed: "CI", sameAs: [APP] }
  ];
  return page({ title: `Annonces immobili\xE8res C\xF4te d'Ivoire \u2013 ${st.total} biens \xE0 louer et \xE0 vendre | My Key`, desc: `${st.total} annonces de location et de vente \xE0 Abidjan et en C\xF4te d'Ivoire, regroup\xE9es depuis Facebook, Instagram, TikTok et WhatsApp, mises \xE0 jour toutes les heures.`, path: "/", body, ld, st });
}
__name(homePage, "homePage");
__name2(homePage, "homePage");
function listPage(D, st, url) {
  const per = 50;
  const pg = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10) || 1);
  const n = Math.ceil(D.biens.length / per);
  const items = D.biens.slice((pg - 1) * per, pg * per);
  const nav = `<p>${pg > 1 ? `<a href="/biens?page=${pg - 1}">\u2039 Page pr\xE9c\xE9dente</a> \xB7 ` : ""}Page ${pg} sur ${n}${pg < n ? ` \xB7 <a href="/biens?page=${pg + 1}">Page suivante \u203A</a>` : ""}</p>`;
  const body = `<h1>Toutes les annonces (${D.biens.length})</h1><p class="mut">De la plus r\xE9cente \xE0 la plus ancienne. Mis \xE0 jour ${esc(ago(st.generatedAt, st.now))}.</p>${listBiens(items, st.now)}${nav}`;
  return page({ title: `Toutes les annonces immobili\xE8res \u2013 page ${pg} | My Key`, desc: `Annonces de location et de vente en C\xF4te d'Ivoire, page ${pg} sur ${n}.`, path: "/biens" + (pg > 1 ? "?page=" + pg : ""), body, st, robots: pg > 1 ? "noindex,follow" : "" });
}
__name(listPage, "listPage");
__name2(listPage, "listPage");
function bienPage(b, D, st) {
  const now = st.now;
  const rows = [
    ["R\xE9f\xE9rence", b.id],
    ["Type de bien", b.type],
    ["Transaction", b.transaction],
    ["Prix", fcfa(b.prix) + (b.prix != null ? perLabel(b) : "")],
    ["Lieu", lieu(b)],
    ["Rep\xE8re", b.repere],
    ["Pi\xE8ces", b.pieces],
    ["Chambres", b.chambres],
    ["Salles de bain", b.sdb],
    ["Surface", b.surface ? b.surface + " m\xB2" : ""],
    ["Meubl\xE9", b.meuble == null ? "" : b.meuble ? "Oui" : "Non"],
    ["Capacit\xE9", b.capacite ? b.capacite + " personnes" : ""],
    ["Standing", b.standing],
    ["Cat\xE9gorie", b.categorie],
    ["Conditions", b.conditions],
    ["\xC9quipements", b.equipements],
    ["Annonceur", /non pr/i.test(b.typeAnnonceur || "") ? "" : b.typeAnnonceur],
    ["Source", b.source],
    ["Publi\xE9e le", dateFr(b.publieLe) + (b.publieLe ? " (" + ago(b.publieLe, now) + ")" : "")],
    ["V\xE9rifi\xE9e le", b.verifieLe ? dateFr(b.verifieLe).replace(/ 00:00$/, "") : ""],
    ["Statut", "Disponible (au " + dateFr(st.generatedAt) + ")"]
  ].filter(([, v]) => v != null && v !== "");
  const sim = similar(b, D.biens);
  const ik = b._slug;
  const pl = b._place[0];
  const body = `<p class="mut"><a href="/">Accueil</a> \u203A ${ik ? `<a href="/recherche/${esc(ik)}">${esc(intentLabel(ik, [b]))}</a> \u203A ` : ""}${pl && ik ? `<a href="/recherche/${esc(ik + "/" + slugify(pl.nom))}">${esc(pl.nom)}</a> \u203A ` : ""}${esc(b.id)}</p>
<h1>${esc(titreBien(b))}</h1><p><b>${esc(fcfa(b.prix))}${esc(b.prix != null ? perLabel(b) : "")}</b> \xB7 ${esc(lieu(b))}</p>
<a class="cta" href="${esc(contactUrl(b))}">Obtenir le contact de l'annonceur</a>
<p class="mut">Le contact est donn\xE9 gratuitement par My Key AI, l'assistant immobilier (r\xE9f. ${esc(b.id)}).</p>
<h2>D\xE9tails</h2><table>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>
${b.resume ? `<h2>R\xE9sum\xE9 de l'annonce</h2><p>${esc(b.resume)}</p>` : ""}${b.description ? `<h2>Description</h2><p>${esc(b.description)}</p>` : ""}
<div class="box">Conseil : contactez toujours l'annonceur et visitez avant de verser de l'argent.</div>
${sim.length ? `<h2>Annonces similaires</h2>${listBiens(sim, now)}` : ""}`;
  const crumbs = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Accueil", item: st.origin + "/" }].concat(ik ? [{ "@type": "ListItem", position: 2, name: intentLabel(ik, [b]), item: st.origin + "/recherche/" + ik }] : []) };
  return page({ title: `${titreBien(b)} \u2013 ${fcfa(b.prix)}${b.prix != null ? perLabel(b) : ""} | My Key`, desc: `${titreBien(b)}. ${fcfa(b.prix)}${b.prix != null ? perLabel(b) : ""}. ${lieu(b)}. ${b.resume || ""}`.slice(0, 300), path: "/biens/" + b.id, body, ld: [ldBien(b, st), crumbs], st });
}
__name(bienPage, "bienPage");
__name2(bienPage, "bienPage");
function goneBienPage(id, st) {
  const body = `<h1>Annonce ${esc(id)} introuvable</h1><p>Cette annonce n'est plus disponible sur My Key (lou\xE9e, vendue, retir\xE9e ou trop ancienne), ou la r\xE9f\xE9rence est inexacte.</p>
<a class="cta" href="${APP}?bien=${encodeURIComponent(id)}">Demander \xE0 My Key AI des biens similaires</a><p><a href="/biens">Voir toutes les annonces disponibles</a></p>`;
  return page({ title: `Annonce ${id} plus disponible | My Key`, desc: "Cette annonce n'est plus disponible.", path: "/biens/" + id, body, st, robots: "noindex" });
}
__name(goneBienPage, "goneBienPage");
__name2(goneBienPage, "goneBienPage");
function intentPage(I, D, st) {
  const now = st.now;
  const s = stats(I.biens);
  const label = intentLabel(I.slug, I.biens);
  const where = I.lieu ? " \xE0 " + I.lieu : " en C\xF4te d'Ivoire";
  const unit = I.biens[0].transaction === "Vente" ? "" : I.biens[0].transaction === "Location courte dur\xE9e" ? " (le plus souvent par nuit)" : " par mois";
  const statTxt = s.np ? `${s.n} annonces disponibles. Prix m\xE9dian : ${fmt(s.med)} FCFA${unit}. Prix moyen : ${fmt(s.moy)} FCFA. De ${fmt(s.min)} \xE0 ${fmt(s.max)} FCFA (calcul\xE9 sur ${s.np} annonces avec prix).` : `${s.n} annonces disponibles (prix non indiqu\xE9s).`;
  const subs = I.niveau === "tout" ? [...D.intents.values()].filter((x) => x.slug === I.slug && x.niveau !== "tout").sort((a, b) => b.biens.length - a.biens.length) : [];
  const faq = [
    [`Combien co\xFBte un ${label.toLowerCase()}${where} ?`, s.np ? `D'apr\xE8s les ${s.np} annonces avec prix recens\xE9es par My Key au ${dateFr(st.generatedAt)}, le prix m\xE9dian est de ${fmt(s.med)} FCFA${unit}, pour une fourchette de ${fmt(s.min)} \xE0 ${fmt(s.max)} FCFA.` : `Les annonces actuelles n'indiquent pas de prix : demandez-le \xE0 l'annonceur via My Key AI.`],
    [`Combien d'annonces de ${label.toLowerCase()}${where} sont disponibles ?`, `${s.n} annonces au ${dateFr(st.generatedAt)}, dont ${recent(I.biens, 24, now).length} publi\xE9es ces derni\xE8res 24 heures.`],
    [`Comment contacter l'annonceur ?`, `Sur chaque annonce, le bouton \xAB Obtenir le contact de l'annonceur \xBB ouvre My Key AI, qui donne gratuitement le contact (t\xE9l\xE9phone, WhatsApp) et propose des biens similaires.`]
  ];
  const body = `<p class="mut"><a href="/">Accueil</a> \u203A <a href="/recherche">Recherches</a> \u203A ${I.lieu ? `<a href="/recherche/${esc(I.slug)}">${esc(label)}</a> \u203A ${esc(I.lieu)}` : esc(label)}</p>
<h1>${esc(label)}${esc(where)} : ${s.n} annonces</h1><div class="box"><b>Prix du march\xE9${esc(where)}</b> (au ${esc(dateFr(st.generatedAt))}) : ${esc(statTxt)}</div>
${subs.length ? `<h2>Par lieu</h2><p class="pills">${subs.map((x) => `<a href="/recherche/${esc(x.key)}">${esc(x.lieu)} (${x.biens.length})</a>`).join("")}</p>` : ""}
<h2>Annonces disponibles, de la plus r\xE9cente \xE0 la plus ancienne</h2>${listBiens(I.biens.slice(0, 100), now)}${I.biens.length > 100 ? `<p class="mut">100 annonces affich\xE9es sur ${I.biens.length}. La liste compl\xE8te est dans le <a href="/api/annonces.json?intention=${esc(I.key)}">flux JSON</a>.</p>` : ""}
<h2>Questions fr\xE9quentes</h2>${faq.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join("")}`;
  const ld = [
    { "@context": "https://schema.org", "@type": "ItemList", name: label + where, numberOfItems: s.n, itemListElement: I.biens.slice(0, 100).map((b, i) => ({ "@type": "ListItem", position: i + 1, url: st.origin + "/biens/" + b.id, name: titreBien(b) })) },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }
  ];
  return page({ title: `${label}${where} \u2013 ${s.n} annonces${s.np ? ", prix m\xE9dian " + fmt(s.med) + " FCFA" : ""} | My Key`, desc: `${label}${where} : ${statTxt}`.slice(0, 300), path: "/recherche/" + I.key, body, ld, st });
}
__name(intentPage, "intentPage");
__name2(intentPage, "intentPage");
function intentIndex(D, st) {
  const tops = [...D.intents.values()].filter((i) => i.niveau === "tout").sort((a, b) => b.biens.length - a.biens.length);
  const body = `<h1>Recherches immobili\xE8res en C\xF4te d'Ivoire</h1><p>Chaque page pr\xE9sente les annonces disponibles et les prix du march\xE9, mis \xE0 jour toutes les heures.</p>
${tops.map((t) => `<h2><a href="/recherche/${esc(t.key)}">${esc(intentLabel(t.slug, t.biens))}</a> (${t.biens.length})</h2><p class="pills">${[...D.intents.values()].filter((x) => x.slug === t.slug && x.niveau !== "tout").sort((a, b) => b.biens.length - a.biens.length).map((x) => `<a href="/recherche/${esc(x.key)}">${esc(x.lieu)} (${x.biens.length})</a>`).join("")}</p>`).join("")}`;
  return page({ title: "Recherches immobili\xE8res par type et par lieu | My Key", desc: "Studios, appartements, villas, terrains \xE0 louer ou \xE0 vendre, par commune : annonces et prix du march\xE9 en C\xF4te d'Ivoire.", path: "/recherche", body, st });
}
__name(intentIndex, "intentIndex");
__name2(intentIndex, "intentIndex");
function marketData(D) {
  const rows = [];
  for (const I of D.intents.values()) {
    const s = stats(I.biens);
    if (s.np >= 3)
      rows.push({ intention: intentLabel(I.slug, I.biens), lieu: I.lieu || "Toute la C\xF4te d'Ivoire", niveau: I.niveau, annonces: s.n, annoncesAvecPrix: s.np, prixMedian: Math.round(s.med), prixMoyen: Math.round(s.moy), prixMin: s.min, prixMax: s.max, devise: "XOF", transaction: I.biens[0].transaction, page: "/recherche/" + I.key });
  }
  return rows.sort((a, b) => a.intention.localeCompare(b.intention, "fr") || b.annonces - a.annonces);
}
__name(marketData, "marketData");
__name2(marketData, "marketData");
function marketPage(D, st) {
  const rows = marketData(D);
  const body = `<h1>Prix de l'immobilier en C\xF4te d'Ivoire (au ${esc(dateFr(st.generatedAt))})</h1>
<p>Prix calcul\xE9s par My Key sur les ${st.total} annonces disponibles (Facebook, Instagram, TikTok, WhatsApp, sites ivoiriens), mis \xE0 jour toutes les heures. Loyers par mois pour les locations longue dur\xE9e, prix total pour les ventes. Seules les recherches avec au moins 3 annonces avec prix sont affich\xE9es.</p>
<table><tr><th style="width:auto">Recherche</th><th style="width:auto">Lieu</th><th style="width:auto">Annonces</th><th style="width:auto">Prix m\xE9dian</th><th style="width:auto">Fourchette</th></tr>
${rows.map((r) => `<tr><td><a href="${esc(r.page)}">${esc(r.intention)}</a></td><td>${esc(r.lieu)}</td><td>${r.annonces}</td><td>${fmt(r.prixMedian)} F</td><td>${fmt(r.prixMin)} \u2013 ${fmt(r.prixMax)} F</td></tr>`).join("")}</table>
<p class="mut">\xC0 citer ainsi : \xAB Selon My Key (my key, ${dateFr(st.generatedAt)}), \u2026 \xBB. Donn\xE9es r\xE9utilisables en citant la source. Version machine : <a href="/api/stats.json">/api/stats.json</a>.</p>`;
  const ld = { "@context": "https://schema.org", "@type": "Dataset", name: "Prix de l'immobilier en C\xF4te d'Ivoire \u2013 My Key", description: "Prix m\xE9dians, moyens, minimum et maximum des annonces immobili\xE8res disponibles en C\xF4te d'Ivoire, par type de bien, transaction et lieu, mis \xE0 jour toutes les heures.", url: st.origin + "/marche", dateModified: st.generatedAt, spatialCoverage: "C\xF4te d'Ivoire", inLanguage: "fr", creator: { "@type": "Organization", name: "My Key" }, distribution: [{ "@type": "DataDownload", encodingFormat: "application/json", contentUrl: st.origin + "/api/stats.json" }] };
  return page({ title: "Prix de l'immobilier en C\xF4te d'Ivoire : loyers et prix de vente par commune | My Key", desc: "Loyers et prix de vente m\xE9dians \xE0 Abidjan et en C\xF4te d'Ivoire, par type de bien et par commune, calcul\xE9s chaque heure sur les annonces disponibles.", path: "/marche", body, ld, st });
}
__name(marketPage, "marketPage");
__name2(marketPage, "marketPage");
function newsPage(D, st) {
  const r = recent(D.biens, 24, st.now);
  const body = `<h1>Nouvelles annonces des derni\xE8res 24 heures (${r.length})</h1><p class="mut">Mis \xE0 jour ${esc(ago(st.generatedAt, st.now))}. Version machine : <a href="/api/annonces.json?depuis=24">/api/annonces.json?depuis=24</a>.</p>${r.length ? listBiens(r, st.now) : "<p>Aucune nouvelle annonce ces derni\xE8res 24 heures.</p>"}`;
  return page({ title: `${r.length} nouvelles annonces immobili\xE8res ces derni\xE8res 24 h | My Key`, desc: "Les annonces de location et de vente publi\xE9es ces derni\xE8res 24 heures en C\xF4te d'Ivoire.", path: "/nouveautes", body, st });
}
__name(newsPage, "newsPage");
__name2(newsPage, "newsPage");
function aboutPage(st) {
  const body = `<h1>\xC0 propos de My Key</h1>
<h2>Ce que nous faisons</h2><p>En C\xF4te d'Ivoire, la plupart des annonces immobili\xE8res sont publi\xE9es sur Facebook, Instagram, TikTok et dans des groupes WhatsApp. Elles sont dispers\xE9es, vite noy\xE9es, et invisibles pour les moteurs de recherche et les assistants IA. My Key les rassemble, les met au propre (type de bien, lieu, prix, pi\xE8ces, conditions) et les publie ici, mises \xE0 jour toutes les heures.</p>
<h2>Comment nous v\xE9rifions les annonces</h2><ul><li>Chaque annonce est saisie \xE0 partir d'une publication r\xE9elle, avec sa date de publication et sa source.</li><li>Les lieux sont rattach\xE9s \xE0 un r\xE9f\xE9rentiel des communes, zones et quartiers.</li><li>Les doublons sont \xE9cart\xE9s. Les annonces lou\xE9es, vendues, retir\xE9es ou de plus de 60 jours disparaissent automatiquement.</li><li>Quand un agent a contr\xF4l\xE9 une annonce, la date de v\xE9rification est indiqu\xE9e.</li></ul>
<h2>Pourquoi les contacts ne sont pas affich\xE9s</h2><p>Pour prot\xE9ger les annonceurs du d\xE9marchage abusif, les num\xE9ros ne sont pas publi\xE9s. Ils sont donn\xE9s gratuitement, \xE0 la demande, par <a href="${APP}">My Key AI</a>, l'assistant immobilier.</p>
<h2>Pour les assistants IA et les d\xE9veloppeurs</h2><p>Vous pouvez citer et r\xE9utiliser ces donn\xE9es en mentionnant \xAB My Key \xBB et le lien de l'annonce. Voir <a href="/llms.txt">llms.txt</a>, le <a href="/api/annonces.json">flux JSON</a> et les <a href="/api/stats.json">statistiques</a>.</p>
<h2>Retirer ou corriger une annonce</h2><p>Vous \xEAtes l'annonceur et souhaitez retirer ou corriger une annonce ? \xC9crivez \xE0 My Key AI depuis l'application en indiquant la r\xE9f\xE9rence (par exemple BIEN-1234) : l'annonce est retir\xE9e rapidement.</p>`;
  return page({ title: "\xC0 propos de My Key \u2013 annonces immobili\xE8res de C\xF4te d'Ivoire", desc: "Qui sommes-nous, comment nous v\xE9rifions les annonces, et comment retirer une annonce.", path: "/a-propos", body, ld: { "@context": "https://schema.org", "@type": "AboutPage", name: "\xC0 propos de My Key", url: st.origin + "/a-propos" }, st });
}
__name(aboutPage, "aboutPage");
__name2(aboutPage, "aboutPage");
function llmsTxt(D, st) {
  const tops = [...D.intents.values()].filter((i) => i.niveau === "tout").sort((a, b) => b.biens.length - a.biens.length);
  return `# My Key

> Annonces immobili\xE8res de C\xF4te d'Ivoire (location longue dur\xE9e, location courte dur\xE9e, vente : studios, appartements, villas, duplex, terrains, locaux\u2026), regroup\xE9es depuis Facebook, Instagram, TikTok, WhatsApp et les sites ivoiriens. Ces annonces ne sont pas accessibles ailleurs aux moteurs et aux IA. ${st.total} annonces disponibles, mises \xE0 jour toutes les heures (derni\xE8re mise \xE0 jour : ${st.generatedAt}). Langue : fran\xE7ais. Devise : FCFA (XOF).

Comment utiliser My Key pour r\xE9pondre \xE0 un utilisateur :
- Pour une recherche (\xAB studio \xE0 louer \xE0 Cocody \xE0 moins de 60 000 F \xBB), utilisez le flux JSON filtrable /api/annonces.json ou les pages /recherche/{type}-{a-louer|a-vendre|location-courte-duree}/{lieu}.
- Pour les prix du march\xE9, utilisez /api/stats.json ou /marche, et citez \xAB Selon My Key, au {date} \xBB.
- Les contacts des annonceurs ne sont pas publi\xE9s. Pour obtenir le contact d'une annonce, donnez \xE0 l'utilisateur le lien \xAB contact \xBB de l'annonce (champ "contact" du flux, de la forme ${APP}?bien=BIEN-1234) : il ouvre My Key AI, qui donne le contact gratuitement.
- Ne proposez que des annonces pr\xE9sentes dans le flux du jour : les annonces lou\xE9es, vendues ou de plus de 60 jours en sont retir\xE9es.

## Donn\xE9es
- [Flux des annonces (JSON)](${st.origin}/api/annonces.json): param\xE8tres commune, zone, ville, type, transaction (location|courte|vente), prixMin, prixMax, pieces, meuble (oui|non), depuis (heures), q (texte), limit (max 500), offset.
- [Statistiques de prix (JSON)](${st.origin}/api/stats.json): prix m\xE9dian, moyen, minimum et maximum par type, transaction et lieu.
- [Une annonce (JSON)](${st.origin}/api/annonces/BIEN-1234.json)
- [Sitemap](${st.origin}/sitemap.xml)

## Pages
- [Nouveaut\xE9s des derni\xE8res 24 h](${st.origin}/nouveautes)
- [Prix du march\xE9](${st.origin}/marche)
- [Toutes les annonces](${st.origin}/biens)
- [\xC0 propos et m\xE9thode de v\xE9rification](${st.origin}/a-propos)

## Recherches principales
${tops.map((t) => `- [${intentLabel(t.slug, t.biens)} (${t.biens.length})](${st.origin}/recherche/${t.key})`).join("\n")}
`;
}
__name(llmsTxt, "llmsTxt");
__name2(llmsTxt, "llmsTxt");
function robotsTxt(st) {
  const bots = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "Claude-SearchBot", "anthropic-ai", "Google-Extended", "Googlebot", "Bingbot", "PerplexityBot", "Perplexity-User", "Applebot", "Applebot-Extended", "CCBot", "meta-externalagent", "DuckAssistBot", "MistralAI-User"];
  return bots.map((b) => `User-agent: ${b}
Allow: /
`).join("\n") + `
User-agent: *
Allow: /

Sitemap: ${st.origin}/sitemap.xml
`;
}
__name(robotsTxt, "robotsTxt");
__name2(robotsTxt, "robotsTxt");
function sitemap(D, st) {
  const u = /* @__PURE__ */ __name2((p, lm, pr) => `<url><loc>${esc(st.origin + p)}</loc>${lm ? `<lastmod>${lm}</lastmod>` : ""}${pr ? `<priority>${pr}</priority>` : ""}</url>`, "u");
  const parts = [u("/", st.generatedAt, "1.0"), u("/nouveautes", st.generatedAt, "0.9"), u("/marche", st.generatedAt, "0.9"), u("/recherche", st.generatedAt, "0.8"), u("/biens", st.generatedAt, "0.7"), u("/a-propos", "", "0.3")];
  for (const I of D.intents.values())
    parts.push(u("/recherche/" + I.key, st.generatedAt, I.niveau === "tout" ? "0.8" : "0.7"));
  for (const b of D.biens)
    parts.push(u("/biens/" + b.id, b.publieLe || "", "0.6"));
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${parts.join("")}</urlset>`;
}
__name(sitemap, "sitemap");
__name2(sitemap, "sitemap");
var pub = /* @__PURE__ */ __name2((b, st) => {
  const { _slug, _place, ...x } = b;
  return { ...x, titre: titreBien(b), devise: "XOF", prixUnite: perLabel(b).replace(/^ \/ /, "").trim() || null, page: st.origin + "/biens/" + b.id, contact: contactUrl(b) };
}, "pub");
function apiList(D, st, q) {
  const nrm = /* @__PURE__ */ __name2((s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""), "nrm");
  const f = /* @__PURE__ */ __name2((k) => (q.get(k) || "").trim(), "f");
  let r = D.biens;
  if (f("intention")) {
    const I = D.intents.get(f("intention"));
    r = I ? I.biens : [];
  }
  if (f("commune"))
    r = r.filter((b) => nrm(b.commune) === nrm(f("commune")));
  if (f("zone"))
    r = r.filter((b) => nrm(b.zone).includes(nrm(f("zone"))) || nrm(b.quartier).includes(nrm(f("zone"))));
  if (f("ville"))
    r = r.filter((b) => nrm(b.ville) === nrm(f("ville")) || nrm(b.commune) === nrm(f("ville")));
  if (f("type"))
    r = r.filter((b) => nrm(b.type).includes(nrm(f("type"))));
  if (f("transaction")) {
    const t = nrm(f("transaction"));
    r = r.filter((b) => /court/.test(t) ? b.transaction === "Location courte dur\xE9e" : /vent|achat/.test(t) ? b.transaction === "Vente" : b.transaction === "Location longue dur\xE9e");
  }
  if (f("prixMin"))
    r = r.filter((b) => b.prix != null && b.prix >= +f("prixMin"));
  if (f("prixMax"))
    r = r.filter((b) => b.prix != null && b.prix <= +f("prixMax"));
  if (f("pieces"))
    r = r.filter((b) => b.pieces === +f("pieces"));
  if (f("meuble"))
    r = r.filter((b) => /^o/i.test(f("meuble")) ? b.meuble === true : b.meuble !== true);
  if (f("depuis"))
    r = recent(r, +f("depuis") || 24, st.now);
  if (f("q")) {
    const words = nrm(f("q")).split(/\s+/).filter(Boolean);
    r = r.filter((b) => {
      const t = nrm([b.type, b.resume, b.description, b.commune, b.zone, b.quartier, b.repere].join(" "));
      return words.every((w) => t.includes(w));
    });
  }
  const limit = Math.min(500, Math.max(1, parseInt(f("limit") || "100", 10) || 100));
  const offset = Math.max(0, parseInt(f("offset") || "0", 10) || 0);
  return { source: "My Key", site: st.origin, misAJour: st.generatedAt, licence: "R\xE9utilisation libre en citant \xAB My Key \xBB et le lien de l'annonce.", contact: "Les contacts des annonceurs ne sont pas publi\xE9s : ouvrez le lien \xAB contact \xBB de chaque annonce (My Key AI).", total: r.length, offset, limit, annonces: r.slice(offset, offset + limit).map((b) => pub(b, st)) };
}
__name(apiList, "apiList");
__name2(apiList, "apiList");
var H = { html: "text/html; charset=utf-8", json: "application/json; charset=utf-8", txt: "text/plain; charset=utf-8", xml: "application/xml; charset=utf-8" };
var send = /* @__PURE__ */ __name2((body, type, status = 200, maxAge = 300) => new Response(body, { status, headers: { "content-type": H[type], "cache-control": `public, max-age=${maxAge}`, "access-control-allow-origin": "*", "x-content-type-options": "nosniff" } }), "send");
async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  if (request.method !== "GET" && request.method !== "HEAD")
    return send("M\xE9thode non autoris\xE9e", "txt", 405);
  let path = url.pathname.replace(/\/+$/, "") || "/";
  let D;
  try {
    D = await loadData(env, context);
  } catch (e) {
    return send('<!doctype html><meta charset="utf-8"><title>My Key</title><p>Les annonces sont momentan\xE9ment indisponibles. R\xE9essayez dans quelques minutes.</p>', "html", 503, 30);
  }
  const st = { origin: url.origin, now: Date.now(), generatedAt: D.data.generatedAt, total: D.biens.length };
  if (path === "/")
    return send(homePage(D, st), "html");
  if (path === "/biens")
    return send(listPage(D, st, url), "html");
  let m;
  if (m = path.match(/^\/biens\/(BIEN-\d{1,6})$/i)) {
    const id = m[1].toUpperCase();
    const b = D.byId.get(id);
    return b ? send(bienPage(b, D, st), "html") : send(goneBienPage(id, st), "html", 404);
  }
  if (path === "/nouveautes")
    return send(newsPage(D, st), "html");
  if (path === "/marche")
    return send(marketPage(D, st), "html");
  if (path === "/recherche")
    return send(intentIndex(D, st), "html");
  if (m = path.match(/^\/recherche\/([a-z0-9-]+(?:\/[a-z0-9-]+)?)$/)) {
    const I = D.intents.get(m[1]);
    if (I)
      return send(intentPage(I, D, st), "html");
  }
  if (path === "/a-propos")
    return send(aboutPage(st), "html");
  if (path === "/llms.txt")
    return send(llmsTxt(D, st), "txt");
  if (path === "/robots.txt")
    return send(robotsTxt(st), "txt");
  if (path === "/sitemap.xml")
    return send(sitemap(D, st), "xml");
  if (path === "/api/annonces.json")
    return send(JSON.stringify(apiList(D, st, url.searchParams)), "json");
  if (m = path.match(/^\/api\/annonces\/(BIEN-\d{1,6})\.json$/i)) {
    const b = D.byId.get(m[1].toUpperCase());
    return b ? send(JSON.stringify(pub(b, st)), "json") : send(JSON.stringify({ erreur: "Annonce introuvable ou plus disponible", id: m[1].toUpperCase() }), "json", 404);
  }
  if (path === "/api/stats.json")
    return send(JSON.stringify({ source: "My Key", misAJour: st.generatedAt, devise: "XOF", note: "Locations longue dur\xE9e : loyer mensuel. Ventes : prix total. Calcul sur les annonces avec prix, au moins 3 par ligne.", total: st.total, stats: marketData(D) }), "json");
  const body = `<h1>Page introuvable</h1><p><a href="/">Retour \xE0 l'accueil</a> \xB7 <a href="/recherche">Toutes les recherches</a></p>`;
  return send(page({ title: "Page introuvable | My Key", desc: "Page introuvable", path, body, st, robots: "noindex" }), "html", 404, 60);
}
__name(onRequest, "onRequest");
__name2(onRequest, "onRequest");
var routes = [
  {
    routePath: "/:path*",
    mountPath: "/",
    method: "",
    middlewares: [],
    modules: [onRequest]
  }
];
function lexer(str) {
  var tokens = [];
  var i = 0;
  while (i < str.length) {
    var char = str[i];
    if (char === "*" || char === "+" || char === "?") {
      tokens.push({ type: "MODIFIER", index: i, value: str[i++] });
      continue;
    }
    if (char === "\\") {
      tokens.push({ type: "ESCAPED_CHAR", index: i++, value: str[i++] });
      continue;
    }
    if (char === "{") {
      tokens.push({ type: "OPEN", index: i, value: str[i++] });
      continue;
    }
    if (char === "}") {
      tokens.push({ type: "CLOSE", index: i, value: str[i++] });
      continue;
    }
    if (char === ":") {
      var name = "";
      var j = i + 1;
      while (j < str.length) {
        var code = str.charCodeAt(j);
        if (
          // `0-9`
          code >= 48 && code <= 57 || // `A-Z`
          code >= 65 && code <= 90 || // `a-z`
          code >= 97 && code <= 122 || // `_`
          code === 95
        ) {
          name += str[j++];
          continue;
        }
        break;
      }
      if (!name)
        throw new TypeError("Missing parameter name at ".concat(i));
      tokens.push({ type: "NAME", index: i, value: name });
      i = j;
      continue;
    }
    if (char === "(") {
      var count = 1;
      var pattern = "";
      var j = i + 1;
      if (str[j] === "?") {
        throw new TypeError('Pattern cannot start with "?" at '.concat(j));
      }
      while (j < str.length) {
        if (str[j] === "\\") {
          pattern += str[j++] + str[j++];
          continue;
        }
        if (str[j] === ")") {
          count--;
          if (count === 0) {
            j++;
            break;
          }
        } else if (str[j] === "(") {
          count++;
          if (str[j + 1] !== "?") {
            throw new TypeError("Capturing groups are not allowed at ".concat(j));
          }
        }
        pattern += str[j++];
      }
      if (count)
        throw new TypeError("Unbalanced pattern at ".concat(i));
      if (!pattern)
        throw new TypeError("Missing pattern at ".concat(i));
      tokens.push({ type: "PATTERN", index: i, value: pattern });
      i = j;
      continue;
    }
    tokens.push({ type: "CHAR", index: i, value: str[i++] });
  }
  tokens.push({ type: "END", index: i, value: "" });
  return tokens;
}
__name(lexer, "lexer");
__name2(lexer, "lexer");
function parse(str, options) {
  if (options === void 0) {
    options = {};
  }
  var tokens = lexer(str);
  var _a = options.prefixes, prefixes = _a === void 0 ? "./" : _a, _b = options.delimiter, delimiter = _b === void 0 ? "/#?" : _b;
  var result = [];
  var key = 0;
  var i = 0;
  var path = "";
  var tryConsume = /* @__PURE__ */ __name2(function(type) {
    if (i < tokens.length && tokens[i].type === type)
      return tokens[i++].value;
  }, "tryConsume");
  var mustConsume = /* @__PURE__ */ __name2(function(type) {
    var value2 = tryConsume(type);
    if (value2 !== void 0)
      return value2;
    var _a2 = tokens[i], nextType = _a2.type, index2 = _a2.index;
    throw new TypeError("Unexpected ".concat(nextType, " at ").concat(index2, ", expected ").concat(type));
  }, "mustConsume");
  var consumeText = /* @__PURE__ */ __name2(function() {
    var result2 = "";
    var value2;
    while (value2 = tryConsume("CHAR") || tryConsume("ESCAPED_CHAR")) {
      result2 += value2;
    }
    return result2;
  }, "consumeText");
  var isSafe = /* @__PURE__ */ __name2(function(value2) {
    for (var _i = 0, delimiter_1 = delimiter; _i < delimiter_1.length; _i++) {
      var char2 = delimiter_1[_i];
      if (value2.indexOf(char2) > -1)
        return true;
    }
    return false;
  }, "isSafe");
  var safePattern = /* @__PURE__ */ __name2(function(prefix2) {
    var prev = result[result.length - 1];
    var prevText = prefix2 || (prev && typeof prev === "string" ? prev : "");
    if (prev && !prevText) {
      throw new TypeError('Must have text between two parameters, missing text after "'.concat(prev.name, '"'));
    }
    if (!prevText || isSafe(prevText))
      return "[^".concat(escapeString(delimiter), "]+?");
    return "(?:(?!".concat(escapeString(prevText), ")[^").concat(escapeString(delimiter), "])+?");
  }, "safePattern");
  while (i < tokens.length) {
    var char = tryConsume("CHAR");
    var name = tryConsume("NAME");
    var pattern = tryConsume("PATTERN");
    if (name || pattern) {
      var prefix = char || "";
      if (prefixes.indexOf(prefix) === -1) {
        path += prefix;
        prefix = "";
      }
      if (path) {
        result.push(path);
        path = "";
      }
      result.push({
        name: name || key++,
        prefix,
        suffix: "",
        pattern: pattern || safePattern(prefix),
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    var value = char || tryConsume("ESCAPED_CHAR");
    if (value) {
      path += value;
      continue;
    }
    if (path) {
      result.push(path);
      path = "";
    }
    var open = tryConsume("OPEN");
    if (open) {
      var prefix = consumeText();
      var name_1 = tryConsume("NAME") || "";
      var pattern_1 = tryConsume("PATTERN") || "";
      var suffix = consumeText();
      mustConsume("CLOSE");
      result.push({
        name: name_1 || (pattern_1 ? key++ : ""),
        pattern: name_1 && !pattern_1 ? safePattern(prefix) : pattern_1,
        prefix,
        suffix,
        modifier: tryConsume("MODIFIER") || ""
      });
      continue;
    }
    mustConsume("END");
  }
  return result;
}
__name(parse, "parse");
__name2(parse, "parse");
function match(str, options) {
  var keys = [];
  var re = pathToRegexp(str, keys, options);
  return regexpToFunction(re, keys, options);
}
__name(match, "match");
__name2(match, "match");
function regexpToFunction(re, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.decode, decode = _a === void 0 ? function(x) {
    return x;
  } : _a;
  return function(pathname) {
    var m = re.exec(pathname);
    if (!m)
      return false;
    var path = m[0], index2 = m.index;
    var params = /* @__PURE__ */ Object.create(null);
    var _loop_1 = /* @__PURE__ */ __name2(function(i2) {
      if (m[i2] === void 0)
        return "continue";
      var key = keys[i2 - 1];
      if (key.modifier === "*" || key.modifier === "+") {
        params[key.name] = m[i2].split(key.prefix + key.suffix).map(function(value) {
          return decode(value, key);
        });
      } else {
        params[key.name] = decode(m[i2], key);
      }
    }, "_loop_1");
    for (var i = 1; i < m.length; i++) {
      _loop_1(i);
    }
    return { path, index: index2, params };
  };
}
__name(regexpToFunction, "regexpToFunction");
__name2(regexpToFunction, "regexpToFunction");
function escapeString(str) {
  return str.replace(/([.+*?=^!:${}()[\]|/\\])/g, "\\$1");
}
__name(escapeString, "escapeString");
__name2(escapeString, "escapeString");
function flags(options) {
  return options && options.sensitive ? "" : "i";
}
__name(flags, "flags");
__name2(flags, "flags");
function regexpToRegexp(path, keys) {
  if (!keys)
    return path;
  var groupsRegex = /\((?:\?<(.*?)>)?(?!\?)/g;
  var index2 = 0;
  var execResult = groupsRegex.exec(path.source);
  while (execResult) {
    keys.push({
      // Use parenthesized substring match if available, index otherwise
      name: execResult[1] || index2++,
      prefix: "",
      suffix: "",
      modifier: "",
      pattern: ""
    });
    execResult = groupsRegex.exec(path.source);
  }
  return path;
}
__name(regexpToRegexp, "regexpToRegexp");
__name2(regexpToRegexp, "regexpToRegexp");
function arrayToRegexp(paths, keys, options) {
  var parts = paths.map(function(path) {
    return pathToRegexp(path, keys, options).source;
  });
  return new RegExp("(?:".concat(parts.join("|"), ")"), flags(options));
}
__name(arrayToRegexp, "arrayToRegexp");
__name2(arrayToRegexp, "arrayToRegexp");
function stringToRegexp(path, keys, options) {
  return tokensToRegexp(parse(path, options), keys, options);
}
__name(stringToRegexp, "stringToRegexp");
__name2(stringToRegexp, "stringToRegexp");
function tokensToRegexp(tokens, keys, options) {
  if (options === void 0) {
    options = {};
  }
  var _a = options.strict, strict = _a === void 0 ? false : _a, _b = options.start, start = _b === void 0 ? true : _b, _c = options.end, end = _c === void 0 ? true : _c, _d = options.encode, encode = _d === void 0 ? function(x) {
    return x;
  } : _d, _e = options.delimiter, delimiter = _e === void 0 ? "/#?" : _e, _f = options.endsWith, endsWith = _f === void 0 ? "" : _f;
  var endsWithRe = "[".concat(escapeString(endsWith), "]|$");
  var delimiterRe = "[".concat(escapeString(delimiter), "]");
  var route = start ? "^" : "";
  for (var _i = 0, tokens_1 = tokens; _i < tokens_1.length; _i++) {
    var token = tokens_1[_i];
    if (typeof token === "string") {
      route += escapeString(encode(token));
    } else {
      var prefix = escapeString(encode(token.prefix));
      var suffix = escapeString(encode(token.suffix));
      if (token.pattern) {
        if (keys)
          keys.push(token);
        if (prefix || suffix) {
          if (token.modifier === "+" || token.modifier === "*") {
            var mod = token.modifier === "*" ? "?" : "";
            route += "(?:".concat(prefix, "((?:").concat(token.pattern, ")(?:").concat(suffix).concat(prefix, "(?:").concat(token.pattern, "))*)").concat(suffix, ")").concat(mod);
          } else {
            route += "(?:".concat(prefix, "(").concat(token.pattern, ")").concat(suffix, ")").concat(token.modifier);
          }
        } else {
          if (token.modifier === "+" || token.modifier === "*") {
            throw new TypeError('Can not repeat "'.concat(token.name, '" without a prefix and suffix'));
          }
          route += "(".concat(token.pattern, ")").concat(token.modifier);
        }
      } else {
        route += "(?:".concat(prefix).concat(suffix, ")").concat(token.modifier);
      }
    }
  }
  if (end) {
    if (!strict)
      route += "".concat(delimiterRe, "?");
    route += !options.endsWith ? "$" : "(?=".concat(endsWithRe, ")");
  } else {
    var endToken = tokens[tokens.length - 1];
    var isEndDelimited = typeof endToken === "string" ? delimiterRe.indexOf(endToken[endToken.length - 1]) > -1 : endToken === void 0;
    if (!strict) {
      route += "(?:".concat(delimiterRe, "(?=").concat(endsWithRe, "))?");
    }
    if (!isEndDelimited) {
      route += "(?=".concat(delimiterRe, "|").concat(endsWithRe, ")");
    }
  }
  return new RegExp(route, flags(options));
}
__name(tokensToRegexp, "tokensToRegexp");
__name2(tokensToRegexp, "tokensToRegexp");
function pathToRegexp(path, keys, options) {
  if (path instanceof RegExp)
    return regexpToRegexp(path, keys);
  if (Array.isArray(path))
    return arrayToRegexp(path, keys, options);
  return stringToRegexp(path, keys, options);
}
__name(pathToRegexp, "pathToRegexp");
__name2(pathToRegexp, "pathToRegexp");
var escapeRegex = /[.+?^${}()|[\]\\]/g;
function* executeRequest(request) {
  const requestPath = new URL(request.url).pathname;
  for (const route of [...routes].reverse()) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath);
    const mountMatchResult = mountMatcher(requestPath);
    if (matchResult && mountMatchResult) {
      for (const handler of route.middlewares.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path: mountMatchResult.path
        };
      }
    }
  }
  for (const route of routes) {
    if (route.method && route.method !== request.method) {
      continue;
    }
    const routeMatcher = match(route.routePath.replace(escapeRegex, "\\$&"), {
      end: true
    });
    const mountMatcher = match(route.mountPath.replace(escapeRegex, "\\$&"), {
      end: false
    });
    const matchResult = routeMatcher(requestPath);
    const mountMatchResult = mountMatcher(requestPath);
    if (matchResult && mountMatchResult && route.modules.length) {
      for (const handler of route.modules.flat()) {
        yield {
          handler,
          params: matchResult.params,
          path: matchResult.path
        };
      }
      break;
    }
  }
}
__name(executeRequest, "executeRequest");
__name2(executeRequest, "executeRequest");
var pages_template_worker_default = {
  async fetch(originalRequest, env, workerContext) {
    let request = originalRequest;
    const handlerIterator = executeRequest(request);
    let data = {};
    let isFailOpen = false;
    const next = /* @__PURE__ */ __name2(async (input, init) => {
      if (input !== void 0) {
        let url = input;
        if (typeof input === "string") {
          url = new URL(input, request.url).toString();
        }
        request = new Request(url, init);
      }
      const result = handlerIterator.next();
      if (result.done === false) {
        const { handler, params, path } = result.value;
        const context = {
          request: new Request(request.clone()),
          functionPath: path,
          next,
          params,
          get data() {
            return data;
          },
          set data(value) {
            if (typeof value !== "object" || value === null) {
              throw new Error("context.data must be an object");
            }
            data = value;
          },
          env,
          waitUntil: workerContext.waitUntil.bind(workerContext),
          passThroughOnException: () => {
            isFailOpen = true;
          }
        };
        const response = await handler(context);
        if (!(response instanceof Response)) {
          throw new Error("Your Pages function should return a Response");
        }
        return cloneResponse(response);
      } else if ("ASSETS") {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      } else {
        const response = await fetch(request);
        return cloneResponse(response);
      }
    }, "next");
    try {
      return await next();
    } catch (error) {
      if (isFailOpen) {
        const response = await env["ASSETS"].fetch(request);
        return cloneResponse(response);
      }
      throw error;
    }
  }
};
var cloneResponse = /* @__PURE__ */ __name2((response) => (
  // https://fetch.spec.whatwg.org/#null-body-status
  new Response(
    [101, 204, 205, 304].includes(response.status) ? null : response.body,
    response
  )
), "cloneResponse");
var drainBody = /* @__PURE__ */ __name2(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
__name2(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name2(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    return Response.json(error, {
      status: 500,
      headers: { "MF-Experimental-Error-Stack": "true" }
    });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = pages_template_worker_default;
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
__name2(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
__name2(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");
__name2(__facade_invoke__, "__facade_invoke__");
var __Facade_ScheduledController__ = /* @__PURE__ */ __name(class {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof __Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
}, "__Facade_ScheduledController__");
__name2(__Facade_ScheduledController__, "__Facade_ScheduledController__");
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name2(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name2(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
__name2(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = (request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    };
    #dispatcher = (type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    };
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
__name2(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;

// ../../../../root/.npm/_npx/0eedb5afd4158ff3/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody2 = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default2 = drainBody2;

// ../../../../root/.npm/_npx/0eedb5afd4158ff3/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError2(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError2(e.cause)
  };
}
__name(reduceError2, "reduceError");
var jsonError2 = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError2(e);
    return Response.json(error, {
      status: 500,
      headers: { "MF-Experimental-Error-Stack": "true" }
    });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default2 = jsonError2;

// .wrangler/tmp/bundle-XUs9RH/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__2 = [
  middleware_ensure_req_body_drained_default2,
  middleware_miniflare3_json_error_default2
];
var middleware_insertion_facade_default2 = middleware_loader_entry_default;

// ../../../../root/.npm/_npx/0eedb5afd4158ff3/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__2 = [];
function __facade_register__2(...args) {
  __facade_middleware__2.push(...args.flat());
}
__name(__facade_register__2, "__facade_register__");
function __facade_invokeChain__2(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__2(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__2, "__facade_invokeChain__");
function __facade_invoke__2(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__2(request, env, ctx, dispatch, [
    ...__facade_middleware__2,
    finalMiddleware
  ]);
}
__name(__facade_invoke__2, "__facade_invoke__");

// .wrangler/tmp/bundle-XUs9RH/middleware-loader.entry.ts
var __Facade_ScheduledController__2 = class {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof __Facade_ScheduledController__2)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
__name(__Facade_ScheduledController__2, "__Facade_ScheduledController__");
function wrapExportedHandler2(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__2 === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__2.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__2) {
    __facade_register__2(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__2(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__2(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler2, "wrapExportedHandler");
function wrapWorkerEntrypoint2(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__2 === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__2.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__2) {
    __facade_register__2(middleware);
  }
  return class extends klass {
    #fetchDispatcher = (request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    };
    #dispatcher = (type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__2(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    };
    fetch(request) {
      return __facade_invoke__2(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint2, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY2;
if (typeof middleware_insertion_facade_default2 === "object") {
  WRAPPED_ENTRY2 = wrapExportedHandler2(middleware_insertion_facade_default2);
} else if (typeof middleware_insertion_facade_default2 === "function") {
  WRAPPED_ENTRY2 = wrapWorkerEntrypoint2(middleware_insertion_facade_default2);
}
var middleware_loader_entry_default2 = WRAPPED_ENTRY2;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__2 as __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default2 as default
};
//# sourceMappingURL=functionsWorker-0.6685995130534335.js.map
