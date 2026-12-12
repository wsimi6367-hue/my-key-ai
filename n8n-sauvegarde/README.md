# Sauvegarde des workflows n8n (12/12/2026)

L'instance n8n cloud (`appn8ncloud81.app.n8n.cloud`) est hors service depuis la fin de l'essai gratuit
(arrêt le 01/12/2026, « No instance here » le 12/12/2026). Le chat tourne désormais dans Google Apps Script (`relais/Code.gs`).
Décision du propriétaire : revenir sur n8n plus tard, quand il y aura beaucoup d'utilisateurs. Ce dossier sert à tout recréer.

- `chat/` : workflow « My Key AI – Chat » complet, dernière version (30/11/2026) : `workflow-complet.json` (nœuds + liens)
  et le code de chaque nœud. Modèle `gemini-3-flash-preview`, identifiants Google Sheets OAuth et Gemini à reconnecter.
- `historique/` : toutes les créations et modifications des six workflows, dans l'ordre (numéro = ordre chronologique) :
  `chat`, `veille`, `corrections`, `ajouter` (Ajouter un bien), `gardien`, `publication`. Pour un workflow, partir du dernier
  `create_workflow_from_code`, puis appliquer les `update_workflow` suivants (opérations `setNodeParameter`, etc.).
- Les jetons des webhooks ont été remplacés par `JETON_…_HORS_DEPOT` : les vrais jetons sont dans la tâche planifiée de Claude
  (veille), jamais dans ce dépôt. En recréant, mettre de nouveaux jetons ou les anciens.

Pour revenir à n8n : recréer les workflows, puis dans le projet Apps Script mettre la propriété `MODE` = `n8n`
(le relais renvoie alors les messages à n8n, comme avant) ; aucune modification de l'appli n'est nécessaire.
