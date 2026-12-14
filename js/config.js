// Configuration de My Key AI.
export const CONFIG = {
  appName: "My Key AI",
  // Adresse du chat IA (workflow n8n « My Key AI – Chat »).
  // Le workflow lit le Google Sheet « Agent Immobilier IA – Base des biens Abidjan » de façon privée
  // et fait répondre Gemini. Le Sheet n'a pas besoin d'être public.
  chatUrl: "https://appn8ncloud81.app.n8n.cloud/webhook/mykey-chat",
  // Relais Google Apps Script (projet « My Key AI relais » du compte Google du propriétaire) :
  // utilisé en premier, car certains wifi bloquent l'adresse n8n. Mettre "" pour le désactiver.
  relayUrl: "https://script.google.com/macros/s/AKfycbz9TeofKXC5du9H6vmFUWOsttXzqhUtFKgXgVJvGFT3Eq4ZrBAVqQWzhLAQRZefwRTv/exec",
  chatTimeoutMs: 60000,
  // Aperçu des liens d'annonces (image, titre) sans clé : Cloudflare Pages Function functions/api/preview.js du projet my-key-ai.
  // Adresse complète pour que l'appli hébergée sur GitHub Pages l'utilise aussi. Mettre "" pour le désactiver.
  // Rangée « Nouveautés » de l'écran d'accueil : derniers biens, lus par le relais (GET ?action=nouveautes, sans IA).
  newsCount: 12,
  previewUrl: "https://my-key-ai.pages.dev/api/preview",
  currency: "FCFA",
  speechLang: "fr-FR",
};
