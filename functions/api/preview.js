// My Key AI — aperçu d'un lien (image, titre, description) sans API externe, sans clé ni jeton.
// Cloudflare Pages Function du projet « my-key-ai » : GET https://my-key-ai.pages.dev/api/preview?url=https://…
// Réponse : { title, description, image, site, url }. En cas d'échec (page bloquée, pas d'image, délai dépassé) : image = null, jamais d'erreur 500.
// Résultat gardé 24 h en cache par URL (cache Cloudflare). Seules des pages publiques http(s) sont lues ; adresses locales / privées refusées.

const TTL = 24 * 3600;           // 24 heures
const TIMEOUT_MS = 5000;         // 5 secondes
const MAX_BYTES = 600 * 1024;    // on ne lit que le début de la page (les balises meta sont dans <head>)
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" };

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: { ...CORS, "access-control-max-age": "86400" } });
}

export async function onRequestGet({ request, waitUntil }) {
  const target = checkUrl(new URL(request.url).searchParams.get("url"));
  if (!target) return json({ title: null, description: null, image: null, site: null, url: null, error: "url" }, 400, 300);

  const cache = typeof caches !== "undefined" ? caches.default : null;
  const key = new Request("https://preview.mykeyai.internal/v5?u=" + encodeURIComponent(target.href));
  if (cache) {
    const hit = await cache.match(key).catch(() => null);
    if (hit) return withCors(hit);
  }
  const data = await preview(target);
  const resp = json(data, 200, data.image || data.embed || data.prive ? TTL : 6 * 3600); // un échec est retenté plus tôt (6 h)
  if (cache) {
    const p = cache.put(key, resp.clone()).catch(() => {});
    if (waitUntil) waitUntil(p); else await p;
  }
  return resp;
}

// ---------- Lecture de la page ----------
export async function preview(target) {
  const out = { title: null, description: null, image: null, site: siteName(target), url: target.href };
  if (FB.test(target.hostname)) { // Facebook : on vérifie si la publication accepte le lecteur intégré officiel (publique)
    const fb = await facebookEmbed(target);
    return { ...out, site: "facebook.com", ...fb };
  }
  if (/(^|\.)tiktok\.com$/i.test(target.hostname)) { // TikTok : son service oEmbed public officiel (sans clé) donne la miniature
    const t = await tiktokOembed(target);
    if (t) return { ...out, ...t };
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let res;
    try {
      res = await fetch(target.href, {
        redirect: "follow", signal: ctrl.signal,
        headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8", "accept-language": "fr-FR,fr;q=0.9,en;q=0.8" },
      });
      if (!res.ok) return out;
      const type = res.headers.get("content-type") || "";
      if (type && !/html|xml/i.test(type)) {
        if (/^image\//i.test(type)) out.image = res.url || target.href; // le lien est déjà une image
        return out;
      }
      const html = await readHead(res, ctrl);
      const base = new URL(res.url || target.href);
      out.url = base.href;
      out.site = meta(html, "og:site_name") || siteName(base);
      out.title = clean(meta(html, "og:title") || meta(html, "twitter:title") || tagText(html, "title"));
      out.description = clean(meta(html, "og:description") || meta(html, "twitter:description") || meta(html, "description"));
      const img = meta(html, "og:image") || meta(html, "og:image:url") || meta(html, "og:image:secure_url")
        || meta(html, "twitter:image") || meta(html, "twitter:image:src") || linkHref(html, "image_src");
      out.image = absolute(img, base);
      if (isBlocked(base, out)) { out.image = null; out.title = null; out.description = null; }
    } finally { clearTimeout(timer); }
  } catch { /* délai dépassé, page refusée, réseau : image = null */ }
  return out;
}

// ---------- Facebook : lecteur intégré officiel (plugins/post.php, plugins/video.php) ----------
// Facebook n'accepte d'afficher dans un autre site que les publications PUBLIQUES (pas les groupes ni les publications privées).
// On interroge le lecteur officiel comme le ferait le navigateur du client : s'il répond normalement et autorise l'affichage
// dans un autre site, on renvoie son adresse (embed) ; sinon embed = null et l'appli montre l'affiche My Key.
const FB = /(^|\.)(facebook\.com|fb\.com|fb\.watch)$/i;
const FB_REFUS = /no longer available|isn.t available|n.est plus disponible|n.est pas disponible|contenu (n.est|non) disponible|content isn.t available|id="login_form"/i;
const FB_DEADLINE_MS = 7000; // l'appli attend 12 s : on répond toujours avant

async function fbFetch(url, end) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(500, Math.min(TIMEOUT_MS, end - Date.now())));
  try {
    return await fetch(url, { redirect: "manual", signal: ctrl.signal,
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8", "accept-language": "fr-FR,fr;q=0.9,en;q=0.8" } });
  } finally { clearTimeout(timer); }
}

// Réponse : { embed, href, prive }.
//  prive = true seulement si c'est SÛR (message « plus disponible », lecteur interdit) → l'appli montre l'affiche My Key.
//  Sinon (Facebook lent, réponse différente pour un serveur…), prive = false : c'est le téléphone du client qui essaie le lecteur
//  officiel et ne l'affiche que si Facebook le rend vraiment. Ainsi aucune publication publique n'est écartée à tort.
export async function facebookEmbed(target) {
  const end = Date.now() + FB_DEADLINE_MS;
  const res = { embed: null, href: target.href, prive: false };
  try {
    // 1. Lien de partage (/share/…, fb.watch) : on suit la redirection vers l'adresse réelle de la publication.
    let u = new URL(target.href);
    for (let i = 0; i < 3 && (/\/share\//i.test(u.pathname) || /fb\.watch$/i.test(u.hostname)); i++) {
      if (Date.now() > end) return res;
      const r = await fbFetch(u.href, end);
      const loc = r.headers.get("location");
      try { await r.body?.cancel(); } catch {}
      if (!loc) break;
      const n = new URL(loc, u);
      if (!FB.test(n.hostname) || /\/login|checkpoint/i.test(n.pathname)) return res; // connexion demandée au serveur : on laisse le téléphone essayer
      u = n;
      res.href = u.href;
    }
    // Groupes : pas écartés d'office (un groupe PUBLIC peut s'afficher) ; le lecteur officiel décide, comme pour le reste.
    // 2. Lecteur officiel : vidéo / reel ou publication.
    const video = /\/(reel|reels|videos|watch)\b|\/share\/(v|r)\//i.test(u.pathname) || /fb\.watch$/i.test(target.hostname);
    const href = encodeURIComponent(u.href);
    const src = video
      ? `https://www.facebook.com/plugins/video.php?href=${href}&show_text=false&width=350&height=438`
      : `https://www.facebook.com/plugins/post.php?href=${href}&show_text=false&width=350`;
    // 3. Le lecteur doit répondre 200, autoriser l'affichage dans un autre site et ne pas afficher d'erreur.
    if (Date.now() > end) return res;
    const r = await fbFetch(src, end);
    if (r.status !== 200) { try { await r.body?.cancel(); } catch {} return res; }
    const xfo = (r.headers.get("x-frame-options") || "").toLowerCase();
    const csp = (r.headers.get("content-security-policy") || "").toLowerCase();
    const fa = csp.match(/frame-ancestors([^;]*)/);
    if (/deny|sameorigin/.test(xfo) || (fa && !/\*|https:/.test(fa[1]))) { try { await r.body?.cancel(); } catch {} return { ...res, prive: true }; }
    const html = await r.text();
    // « Publication plus disponible » : seulement si le lecteur n'affiche AUCUN contenu (photo ou vidéo de la publication).
    // Le texte d'une annonce (« prix sur demande », « n'est pas disponible le dimanche »…) ou les textes internes de Facebook
    // ne suffisent plus à classer une publication comme privée.
    const page = html.slice(0, 400000);
    const contenu = /scontent[\w.-]*\.fbcdn\.net|video[\w.-]*\.fbcdn\.net|"playable_url|userContent|data-ft=/i.test(page);
    if (FB_REFUS.test(page) && !contenu) return { ...res, prive: true };
    if (html.length < 300) return res;
    return { ...res, embed: src };
  } catch { return res; }
}

async function tiktokOembed(target) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch("https://www.tiktok.com/oembed?url=" + encodeURIComponent(target.href), { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!r.ok) return null;
    const d = await r.json();
    const image = absolute(d.thumbnail_url, target);
    return image ? { image, title: clean(d.title), site: "tiktok.com", description: clean(d.author_name) } : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

async function readHead(res, ctrl) {
  if (!res.body) return (await res.text()).slice(0, MAX_BYTES);
  const reader = res.body.getReader();
  const dec = new TextDecoder("utf-8");
  let html = "", size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    html += dec.decode(value, { stream: true });
    if (/<\/head>/i.test(html)) break;
  }
  try { await reader.cancel(); } catch {}
  try { ctrl.abort(); } catch {}
  return html;
}

// ---------- Analyse du HTML (sans bibliothèque) ----------
function attrs(tag) {
  const o = {};
  for (const m of tag.matchAll(/([a-zA-Z_:.-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) o[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? "";
  return o;
}
function meta(html, name) {
  const want = name.toLowerCase();
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const k = (a.property || a.name || a.itemprop || "").toLowerCase();
    if (k === want && a.content) return decode(a.content.trim());
  }
  return null;
}
function linkHref(html, rel) {
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    if ((a.rel || "").toLowerCase().split(/\s+/).includes(rel) && a.href) return decode(a.href.trim());
  }
  return null;
}
function tagText(html, tag) {
  const m = html.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? decode(m[1]) : null;
}
function decode(s) {
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}
const clean = (s) => (s ? String(s).replace(/\s+/g, " ").trim().slice(0, 300) || null : null);
function absolute(u, base) {
  if (!u) return null;
  try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; }
}
const siteName = (u) => u.hostname.replace(/^(www|m|mobile|web)\./i, "");

// Page de connexion / blocage (Facebook, Instagram…) : son image est le logo du site, pas le bien.
function isBlocked(base, out) {
  const host = base.hostname;
  if (/(^|\.)(facebook|instagram)\.com$/i.test(host)) {
    if (/\/login|checkpoint|\/accounts\//i.test(base.pathname)) return true;
    if (!out.title || /^(facebook|instagram|log in|se connecter|connexion)/i.test(out.title)) return true;
    if (out.image && /static\.xx\.fbcdn\.net\/rsrc|\/rsrc\.php|instagram\.com\/static/i.test(out.image)) return true;
  }
  return false;
}

// ---------- Sécurité ----------
export function checkUrl(raw) {
  if (!raw || raw.length > 2000) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  if (u.port && !["80", "443"].includes(u.port)) return null;
  const h = u.hostname.toLowerCase();
  if (!h.includes(".") || h.endsWith(".local") || h.endsWith(".internal") || h === "localhost" || h.endsWith(".localhost")) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(":") || h.startsWith("[")) return null; // pas d'adresse IP directe
  return u;
}

function json(data, status, maxAge) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${maxAge}`, ...CORS },
  });
}
function withCors(resp) {
  const r = new Response(resp.body, resp);
  for (const [k, v] of Object.entries(CORS)) r.headers.set(k, v);
  return r;
}
