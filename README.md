# FormaPro MVP — v1.0-beta

SaaS EdTech pour formateurs indépendants français.  
Facturation Factur-X · Qualiopi · BPF · IA · RGPD

---

## 🚀 Déploiement Clever Cloud (hébergeur retenu)

L'application de production s'appelle `formapro-prod` (lien local dans `.clever.json`, non commité).

### 1. Variables d'environnement (console Clever Cloud → l'application → Environment variables)

```
NODE_ENV=production
JWT_SECRET=<générez avec: node scripts/generate-secrets.js>
JWT_REFRESH_SECRET=<différent du précédent>
BASE_URL=https://<votre-app>.cleverapps.io
```

Optionnel, sauvegarde Supabase (`lib/backup.js`) : `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY`.

### 2. Déployer

Clever Cloud détecte Node.js et lance `npm start`. Déploiement par Git :

```bash
git push clever main:master
```

### 3. Vérifier le déploiement

```bash
curl https://<votre-app>.cleverapps.io/health
```

---

## 💻 Développement local

```bash
# Cloner et installer
git clone https://github.com/TON_COMPTE/formapro-mvp.git
cd formapro-mvp
npm install

# Configurer l'environnement
cp .env.example .env
# Éditer .env avec vos valeurs

# Démarrer
npm start
# → http://localhost:3000
```

**Compte de démonstration :**
- Email : `sophie.martin@formapro-beta.fr`
- Mot de passe : `FormaPro2026!`

### Test rapide MVP (smoke test)

1. Démarrer l'application :
```bash
npm start
```

2. Dans un second terminal, lancer :
```bash
npm run test:smoke
```

Sortie attendue :
- `GET /health` en `200`
- `POST /api/auth/login` en `200`
- `GET /api/dashboard` en `200`
- `GET /api/invoices` en `200`

Variables optionnelles :
- `BASE_URL` (défaut : `http://localhost:3000`)
- `DEMO_EMAIL` et `DEMO_PASSWORD` (si vous changez le compte de test)

---

## 🔐 Sécurité implémentée

| Couche | Implémentation |
|--------|---------------|
| Auth | JWT RS256 · Access token 15min · Refresh token 7j |
| Mots de passe | Bcrypt coût 12 · Verrouillage 5 tentatives |
| Sessions | HttpOnly cookies · SameSite Strict en prod |
| Headers | Helmet (CSP, HSTS, X-Frame-Options…) |
| API | Rate limiting par route (auth: 20/15min, api: 120/min) |
| RGPD | Consentement explicit · Export Art. 20 · Suppression Art. 17 |
| NF525 | Séquentialité factures · Hash SHA-256 intégrité |
| Logs | Audit trail complet (connexions, actions RGPD) |

---

## 📡 API Endpoints

### Auth (public)
```
POST /api/auth/register         Créer un compte
POST /api/auth/login            Se connecter
POST /api/auth/logout           Se déconnecter
POST /api/auth/refresh          Rafraîchir le token
GET  /api/auth/me               Profil courant
POST /api/auth/forgot-password  Demande réinitialisation
POST /api/auth/verify-otp       Vérifier code OTP
POST /api/auth/reset-password   Nouveau mot de passe
POST /api/auth/oauth            Connexion OAuth simulée
```

### RGPD (authentifié)
```
GET    /api/auth/export-data   Export données (Art. 20)
DELETE /api/auth/account       Suppression compte (Art. 17)
```

### API métier (authentifié — Bearer token requis)
```
GET/POST        /api/dashboard
GET/POST/PUT    /api/invoices
POST            /api/invoices/from-session/:id
GET/POST/PUT    /api/sessions
GET/POST/PUT    /api/clients
GET/POST/DELETE /api/qualiopi
GET/POST/PUT    /api/formations
GET/POST/PUT    /api/learners
GET             /api/bpf?year=2025
GET/PUT         /api/settings
GET             /api/notifications
PUT             /api/notifications/:id/read
GET             /api/audit
GET             /health
```

### Calendrier (authentifié — nécessite `GOOGLE_CLIENT_ID`/`MS_CLIENT_ID`, voir `.env.example`)

```text
GET    /api/calendar/connections
GET    /api/calendar/:provider/auth-url      provider = google | outlook
GET    /api/calendar/:provider/callback      (public — redirection OAuth)
DELETE /api/calendar/connections/:id
POST   /api/calendar/sync                    { month?: "YYYY-MM" }
GET    /api/calendar/pending?month=YYYY-MM
POST   /api/calendar/pending/:id/confirm     { client_id, formation_id?, learners_count?, prestataire_name?, prestataire_type? }
POST   /api/calendar/pending/:id/dismiss
GET    /api/invoices/monthly-proposal?month=YYYY-MM
POST   /api/invoices/monthly-generate        { groups: [{ client_id, lines: [{ session_id, description, amount_ht }] }] }
```

---

## 🗃️ Stack technique

- **Runtime** : Node.js 20 + Express 4
- **Base de données** : lowdb (JSON file) → migrable vers PostgreSQL
- **Auth** : JWT (jsonwebtoken) + bcryptjs
- **Sécurité** : Helmet, CORS, express-rate-limit
- **Email** : Nodemailer (logs console en dev, SMTP en prod)
- **Déploiement** : Clever Cloud

---

## 📋 Variables d'environnement requises en production

| Variable | Obligatoire | Description |
|----------|-------------|-------------|
| `NODE_ENV` | ✅ | `production` |
| `JWT_SECRET` | ✅ | Secret JWT (64+ chars) |
| `JWT_REFRESH_SECRET` | ✅ | Secret refresh (différent) |
| `BASE_URL` | Recommandé | URL publique de l'app |
| `SMTP_HOST` | Non | Envoi d'emails réels |
| `SMTP_USER` | Non | User SMTP |
| `SMTP_PASS` | Non | Mot de passe SMTP |

---

## 🔄 Migration vers PostgreSQL (phase 2)

Le code utilise une abstraction `db.get(table).filter().value()` compatible avec un ORM.  
Migrer vers Prisma + PostgreSQL en remplaçant `db.js` par une connexion Prisma.

---

*FormaPro Beta v1.0 · Confidentiel · 2026*
