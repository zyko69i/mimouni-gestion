# Intégration des agents NEXUS — audit et contrat

Date de l'audit : 2026-12-04  
Dépôt : `zyko69i/mimouni-gestion`  
Branche de travail : `feat/nexus-agents-integration`

## État vérifié dans le code

- Le routeur serveur est `netlify/functions/api.mjs`. Il authentifie les utilisateurs de l'application avant d'exposer les routes privées.
- Les données sont stockées via l'adaptateur `netlify/lib/db.mjs`. Les collections sont déclarées dans `COLLECTIONS`.
- Le registre `assistant` existe déjà. `netlify/lib/registres.mjs` traite `GET /api/reg/assistant` et `POST /api/reg/assistant`, limite son accès aux rôles `admin` et `chef`, et journalise les questions/réponses.
- Cet assistant est un assistant métier à réponses déterministes fondées sur les données locales. Il ne constitue pas un bus d'agents NEXUS et ne reçoit pas les comptes rendus de bots externes.
- `api/groq.js` existe dans le dépôt et appelle `https://apihub.agnes-ai.com/v1/chat/completions` avec la variable `GROQ_API_KEY`. Sa présence ne prouve pas qu'il est utilisé par le routeur Netlify ni qu'il connecte des agents externes.
- Aucun registre, route webhook, signature de message, identifiant d'agent ou interface de tableau de bord dédiée aux retours NEXUS n'a été identifié dans les fichiers inspectés.

## Objectif fonctionnel

Permettre à chaque agent autorisé de déposer un compte rendu structuré dans Mimo Gestion. Les réponses doivent être persistées côté serveur, attribuées à un agent identifié, horodatées, consultables par les rôles autorisés et visibles sur le tableau de bord. Un compte rendu ne doit jamais pouvoir modifier directement une fiche métier ou déclencher une action sensible.

## Contrat d'événement proposé

Chaque message entrant devra respecter ce format JSON :

```json
{
  "event_id": "identifiant-unique-fourni-par-agent",
  "agent_id": "identifiant-agent-configure",
  "agent_name": "Nom lisible de l'agent",
  "event_type": "report | alert | task_result | status",
  "status": "success | warning | error | running",
  "title": "Résumé court",
  "summary": "Compte rendu destiné au tableau de bord",
  "details": {},
  "related": {
    "module": "chantiers | techniciens | materiel | stocks | vehicules | documents",
    "record_id": ""
  },
  "occurred_at": "2026-12-04T12:00:00.000Z"
}
```

Les champs `event_id`, `agent_id`, `event_type`, `status`, `title`, `summary` et `occurred_at` devront être validés côté serveur. Les tailles des champs et de `details` seront limitées. Les événements seront idempotents : un même `event_id` ne pourra pas créer plusieurs comptes rendus.

## Sécurité obligatoire avant ouverture du webhook

1. Authentifier les agents avec une signature HMAC-SHA256 sur le corps brut de la requête, plus un horodatage signé.
2. Refuser les signatures invalides, les horodatages trop anciens et les identifiants d'événement déjà traités.
3. Stocker le secret uniquement dans une variable d'environnement serveur dédiée ; jamais dans le navigateur, le dépôt ou les journaux.
4. Utiliser une liste d'agents autorisés configurée côté serveur. Un agent ne peut pas s'attribuer un autre identifiant.
5. Les événements sont des comptes rendus non fiables : ils restent en lecture seule et ne peuvent pas exécuter de commandes ni modifier les collections métier.
6. Journaliser les réceptions, refus et consultations sans enregistrer le secret ni les données sensibles inutiles.

## Passerelle déjà ajoutée dans la branche

- Réception : `POST /api/agents/events` (sans session utilisateur, mais avec signature HMAC obligatoire).
- Consultation : `GET /api/agents/events` (session administrateur obligatoire).
- Variables serveur requises :
  - `MIMOUNI_AGENTS_WEBHOOK_SECRET` : secret HMAC d'au moins 32 caractères.
  - `MIMOUNI_AGENT_IDS` : liste des identifiants autorisés séparés par des virgules.
- En-têtes obligatoires : `x-agent-timestamp` (Unix en secondes) et `x-agent-signature` (`sha256=<hex>`).
- Signature attendue : HMAC-SHA256 du texte `<timestamp>.<corps JSON brut>`, avec le secret serveur.
- Un événement de plus de 16 Ko est refusé. Les détails sont limités à 8 Ko. Un identifiant déjà reçu renvoie `duplicate: true` et n'est pas réenregistré.
- Le tableau de bord affiche les quatre derniers événements et la page Agents NEXUS affiche l'historique (100 derniers événements).

## Étapes d'implémentation

- [x] Identifier le routeur, l'adaptateur de stockage, le registre assistant et l'assistant Agnès/Groq existant.
- [x] Confirmer qu'aucune passerelle NEXUS/webhook n'est actuellement raccordée dans les fichiers inspectés.
- [x] Ajouter une collection dédiée aux événements agents (`agent_events`).
- [x] Ajouter `POST /api/agents/events` avec HMAC-SHA256, fenêtre temporelle de 5 minutes, liste d'agents autorisés et idempotence par `agent_id + event_id`.
- [x] Ajouter `GET /api/agents/events`, réservé à l'administrateur.
- [x] Ajouter un bloc « Retours des agents NEXUS » au tableau de bord et une page d'historique réservée à l'administrateur.
- [ ] Définir les identifiants réels des agents et leur correspondance avec les outils/boîtes existants.
- [ ] Configurer les secrets côté hébergeur, sans les committer.
- [ ] Tester les signatures valides/invalides, le rejeu, les permissions, les doublons et l'affichage.
- [ ] Vérifier que les réponses de chaque agent arrivent dans le bon module et sur le tableau de bord.

## Dépendances externes à confirmer

Le dépôt ne contient pas les URL de webhook ni les identifiants techniques des agents NEXUS. Avant le raccordement final, il faudra utiliser les noms et endpoints réels des agents déjà installés (par exemple OpenClaw ou les connecteurs concernés), sans inventer d'URL ou de secret. Le contrat ci-dessus constitue la frontière d'intégration côté Mimo Gestion.
