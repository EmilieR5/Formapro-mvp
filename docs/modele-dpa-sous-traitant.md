# Modèle d'accord de sous-traitance (DPA) — article 28 RGPD

> **Usage de ce document** : ce modèle sert deux besoins distincts, à ne pas confondre :
> 1. **FormaPro → ses propres sous-traitants** (Clever Cloud, Supabase) : à faire signer par ces prestataires, ou à remplacer par leur DPA standard s'ils en proposent un (Clever Cloud et Supabase publient tous deux un DPA standard sur leur site — vérifier s'il couvre les mêmes garanties avant de réinventer un contrat).
> 2. **FormaPro → le formateur (client final)** : FormaPro agit comme sous-traitant du formateur pour les données de ses clients/apprenants (cf. [registre-traitements-rgpd.md](registre-traitements-rgpd.md), Partie 2). Cette version peut être adressée aux formateurs qui en font la demande, ou annexée aux CGU.
>
> Champs entre crochets `[...]` à compléter avant signature. **Ce document est un point de départ rédactionnel, pas un contrat validé juridiquement** — à faire relire par un professionnel du droit avant envoi ou signature.

---

## ACCORD DE SOUS-TRAITANCE DE DONNÉES À CARACTÈRE PERSONNEL

Entre les soussignés :

**[Responsable de traitement]** — [raison sociale / nom du formateur], [adresse], ci-après « le Responsable de traitement »,

et

**[Sous-traitant]** — [raison sociale du prestataire], [adresse], ci-après « le Sous-traitant »,

ci-après collectivement désignés « les Parties ».

### Article 1 — Objet

Le présent accord a pour objet de définir les conditions dans lesquelles le Sous-traitant s'engage à effectuer, pour le compte du Responsable de traitement, les opérations de traitement de données à caractère personnel définies ci-après, conformément à l'article 28 du Règlement (UE) 2016/679 (RGPD).

### Article 2 — Description du traitement

| Élément | Détail |
|---|---|
| Nature des opérations | [ex. hébergement applicatif / sauvegarde de données / traitement automatisé] |
| Finalité | [ex. mise à disposition de l'application FormaPro pour la gestion de l'activité de formateur indépendant] |
| Catégories de données | [ex. données d'identification, données de contact, données de facturation, données de calendrier] |
| Catégories de personnes concernées | [ex. formateur, clients et apprenants du formateur] |
| Durée du traitement | Durée du contrat principal liant les Parties |

### Article 3 — Obligations du Sous-traitant

Le Sous-traitant s'engage à :

1. Ne traiter les données que sur instruction documentée du Responsable de traitement, y compris en ce qui concerne les transferts de données vers un pays tiers, sauf si une obligation légale à laquelle il est soumis l'exige.
2. Garantir que les personnes autorisées à traiter les données se sont engagées à respecter la confidentialité ou sont soumises à une obligation légale de confidentialité appropriée.
3. Mettre en œuvre les mesures de sécurité prévues à l'article 32 du RGPD, notamment (liste non exhaustive, à adapter) : chiffrement des données sensibles au repos, chiffrement des flux (TLS), cloisonnement logique entre clients/comptes (isolation par identifiant de locataire), gestion des accès par principe du moindre privilège, journalisation des accès.
4. Respecter les conditions visées aux paragraphes 2 et 4 de l'article 28 du RGPD pour recruter un autre sous-traitant (sous-traitance ultérieure) : information préalable du Responsable de traitement et absence d'opposition dans un délai de [30] jours, répercussion des mêmes obligations de protection des données sur le sous-traitant ultérieur par contrat.
5. Compte tenu de la nature du traitement, aider le Responsable de traitement, dans la mesure du possible, pour l'exécution de son obligation de répondre aux demandes d'exercice des droits des personnes concernées (accès, rectification, effacement, portabilité, opposition, limitation).
6. Aider le Responsable de traitement à garantir le respect des obligations relatives à la sécurité des données (art. 32), à la notification des violations de données (art. 33-34), et le cas échéant aux analyses d'impact relatives à la protection des données (art. 35-36).
7. Selon le choix du Responsable de traitement, supprimer ou renvoyer toutes les données à caractère personnel après la fin de la prestation, et détruire les copies existantes, sauf obligation légale de conservation (ex. obligation comptable de 10 ans pour les factures).
8. Mettre à la disposition du Responsable de traitement toute information nécessaire pour démontrer le respect des obligations prévues au présent article et permettre la réalisation d'audits, y compris des inspections, par le Responsable de traitement ou un autre auditeur qu'il a mandaté, moyennant un préavis raisonnable de [30] jours et sans porter atteinte à la sécurité des autres clients du Sous-traitant.

### Article 4 — Notification des violations de données

Le Sous-traitant notifie au Responsable de traitement toute violation de données à caractère personnel dans un délai maximum de **72 heures** après en avoir pris connaissance, en fournissant à minima : la nature de la violation, les catégories et le nombre approximatif de personnes et d'enregistrements concernés, les conséquences probables, et les mesures prises ou proposées pour y remédier.

### Article 5 — Sous-traitants ultérieurs autorisés à la date de signature

| Sous-traitant ultérieur | Rôle | Localisation |
|---|---|---|
| [ex. Clever Cloud SAS] | [ex. hébergement applicatif] | [ex. France] |
| [ex. Supabase Inc.] | [ex. sauvegarde de données] | [ex. Union européenne — région Paris] |

### Article 6 — Transferts hors Union européenne

[À compléter selon la situation réelle : soit « Aucun transfert de données hors de l'Union européenne n'est réalisé dans le cadre du présent traitement », soit préciser le mécanisme de transfert (clauses contractuelles types de la Commission européenne, décision d'adéquation, etc.) si un sous-traitant ultérieur est établi hors UE alors même que l'hébergement des données reste en UE.]

### Article 7 — Durée

Le présent accord entre en vigueur à sa signature et reste applicable pendant toute la durée du contrat principal liant les Parties, ainsi que pendant la durée de conservation résiduelle éventuelle prévue à l'article 3.7.

### Article 8 — Responsabilité

Chaque Partie est responsable des dommages causés par un traitement effectué en violation des obligations du RGPD qui lui incombent spécifiquement, dans les conditions prévues à l'article 82 du RGPD.

---

Fait à [ville], le [date], en deux exemplaires.

**Pour le Responsable de traitement**
[Nom, qualité, signature]

**Pour le Sous-traitant**
[Nom, qualité, signature]

---

## Annexe — mesures de sécurité mises en œuvre par FormaPro en tant que sous-traitant (à titre d'exemple pour l'article 3.3)

Cette annexe peut être utilisée telle quelle lorsque FormaPro est le Sous-traitant (cas d'usage n°2 en tête de document) :

- Authentification par mot de passe haché (bcrypt, 12 rounds) ; jamais de mot de passe stocké en clair.
- Jetons de session JWT à courte durée de vie, cookies `httpOnly`, `Secure`, `SameSite=Strict`.
- Isolation stricte des données entre comptes formateurs : chaque requête est filtrée par l'identifiant du compte propriétaire (`user_id`), y compris sur les mises à jour (protection contre la modification de champs appartenant à un autre compte) et sur les références croisées (client, formation, session).
- Chiffrement au repos (AES-256-GCM) des données les plus sensibles : coordonnées bancaires (IBAN/BIC), jetons OAuth de connexion aux agendas.
- Connexions chiffrées en HTTPS/TLS de bout en bout.
- Journal d'audit des actions sensibles (connexion, modification, suppression de compte).
- Sauvegarde chiffrée en transit, accès en écriture/lecture limité à une clé serveur à privilège élevé jamais exposée côté client.
