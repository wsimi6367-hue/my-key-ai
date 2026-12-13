# My Key — site public pour les IA

Site public des annonces de My Key, pensé d'abord pour être lu par les IA (ChatGPT, Gemini, Claude, Perplexity…) et par les moteurs de recherche.
Il est différent de l'appli My Key AI.

## Fonctionnement
1. **Google Apps Script `relais/Publication.gs`** (depuis le 13/12/2026 ; avant : n8n « My Key – Publication », id `be49AiKIh0Kx0Mbn`) tourne toutes les heures. Il lit l'onglet Biens du Sheet et garde seulement :
   - les biens « Disponible » ;
   - publiés il y a 60 jours au plus ;
   - avec un ID BIEN-… unique, sans doublon (même lien, même titre et même prix).

   Il retire les téléphones, les e-mails, les liens, les photos et le nom de l'annonceur, puis écrit le fichier Drive public
   « My Key - annonces publiques (Apps Script).json » (`1HXHa5R1fV-FMleuaswtJJYJ3RFihzs6q`, lecture pour tous). Si moins de 50 biens sont trouvés, il s'arrête et le fichier précédent reste en ligne.
2. **Cloudflare Pages**, avec le dossier racine `mykey-site` et le dossier de sortie `public`. La fonction `functions/[[path]].js` affiche toutes les pages côté serveur.
   Ces pages sont en HTML simple, lisibles sans JavaScript. La fonction relit le fichier Drive au plus toutes les 10 minutes, et garde l'ancienne version si Drive ne répond pas.

## Pages
- `/` : présentation, les nouveautés et les recherches fréquentes.
- `/biens`, `/biens/BIEN-1234` : une fiche par bien (étiquettes schema.org RealEstateListing). Le bouton « Obtenir le contact » ouvre My Key AI (`?bien=`).
- `/recherche`, `/recherche/{type}-{a-louer|a-vendre|location-courte-duree}[/{lieu}]` : les annonces, les prix du marché et une FAQ (ItemList et FAQPage).
- `/marche` : les prix médians par recherche (Dataset).
- `/nouveautes` : les annonces des dernières 24 h.
- `/pour-les-ia`, `/llms-full.txt` : mode d'emploi complet pour les IA (même contenu, page et texte brut).
- `/a-propos` : qui nous sommes, comment les annonces sont vérifiées, comment retirer une annonce.
- `/llms.txt`, `/robots.txt` (robots des IA autorisés), `/sitemap.xml`.
- `/api/annonces.json` : flux filtrable avec commune, zone, ville, type, transaction, prixMin, prixMax, pieces, meuble, depuis, q, limit et offset.
- `/api/annonces/BIEN-1234.json` et `/api/stats.json`.

## Tester en local
```
npx wrangler@3 pages dev public --binding DATA_URL=http://127.0.0.1:8011/data.json
```
(Il faut servir un `data.json` au même format que le fichier Drive.)

## En ligne et signalement
- Adresse : https://my-key-7s8.pages.dev (projet Cloudflare Pages « my-key »).
- IndexNow : `/64f37f38ebd1828c4b61dd14aeca126b.txt`. Le workflow n8n envoie les fiches nouvelles ou retirées après chaque publication (nœuds « IndexNow List », « Notify IndexNow », « Confirm IndexNow »).
