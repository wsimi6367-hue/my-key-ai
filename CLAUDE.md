# My Key AI — notes pour Claude Code

## Le produit
Assistant IA immobilier pour Abidjan (Côte d'Ivoire). Un client demande un bien à louer ou à acheter
(par écrit ou à la voix). L'assistant cherche dans une base Google Sheet et lui renvoie les biens
disponibles qui correspondent, avec photo, prix, lien de l'annonce et contact de l'annonceur.

Ce n'est pas un logiciel de gestion immobilière. Des agents humains remplissent la base à la main
(annonces trouvées sur Facebook, Marketplace, WhatsApp, sites…). L'IA ne fait que lire et proposer.

Langue de l'interface et des réponses : français. Devise : FCFA (XOF).

## État actuel
- `index.html` + `css/styles.css` + `js/*.js` : application web (PWA installable), sans framework ni build.
  Lancer avec un serveur statique : `python3 -m http.server 8000`, puis ouvrir http://localhost:8000.
- Hébergement : GitHub Pages (`https://wsimi6367-hue.github.io/my-key-ai/`) et Cloudflare Pages, projet `my-key-ai`
  (`https://my-key-ai.pages.dev`, compte Cloudflare du propriétaire, accès GitHub limité au seul dépôt my-key-ai) :
  chaque push sur `main` est publié sur les deux, sans étape de build. Le vrai nom de domaine sera relié à ce projet Cloudflare.
- 3 écrans, routés par le hash : `#assistant` (chat), `#recherche` (formulaire), `#vocal` (Web Speech API, fr-FR).
- **n8n ARRÊTÉ depuis le 01/12/2026** (fin de l'essai gratuit ; « No instance here » le 12/12). Décision du propriétaire (12/12) : le chat tourne
  dans Google Apps Script (EN LIGNE depuis le 13/12/2026, version 2 du déploiement, même adresse `CONFIG.relayUrl`, testé dans l'appli ; manifeste `relais/appsscript.json`) (`relais/Code.gs`, même code que le workflow n8n, Gemini appelé directement, clé `GEMINI_API_KEY` dans les propriétés du script) ;
  **revenir sur n8n plus tard s'il y a beaucoup d'utilisateurs** (propriété `MODE` = `n8n` dans le projet Apps Script). Sauvegarde complète des six
  workflows dans `n8n-sauvegarde/` (jetons retirés). Gardien porté en Apps Script et EN SERVICE depuis le 13/12/2026 12h14 (`relais/Gardien.gs`, même projet, même logique que n8n, déclencheur toutes les heures via `installerGardien()`, essai à blanc `essaiGardien()`).
  Publication du site My Key portée en Apps Script et EN SERVICE depuis le 13/12/2026 17h09 (`relais/Publication.gs`, toutes les heures via `installerPublication()`, essai `essaiPublication()`) :
  nouveau fichier Drive public « My Key - annonces publiques (Apps Script).json » (`1HXHa5R1fV-FMleuaswtJJYJ3RFihzs6q`, propriétaire wsimi6367, ID gardé dans la propriété `PUB_FILE_ID`), lu par le site (`DATA_URL`) ;
  l'ancien fichier `1oFFXKYX…` (compte n8n sordikiorlaworla3) n'est plus mis à jour. IndexNow envoyé par le script (mémoire dans les propriétés `INDEXNOW_*`). Manifeste : scope `drive` ajouté.
  Veille (tâche Claude en pause depuis le 13/12), corrections et ajout de biens sont à l'arrêt tant que n8n est arrêté. Description ci-dessous = fonctionnement d'origine, toujours valable pour le code du chat.
- Le chat et la recherche passent par le workflow n8n **« My Key AI – Chat »** (id `iUXATrfSv4ckMzan`),
  webhook `POST https://appn8ncloud81.app.n8n.cloud/webhook/mykey-chat`.
  - Entrée : `{ sessionId, message, history: [{ role: "user"|"assistant", content }] }`.
  - Sortie : `{ reply, listings: Bien[], total, source: "live"|"error" }`.
  - Étapes : contrôle du message (limite 80 messages / session / jour, 3000 / jour au total) →
    lecture brute de l'onglet Biens via l'API Sheets (compte Google de n8n, lecture seule ; la ligne d'en-têtes est retrouvée où qu'elle soit) →
    relecture des colonnes Téléphone/WhatsApp (W:X) en mode formule pour récupérer un numéro affiché « #ERROR! » (numéro tapé avec « + ») →
    catalogue des biens Disponibles trié du plus récent au plus ancien (date de publication, sinon d'enregistrement, sinon position ; 10 000 max) →
    recherche par le système (« Shrink Catalog ») dans TOUTES les annonces, d'après le message (+ les 3 derniers messages du client pour ce qui manque) :
    ville, commune / zone / quartier (vocabulaire tiré des annonces), type de bien, location longue durée / courte durée / vente
    (un budget sans précision = loyer au mois, ou achat s'il dépasse 5 M ; une annonce à la nuit n'est jamais proposée pour un loyer mensuel),
    budget (« 60000F », « 60 000 », « 60k », « 60 mille », « 13M », « entre … et … », « au moins … »), pièces, chambres,
    meublé : les biens meublés ne sont proposés QUE si le client dit « meublé » ou demande une location à la nuit / au séjour (jamais mélangés aux locations au mois, demande du propriétaire),
    fautes courantes comprises (« apartement », « 03 pièces »),
    Type de bien écrit hors menu dans le Sheet reconnu (« boutique », « local commercial », « Villa duplex », « Immeuble »…),
    nombre de biens demandé (« 10 studios », « donne-moi 35 … », « tous les … » ; 6 par défaut, « encore » = 12, 50 max ; l'interface affiche toutes les fiches reçues ;
    l'historique envoyé garde les titres des 8 premiers biens et les ID des suivants, 3000 caractères par message côté n8n). Chaque annonce reçoit une étiquette : ★ CORRESPOND (tout respecté),
    ★ correspond mais prix ou détails à confirmer, lieu voisin, budget dépassé de 15 % au plus, approchant,
    commune voisine dans le budget (Bingerville ↔ Cocody, Yopougon ↔ Songon / Attécoubé…), même lieu mais jusqu'à 50 % plus cher. « encore » / « d'autres » :
    les annonces déjà montrées dans la conversation sont écartées. 120 lignes max envoyées à l'IA →
    agent IA (Gemini, modèle `gemini-3-flash-preview`) qui propose d'abord les ★ CORRESPOND jusqu'au nombre demandé (50 max), et renvoie `{ ids, reply }` →
    « Shape Reply » : garantie que les ★ CORRESPOND passent en premier jusqu'au nombre demandé (sinon il complète la liste et réécrit le message) →
    fiches complètes renvoyées à l'appli.
    Secours : si Gemini échoue (quota 429, panne), « Shape Reply » renvoie les meilleures annonces trouvées par le système avec un message d'excuse (`source: "secours"`).
    Lecture du Sheet limitée à 10 000 lignes (chat, veille, correcteur).
- Relais Google Apps Script (`relais/Code.gs`, URL dans `CONFIG.relayUrl`) : l'appli l'appelle en premier (POST `text/plain`, sans pré-vérification CORS),
  il transmet à n8n ; si le relais est injoignable, l'appli appelle n8n directement. Raison : certains wifi bloquent l'adresse `*.app.n8n.cloud`.
  Le relais renvoie `{ error: "assistant", status }` si n8n répond en erreur, `{ error: "relais" }` s'il ne joint pas n8n.
- Un `Bien` renvoyé : `id, demo, transaction, typeTx, type, categorie, standing, capacite, titre, ville, commune, zone, quartier, repere, prix, periodicite, conditions,
  surface, pieces, chambres, sdb, meuble, equipements, description, publie, contact{nom,typeAnnonceur,telephone,whatsapp,email},
  plateforme, url, image, autresImages`.
- Biens dans le chat : carrousel horizontal (`addCards` / `postCard` dans `js/app.js`, styles « Carrousel » en fin de `css/styles.css`, 13/12/2026) au-dessus du texte de l'IA :
  cartes de 260 px façon publication (modèle donné par le propriétaire) : en-tête avatar (initiales) + annonceur + plateforme (icône Facebook / Instagram / TikTok / web),
  titre sur 3 lignes, grande image carrée arrondie (carte grise domaine + titre si absente), prix + lieu, étiquette « Trouvé par My Key AI » avec le logo (`.mk-badge`, 14/12/2026 ; le logo Facebook de l'aperçu officiel n'est jamais masqué, règles Facebook) et bouton rond WhatsApp ; toucher la carte = visionneuse plein écran dans l'appli (`openViewer`, 14/12/2026 : photos du Sheet Image principale + Autres images + aperçu, glisser / flèches / clavier, compteur, bouton Retour du téléphone ferme ; publication Facebook publique sans photo enregistrée → lecteur officiel en grand ; sinon affiche My Key ; titre, prix, lieu, description, boutons WhatsApp et « Voir l'annonce ») ;
  Cartes animées sans toucher (14/12/2026, demande du propriétaire) : photos du Sheet qui défilent en fondu toutes les ~3 s avec points (`slideNext`), vidéos Facebook (`data-autoplay`, API du lecteur : muet, play / pause) et TikTok (`tiktok.com/player/v1/<id>?autoplay=1&loop=1`) qui jouent ; seules les cartes visibles à 50 % s'animent (`cardSeen`), arrêt quand la visionneuse est ouverte, l'appli en arrière-plan ou « réduire les animations » demandé.
  flèches ‹ › et défilement au doigt. Construit à partir de `listings` (aucun JSON demandé à l'IA). L'écran Recherche garde les fiches complètes (`listingCard`).
  Image : celle du Sheet ; si elle manque ou ne charge pas → aperçu du lien `GET https://my-key-ai.pages.dev/api/preview?url=…` (`CONFIG.previewUrl`,
  Cloudflare Pages Function `functions/api/preview.js`, sans clé : User-Agent Chrome, 5 s max, og:image → twitter:image → link image_src, og:title / og:description,
  image relative rendue absolue, cache Cloudflare 24 h par URL (6 h si échec), adresses locales / IP refusées, page de connexion Facebook / Instagram = image null) ;
  3 aperçus à la fois au plus ; Facebook (règle du propriétaire : publiques TOUTES affichées, privées = affiche fixe) : `/api/preview` renvoie `{embed, href, prive}` (lien /share/ suivi ; `prive: true` seulement si sûr : lecteur interdit, ou message « plus disponible » SANS aucun contenu affiché — le texte de l'annonce, « prix sur demande » compris, ne compte jamais, 15/12 ; les groupes publics sont essayés comme le reste, 14/12) ; si non privée, le téléphone charge le SDK Facebook (`fbEmbed`, `connect.facebook.net/fr_FR/sdk.js`, quand la carte approche de l'écran) ; le lecteur reste invisible et n'est montré que si Facebook l'affiche vraiment (iframe visible, hauteur ≥ 120 px et stable sur 2 mesures ; seule la hauteur du cadre « Cette publication n'est plus disponible » (~245 px, plage 215–275) est écartée, et seulement si le serveur n'a pas déjà vu le contenu (photo / vidéo fbcdn) de la publication, `fb-xfbml-state=rendered`, 20 s max), sinon retiré → affiche My Key (14/12/2026) ; Instagram : lecteur officiel `instagram.com/p/…/embed`, TikTok : miniature oEmbed officiel puis lecteur `tiktok.com/embed/v2/<id>` (14/12/2026, comme l'aperçu WhatsApp) ; publication privée (groupe fermé compris) ou lien sans aperçu → « affiche My Key » (`posterHtml` : À louer / À vendre, icône du type de bien, type · pièces, prix, lieu, « Photos sur l'annonce · domaine » ; vert = location, or = vente). `sw.js` ne met jamais `/api/` en cache.
- Rangée « Nouveautés » sur l'écran d'accueil (`#news`, `loadNews()`, 14/12/2026) : les 12 derniers biens en carrousel animé avant toute question ; lus par `GET relayUrl?action=nouveautes` (`nouveautes_()` dans `relais/Code.gs`, sans IA, cache 15 min), gardés 10 min dans `sessionStorage` ; accueil compacté (`.hero.with-news`) ; rien n'apparaît si la lecture échoue.
- Recherche de CLIENTS (25/12/2026, demande du propriétaire ; EN SERVICE depuis le 26/12/2026 : Clients.gs collé et redéployé, règles Firestore republiées, testé par le propriétaire) : « donne-moi 10 clients qui cherchent un studio à louer à Angré, budget 80 000 ».
  `relais/Clients.gs` (même projet Apps Script) : `estDemandeClients_()` reconnaît la demande (« clients / locataires / acheteurs / prospects… qui cherchent », « 5 clients… » ;
  « mon client cherche… » / « mes clients cherchent… » restent une recherche de BIENS), puis `chercherClients_()` lit le Google Sheet « client des bien immobilier »
  (`1s7Ag0wcS65namWpxoZDJkyw3yVMFAlleGvnJ_5mV75o`, premier onglet, en-têtes Date du poste · Nom · Type de bien · Quartier / Ville · Budget · Contact · Lien du poste · Texte du poste ;
  lecture seule, cache 5 min) et trie sans IA : type, pièces, lieu (référentiel `CLIENTS_GEO_` tiré de `js/geo.js` + lieux écrits par les clients ; une commune couvre ses quartiers),
  location / achat, budget (prix du bien de l'agent : budget du client ≥ 90 % du prix), du plus récent au plus ancien ; 10 par défaut, 50 max, « encore » écarte les déjà montrés.
  FONCTION PREMIUM réservée aux comptes « Agent immobilier » (décision du propriétaire, 26/12/2026) : sans compte, ou avec un compte « Client » / « Propriétaire », pas d'accès.
  Type de compte = champ `profil` (`client` | `proprietaire` | `agent`) de `users/{uid}`, choisi à l'inscription (boutons « Vous êtes ») ; comptes plus anciens : menu ☰ > Type de compte
  (`setProfil()` dans `js/auth.js`, une seule fois : `firestore.rules` interdit de le changer ensuite — règles à republier dans la console Firebase).
  L'appli envoie le jeton Firebase (`getIdToken()`, seulement pour ces demandes) ; le script vérifie le compte (`accounts:lookup`) puis lit `profil` dans Firestore (REST, avec le jeton de l'utilisateur).
  `CLIENTS_ACCES` (facultatif) : comptes autorisés EN PLUS des agents. Réponse « Voici les N clients demandés… », numéro affiché sur chaque fiche quand il est dans le Sheet.
  Réponse `{ reply, listings: [], clients: [{id, date, nom, type, lieu, budget, contact, tel, lien, texte, correspond}], total, source: "clients" }` ;
  fiches en carrousel (`addClientCards` / `clientCard` dans `js/app.js`, styles « Fiches clients » en fin de `css/styles.css`), version simple voulue par le propriétaire (26/12/2026) :
  une phrase « Cette personne cherche un studio à Angré, comme vous l'avez demandé. » (`clientPhrase`), le budget, le numéro en grand s'il existe + WhatsApp / Appeler,
  et un bouton « Voir sur Facebook / TikTok… » (`clientSource`) : lien direct si la colonne « Lien du poste » contient une adresse http, sinon recherche du groupe Facebook (« Groupe FB : … »)
  ou du profil. Le message du chat est remplacé côté appli par « Voici les N clients demandés. Contactez-les directement depuis leur fiche. »
  Essai dans l'éditeur : `essaiClients()`.
- Mémoire : la conversation et le `sessionId` sont gardés dans `localStorage` (l'appli fonctionne aussi sans).
- PWA : `manifest.webmanifest`, `sw.js` (coquille en cache, réseau d'abord, le chat n'est jamais mis en cache),
  icônes dans `icons/`. Bouton « Installer l'application » dans le menu (aide pas à pas sur iPhone).
- Lecture à voix haute des réponses (speechSynthesis) via le bouton haut-parleur : voix française choisie, texte découpé en phrases, déblocage au premier toucher sur mobile, choix gardé dans `localStorage` (`mykeyai.tts`), message de confirmation (`#toast`).
- Comptes utilisateurs (facultatifs) : Firebase Authentication (e-mail ou téléphone + mot de passe) et Firestore.
  - `js/firebase-config.js` : objet `firebaseConfig` du projet Firebase **`my-key-ai`** (forfait Spark gratuit ; connexion e-mail/mot de passe activée ;
    domaines autorisés `wsimi6367-hue.github.io` et `my-key-ai.pages.dev` ; Firestore édition Standard, règles de `firestore.rules` publiées). Si `null`, l'appli marche sans comptes.
  - `js/auth.js` : inscription, connexion, déconnexion, mot de passe oublié (comptes e-mail), conversations du compte.
    Un numéro de téléphone est converti en adresse technique `225XXXXXXXXXX@tel.mykeyai.app`.
  - Fiche Firestore `users/{uid}` : `prenom, nom, commune, identifiant, type ("email"|"tel"), createdAt, updatedAt` (ancien champ `chat` repris une fois).
  - Conversations : `users/{uid}/conversations/{convId}` = `{ title, updatedAt (ms), count, messages (JSON des 40 derniers, 50 fiches max par message, 700 ko max) }`.
    Menu ☰ > « Mes conversations » (compte connecté) : rouvrir, supprimer ; « Nouvelle conversation » en crée une nouvelle.
    À la déconnexion, la discussion en cours est effacée de l'appareil.
  - Règles de sécurité : `firestore.rules` (chacun ne lit, n'écrit et ne supprime que sa fiche et ses conversations).
  - « Supprimer mon compte » (menu ☰, compte connecté ; exigé par Google Play / App Store) : `deleteAccount(password)` dans `js/auth.js`
    redemande le mot de passe, efface les conversations, la fiche `users/{uid}` (si les règles publiées l'interdisent encore, la fiche est vidée),
    puis le compte Firebase ; l'appareil est ensuite vidé.
  - L'appli envoie `profile: { prenom, commune }` au chat n8n ; l'IA cherche d'abord dans cette commune si la demande ne précise pas de lieu.
- Lien direct vers un bien : `?bien=BIEN-1234&t=Titre` (ex. `https://my-key-ai.pages.dev/?bien=BIEN-0017`). `openBienLink()` dans `js/app.js` ouvre le chat
  avec un message déjà écrit (« Bonjour, je suis intéressé(e) par ce bien : … (BIEN-1234)… ») ; le client n'a qu'à appuyer sur Envoyer. Prévu pour le futur site public « My Key ».
  Côté n8n : « Build Catalog » garde aussi `autres` (ID, titre, statut des biens non disponibles) ; « Shrink Catalog » repère les `BIEN-…` du message,
  met le bien en premier (« ★ BIEN DEMANDÉ ») puis jusqu'à 3 biens similaires (même type, commune, location/vente, meublé, prix ±30 %) ; si le bien est loué / retiré / introuvable,
  l'IA le dit et propose des biens proches (règle 9 du prompt).
- Thème clair / sombre : bouton dans le menu, choix gardé dans `localStorage` (`mykeyai.theme`), attribut `data-theme="light"` sur `<html>` ; couleurs claires en fin de `css/styles.css`. Le logo est un masque CSS (`.logo-mark`) coloré par `--logo-color`.
- Écran d'ouverture animé (`#splash` dans `index.html`, styles en fin de `css/styles.css`) : vert vif #00ff00 + logo blanc, puis blanc + logo vert #009a44, slogan « Une solution en 1 clic ! », cercle de chargement qui tourne ; environ 4,5 s (minimum 4 s demandé), puis fondu vers l'appli (un clic le passe).

## Veille (surveillance)
- Workflow n8n **« My Key AI – Veille »** (id `WSntB0fKJzqxrTNw`), webhook `POST /webhook/mykey-veille` protégé par un jeton
  (le jeton est dans la tâche planifiée de Claude, pas dans ce dépôt). Il analyse l'onglet Biens (en-têtes, cases en erreur,
  doublons, infos manquantes, biens non vérifiés depuis 14 jours, limites) et vérifie le relais Google.
- Tâche planifiée Claude « Veille My Key AI » : tous les jours à 7h44 et 18h44 (heure d'Abidjan). Elle applique les corrections sûres (voir plus bas) et contrôle aussi
  les erreurs n8n (quota Gemini…), le déploiement GitHub Pages, les permissions du Sheet et l'absence de secrets dans le code,
  puis signale les problèmes. Aucune correction sans l'accord (OKAY) du propriétaire.

## Corrections automatiques
- Workflow n8n **« My Key AI – Corrections »** (id `bgQLIoCGWLElRmUz`), webhook `POST /webhook/mykey-corrections` protégé par un jeton
  (dans la tâche planifiée de Claude, pas dans ce dépôt). Le compte n8n est donc **Éditeur** du Sheet (accord du propriétaire, 24/11/2026).
  - `{mode:"auto", dryRun:true}` : liste les corrections sûres sans écrire ; `{mode:"auto", maxWrites:N}` : écrit (rien si plus de N).
  - Corrige seulement : Commune / Zone / Ville d'après la Localisation (onglet Quartiers), Localisation ou valeur de menu mal écrite
    (accents, tirets, ancien format « Bingerville – Bingerville – … », 1 lettre d'écart et une seule possibilité), cases vides déductibles
    (Ville, Type de location / vente, Catégorie). Écrit en RAW, uniquement les cellules concernées. Le reste est renvoyé dans `aSignaler`.
  - Type de location / vente et Catégorie hors menu (ex. « Location », « Villa ») sont remplacés par la valeur déduite (Transaction / Périodicité, Type de bien).
  - Type de bien (accord « OKAY type de bien », 28/11/2026) : « boutique », « local commercial », « magasin » → « Magasin / local commercial » ;
    « Villa duplex », « Duplex villa » → « Duplex ». « Résidence », « Townhouse » restent signalés (pas de valeur sûre).
  - Une ligne dont la Disponibilité est invalide (signe d'un décalage de colonnes) n'est jamais corrigée automatiquement : elle est signalée.
  - `{cells:[{range, old, new}], input:"RAW"|"USER_ENTERED"}` : correction précise de cellules (50 max par appel), écrite seulement si la valeur actuelle = `old`.
    USER_ENTERED pour les dates / nombres (Sheet en fr_FR), RAW pour les téléphones (sinon le « + » devient une formule #ERROR!).
- La veille l'appelle : essai à blanc → relecture → écriture → nouvel essai à blanc (doit donner 0). Jamais de suppression, ni prix,
  contact, disponibilité ou lieu deviné sans OKAY du propriétaire.

## Ajout des biens (point d'entrée unique)
- Workflow n8n **« My Key AI – Ajouter un bien »** (id `UTldi921iLmNPQk2`), webhook `POST /webhook/mykey-ajouter-bien`, protégé par un jeton
  (donné à l'IA de saisie, pas dans ce dépôt). Corps : `{ token, biens: [ { "<titre de colonne>": valeur, … } ], dryRun? }` (50 biens max).
- Il refuse un bien sans titre, sans lien http, sans Transaction ou Type de bien valides, ou dont le lien existe déjà
  (sauf `"doublonAutorise": true` pour une publication qui présente plusieurs biens).
- Il normalise les menus (majuscules, alias « Standard », « Résidentiel »…), la Localisation (Commune / Zone / Ville d'après Quartiers),
  les nombres (« 350 000 », « 13M »), les dates (ISO ou jj/mm/aaaa), protège les téléphones (« ' » devant « + »), donne l'ID (plus grand + 1)
  et ajoute TOUJOURS après la dernière ligne remplie (append INSERT_ROWS, USER_ENTERED) : il ne peut pas écraser une ligne.
- Réponse : `{ ecrit, lignes, ajoutes:[{id,titre}], refuses:[{raison}], avertissements }`.
- Incident du 25/11/2026 : l'IA de saisie, qui écrivait directement, a écrasé les lignes 2 à 22 ; restauration le 26/11 depuis une copie
  (biens d'origine remis en place, biens écrasants recopiés en fin de tableau, ID BIEN-1233 à 1253).
  Nouveaux écrasements le 26/11 15h20 et le 27/11 9h20 (lignes 2 à 16) ; réparés le 27/11 au soir (BIEN-1610…1624 recopiés en BIEN-1713…1727).

## Gardien anti-écrasement
- Workflow n8n **« My Key AI – Gardien »** (id `8jAkBKBfMlKhBQyw`), actif depuis le 27/11/2026 (accord du propriétaire) :
  toutes les 2 heures (à hh:14 ; toutes les 30 min jusqu'au 01/12/2026, réduit après « OKAY gardien 2 heures » à cause de la limite d'exécutions n8n), plus webhook `POST /webhook/mykey-gardien` protégé par un jeton (`{token, dryRun?}`, jeton hors dépôt).
- Il compare l'onglet Biens à la copie de référence « My Key AI – Gardien (copie de référence, ne pas modifier) »
  (ID `1-ktuFROd2SfG_BbY-zgMxr9TdagsEylyQMzv4sJNxH4`, partagée avec le compte n8n). Écrasement = même ligne, autre ID et autre
  titre + URL, et l'ancien bien n'existe plus nulle part. Alors : le bien écrasant est recopié en fin de tableau avec un nouvel ID,
  puis l'ancien est remis à sa place (seulement si la ligne n'a pas changé entre-temps). Plus de 60 lignes touchées → il ne fait rien et signale.
- Jamais de suppression. Une insertion ou un simple déplacement de lignes n'est pas un écrasement. Après chaque passage, la copie de
  référence est réécrite ; un onglet « Journal » de la copie garde chaque réparation.

## Site public « My Key » (pour les IA)
- Sources annoncées : Facebook, Instagram, TikTok et les sites ivoiriens (WhatsApp retiré le 30/11/2026, demande du propriétaire ; annonces TikTok prévues).
- Dossier `mykey-site/` (voir `mykey-site/README.md`). Projet Cloudflare Pages séparé (dossier racine `mykey-site`, dossier de sortie `public`, sans build),
  pages rendues par `mykey-site/functions/[[path]].js` : fiches `/biens/BIEN-…`, recherches `/recherche/…` avec prix du marché, `/marche`, `/nouveautes`,
  `/pour-les-ia` et `/llms-full.txt` (mode d'emploi complet pour les IA : apports, adresses, exemples, règles, FAQ), `/llms.txt`, `/robots.txt` (robots IA autorisés), `/sitemap.xml`, `/api/annonces.json`, `/api/stats.json`. HTML sans JavaScript, étiquettes schema.org.
- Données : workflow n8n **« My Key – Publication »** (id `be49AiKIh0Kx0Mbn`), toutes les 3 heures à hh:07 (chaque heure jusqu'au 01/12/2026 ; réduit car la limite d'exécutions du forfait n8n a été atteinte le 01/12 à 7h45) → fichier Drive public
  « My Key - annonces publiques.json » (`1oFFXKYXFvJnNjDk7uqJKlWVA9xVduWJG`). Biens Disponibles de 60 jours au plus, ID uniques, sans doublon ;
  JAMAIS de téléphone, e-mail, lien d'origine, photo ni nom d'annonceur (retirés aussi des textes). Moins de 50 biens → rien n'est publié.
- Le contact passe uniquement par My Key AI (lien direct `?bien=`).
- Pages par budget `/recherche/<type>-<transaction>[/<lieu>]/moins-de-<prix>` (du moins cher au plus cher) et bloc « Les moins chères » sur chaque recherche :
  les IA (ChatGPT n'ouvre que des liens déjà écrits) trouvent ces liens dans `llms-full.txt` et ne concluent pas à tort « rien dans ce budget ».
- En ligne : https://my-key-7s8.pages.dev (projet Cloudflare Pages « my-key », 30/11/2026 ; le vrai nom de domaine le remplacera).
- IndexNow (Bing → ChatGPT / Copilot) : clé `64f37f38ebd1828c4b61dd14aeca126b` servie à `/<clé>.txt` ; après chaque publication, n8n envoie les fiches
  nouvelles ou retirées (toutes la première fois). La liste n'est mémorisée qu'après une réponse 200/202. Changer `HOST` dans le nœud « IndexNow List » au passage au vrai domaine.

## « Booste my key site » (étapes suivantes du site My Key, à reprendre quand le propriétaire écrit « Booste my key site »)
1. Relier le vrai nom de domaine (acheté par le propriétaire, ex. mykey.ci / mykeyci.com) au projet Cloudflare « my-key », puis mettre à jour
   `HOST` dans le nœud n8n « IndexNow List », Google Search Console (nouvelle propriété + sitemap) et Bing Webmaster Tools.
2. Connecteur My Key (serveur MCP) pour Claude et ChatGPT, branché sur le flux public (sans contacts) ; demande les conditions d'utilisation.
3. GPT « My Key – Immobilier Côte d'Ivoire » dans la boutique ChatGPT, branché sur `/api/annonces.json` et `/api/stats.json`.
4. Mesure des visites venant des IA (chatgpt.com, gemini, perplexity, claude.ai) et des clics « Obtenir le contact ».
5. Confiance : badge « vérifié le… », formulaire « retirer mon annonce », agences partenaires (widget « Nos biens sur My Key »).
État au 30/11/2026 : site en ligne, Search Console validé (fichier + balise dans la fonction) et sitemap envoyé, site importé dans Bing, IndexNow en attente d'acceptation.

## « Index LLMS » (indexation pour que les IA lisent My Key ; à reprendre quand le propriétaire écrit « Index LLMS »)
- Tests du 30/11/2026 : ChatGPT lit My Key si on lui donne l'adresse de la page (il n'ouvre pas les liens qu'il construit lui-même) ;
  Gemini (non connecté) et Perplexity ne lisent que les pages déjà indexées → attendre l'indexation.
- Google Search Console : sitemap envoyé ; la page d'accueil est « Explorée, actuellement non indexée » ; quota de demandes d'indexation dépassé le 30/11.
  Demander l'indexation, une par jour selon le quota, de : / · /pour-les-ia · /marche · /nouveautes · /recherche · /recherche/studio-a-louer/cocody ·
  /recherche/appartement-a-louer/cocody · /recherche/villa-a-vendre/bingerville (rappel programmé le 01/12/2026 à 10h).
- Bing : site importé depuis Search Console ; IndexNow accepté (envoi horaire automatique).
- À suivre : Search Console → Pages (nombre indexé), Sitemaps (état) ; refaire les tests ChatGPT / Gemini (connecté) / Perplexity dans une semaine.

## Fichiers
- `js/config.js` : adresse du chat n8n, délai, langue.
- `js/api.js` : appel au chat (relais Google puis n8n direct) et messages d'erreur.
- `js/app.js` : interface, navigation, chat, fiches de biens, choix du lieu, vocal, installation.
- `js/geo.js` : référentiel Commune > Zone > Quartier (14 communes du District d'Abidjan, puis les autres villes). Doit rester identique à l'onglet « Quartiers » du Sheet.
- `js/search.js` : liste des lieux pour le sélecteur (`PLACES`, `norm`). Ses fonctions de recherche par règles ne sont plus utilisées par l'interface.
- `js/icons.js` : icônes SVG.
- `confidentialite.html` : politique de confidentialité (lien dans le menu et sous le formulaire d'inscription ; à donner à Google Play / App Store).
- `img/logo.png` : logo (maison + signature, fond transparent), utilisé comme masque CSS au-dessus du mot « my key ai » et dans l'écran d'ouverture.

## La base Google Sheet
Fichier : « les biens data base » (anciennement « Agent Immobilier IA – Base des biens Abidjan »)
ID : `10gUFQ44l1SUuitSkhM0uYSMCtsmrJbXk7lHITNVbqAY`. Onglets : Guide, Tableau de bord, Biens, Quartiers, Listes, Recherche.

Onglet `Biens`, une ligne par bien, en-têtes exacts (ligne 1) :
ID · Saisi par · Date et heure d'enregistrement · Transaction (Location|Vente) · Type de bien ·
Titre / résumé · Localisation (choisir) · Commune · Zone · Repère / adresse · Prix ·
Périodicité · Conditions (caution, avance…) · Surface (m²) · Pièces · Chambres · Salles de bain · Meublé ·
Équipements · Description · Publié par (nom) · Type d'annonceur · Téléphone · WhatsApp · Email ·
Plateforme · URL de la publication · Date et heure de publication · Image principale (URL) ·
Autres images (URL) · Disponibilité (Disponible|À vérifier|Réservé|Loué / vendu|Retiré) ·
Dernière vérification · Notes · Ville (AH) · Type de location / vente (AI : Location longue durée|Location courte durée|Vente) ·
Catégorie (AJ : Habitation|Hébergement|Commercial / professionnel|Terrain|Événementiel|Autre) · Standing (AK : Économique|Moyen standing|Haut standing|Luxe) ·
Capacité (personnes) (AL)

Colonnes AH–AL ajoutées le 24/11/2026 (sauvegarde avant changement : « SAUVEGARDE 24-11-2026 – les biens data base (avant restructuration) »).
Listes déroulantes non strictes alimentées par l'onglet Listes (colonnes J–M). Si Ville ou Type de location / vente est vide,
n8n le déduit (commune d'Abidjan → Abidjan ; Périodicité Journalier/Hebdomadaire → courte durée ; Transaction Vente → Vente).
Onglet Quartiers : colonne E « Ville » ; autres villes (Grand-Bassam, Assinie, Bonoua, Jacqueville, Dabou, Sikensi, Yamoussoukro,
Fresco, Sassandra, San-Pédro, Bouaké, Korhogo) en fin d'onglet, au format « Ville – Quartier » avec Commune = Zone = Ville.
Une seule table pour tout (pas de fichiers séparés par ville ou par type) : le filtrage se fait dans n8n.
ATTENTION : Commune (H) et Zone (I) sont des valeurs écrites, PAS des formules : elles ne suivent pas la Localisation toute seule.
Les valeurs doivent être écrites exactement comme dans les menus (onglet Listes). Ville : les 14 communes d'Abidjan (dont Bingerville) = « Abidjan ».
Le Sheet est aussi rempli par une IA de saisie externe (hors n8n) : ne jamais déplacer, trier ou supprimer de lignes ou de colonnes.

« Localisation (choisir) » vaut `Commune – Zone – Quartier` (ou `Commune – Quartier` quand la commune n'a qu'une zone).
Ne proposer au client que les lignes `Disponibilité = Disponible`.

## Prochaines étapes proposées
1. Remplir le Sheet avec de vraies annonces (le fichier de biens DÉMO a été supprimé le 20/11/2026).
2. **Canal WhatsApp** : WhatsApp Business Cloud API dans n8n, branché sur le même workflow.
3. Script Apps Script dans le Sheet pour remplir automatiquement ID et date d'enregistrement.
4. Recherche par photo (bouton appareil photo) : non implémentée, affiche un message.
5. Recherche par lieu, budget, pièces et meublé en place (27/11/2026) ; au-delà de quelques milliers de biens, passer à une vraie base (Firestore) remplie depuis le Sheet.

## Conventions
- Interface en français, tutoiement interdit (vouvoiement).
- Thème : fond #050505, vert #5bea5b, surfaces #151515 / #1d1d1d, bords #2a2a2a, police Inter, logo en Nunito 900.
- Tester les écrans à 390 × 844.
