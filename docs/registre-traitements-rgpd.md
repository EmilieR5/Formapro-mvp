# Registre des activités de traitement — FormaPro

> Document tenu en application de l'article 30 du RGPD. **Base de travail générée à partir de l'analyse réelle du code et des flux de données de l'application** ([routes/auth.js](../routes/auth.js), [routes/api.js](../routes/api.js), [routes/calendar.js](../routes/calendar.js), [lib/backup.js](../lib/backup.js)) — à faire valider par le responsable de traitement (raison sociale à compléter) et, le cas échéant, un DPO ou conseil juridique, avant de le considérer comme opposable.
>
> Dernière mise à jour : à horodater à chaque modification substantielle (nouveau sous-traitant, nouvelle finalité, changement d'hébergeur, etc.).

FormaPro intervient sous deux casquettes distinctes, qui doivent figurer dans deux sections séparées du registre :

- **Responsable de traitement** pour les données relatives au compte du formateur lui-même (inscription, facturation du service, sécurité).
- **Sous-traitant** (au sens de l'art. 28 RGPD) pour les données que le formateur saisit sur *ses propres* clients et apprenants — le formateur reste alors responsable de traitement (cf. CGU §3, [legal.html](../public/legal.html)).

---

## Partie 1 — Traitements dont FormaPro est responsable

### 1.1 Gestion des comptes utilisateurs (formateurs)

| Champ | Contenu |
|---|---|
| Finalité | Création de compte, authentification, gestion de l'abonnement |
| Base légale | Exécution du contrat (art. 6.1.b) |
| Personnes concernées | Formateurs indépendants inscrits sur FormaPro |
| Catégories de données | Nom, prénom, email, téléphone, SIRET, adresse, mot de passe (haché bcrypt), rôle, plan d'abonnement |
| Destinataires internes | Aucun (accès limité au compte lui-même via JWT, isolation stricte par `user_id`) |
| Sous-traitants | Clever Cloud (hébergement applicatif), Supabase (sauvegarde) — voir Partie 3 |
| Transfert hors UE | Non pour l'hébergement applicatif et la sauvegarde (données en France/UE). Supabase Inc. est une société de droit américain mais les données de sauvegarde sont hébergées en région UE (Paris) — clause de traitement UE à faire confirmer contractuellement (DPA, cf. modèle joint) |
| Durée de conservation | Durée de vie du compte ; anonymisation immédiate à la suppression (art. 17, `DELETE /api/auth/account`) |
| Mesures de sécurité | Hachage bcrypt, cookies httpOnly/Secure/SameSite=Strict, JWT courte durée + refresh token, verrouillage après échecs de connexion répétés, journal d'audit (`audit_log`) |

### 1.2 Sécurité et journalisation

| Champ | Contenu |
|---|---|
| Finalité | Détection d'accès frauduleux, preuve en cas d'incident |
| Base légale | Intérêt légitime (art. 6.1.f) — sécurité du service |
| Personnes concernées | Formateurs (utilisateurs authentifiés) |
| Catégories de données | Adresse IP, horodatage, type d'action, user-agent (`audit_log`, `consent_log`) |
| Destinataires | Aucun destinataire externe |
| Durée de conservation | Alignée sur la durée de vie du compte |

### 1.3 Facturation mensuelle et export comptable (côté formateur)

| Champ | Contenu |
|---|---|
| Finalité | Génération de factures NF525, export du Bilan Pédagogique et Financier (BPF) |
| Base légale | Exécution du contrat (art. 6.1.b) + obligation légale de conservation comptable (Code de commerce) |
| Personnes concernées | Formateur et ses clients (personnes morales ou physiques facturées) |
| Durée de conservation | 10 ans (obligation légale, indépendante de la suppression du compte) |

---

## Partie 2 — Traitements dont FormaPro est sous-traitant (art. 28)

### 2.1 Gestion des clients, apprenants et sessions de formation

| Champ | Contenu |
|---|---|
| Finalité | Permettre au formateur de gérer ses clients, ses apprenants, ses sessions et sa facturation |
| Responsable de traitement | Le formateur (utilisateur du compte) |
| Rôle FormaPro | Sous-traitant — hébergement et mise à disposition applicative uniquement, aucune utilisation des données pour compte propre |
| Personnes concernées | Clients et apprenants du formateur |
| Catégories de données | Nom, coordonnées, participation à une formation, notes de suivi Qualiopi |
| Isolation | Filtrage systématique par `user_id` sur toutes les routes API (clients, sessions, factures, apprenants, formations) — un formateur ne peut ni lire ni modifier les données d'un autre formateur (audité et vérifié par test d'intrusion applicatif, cf. section correctifs sécurité) |
| Sous-traitants ultérieurs | Clever Cloud, Supabase — voir Partie 3 et modèle de DPA joint |
| Durée de conservation | Alignée sur les instructions du formateur (durée de vie de son compte) |

### 2.2 Intégration calendrier (Google Calendar / Outlook — optionnelle)

| Champ | Contenu |
|---|---|
| Finalité | Repérer automatiquement les sessions de formation dans l'agenda du formateur pour proposer une facturation mensuelle |
| Responsable de traitement | Le formateur |
| Rôle FormaPro | Sous-traitant |
| Base légale (activation) | Consentement explicite du formateur, révocable à tout moment (Paramètres → Intégrations) |
| Catégories de données | Titre, horaires, lieu et participants des événements de calendrier (lecture seule) |
| Sous-traitants ultérieurs | Google LLC / Microsoft Corporation (selon le fournisseur connecté par le formateur) — hors du contrôle direct de FormaPro, régi par les CGU du fournisseur tiers |
| Sécurité spécifique | Jetons OAuth (access/refresh token) chiffrés au repos (AES-256-GCM, [lib/crypto.js](../lib/crypto.js)), révoqués automatiquement à la suppression du compte |
| Durée de conservation | Jusqu'à révocation par le formateur ou suppression du compte |

---

## Partie 3 — Sous-traitants ultérieurs (hébergement et infrastructure)

| Sous-traitant | Rôle | Localisation des données | Statut contractuel |
|---|---|---|---|
| **Clever Cloud SAS** | Hébergement applicatif (exécution du serveur Node.js) | France (région Paris) | Société française — DPA à formaliser sur la base du modèle joint ([modele-dpa-sous-traitant.md](modele-dpa-sous-traitant.md)) ou des conditions standard de Clever Cloud |
| **Supabase Inc.** | Sauvegarde/restauration du fichier de données applicatif | Union européenne (région Paris, AWS eu-west-3) | Société de droit américain — accès strictement limité à la clé `service_role` côté serveur, jamais exposée côté client ; DPA à formaliser |
| **Google LLC** (si calendrier connecté) | Lecture seule des événements de calendrier Google du formateur | Selon la configuration du compte Google du formateur | Régi par les conditions Google Workspace/API du formateur lui-même |
| **Microsoft Corporation** (si calendrier connecté) | Lecture seule des événements de calendrier Outlook du formateur | Selon la configuration du compte Microsoft du formateur | Régi par les conditions Microsoft 365/Graph du formateur lui-même |

**Historique** : jusqu'au [7 août 2026], l'hébergement applicatif était assuré par **Render** (société américaine, région Frankfurt, Allemagne). Migration effectuée vers Clever Cloud pour disposer d'un hébergeur de droit français pour l'exécution applicative. Le service Render a été désactivé à cette date.

---

## Points de vigilance restants (à traiter avec un professionnel du droit)

1. Formaliser un DPA signé avec Clever Cloud et Supabase (modèle fourni : [modele-dpa-sous-traitant.md](modele-dpa-sous-traitant.md)).
2. Compléter l'identité légale de l'éditeur (raison sociale, SIRET, adresse) dans [legal.html](../public/legal.html) et ce registre.
3. Désigner un contact DPO ou responsable RGPD, même en l'absence d'obligation de DPO formel (à évaluer selon le volume de données traitées).
4. Vérifier si un registre séparé doit être tenu par chaque formateur (responsable de traitement) pour les données de ses propres apprenants — FormaPro peut fournir les éléments techniques (Partie 2 de ce document) en support.
