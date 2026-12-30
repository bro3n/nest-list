# Nest List

Application de listes familiales partagées (_Family lists synced_) — PWA installable, multilingue (`fr`, `en`, `es`, `zh`), mode sombre par défaut.

## Fonctionnalités

- **Listes et éléments** : création/édition de listes (jusqu'à 200 listes par propriétaire, 200 éléments par liste), cases à cocher, « Tout cocher », « Nettoyer les cochés ».
- **Réorganisation et déplacement** : glisser-déposer et mode **Réorganiser** permettant de sélectionner un ou plusieurs éléments pour les déplacer de façon atomique vers une autre liste modifiable (en conservant leur état coché, sans passage par la corbeille).
- **Corbeille par liste** : restauration, vidage complet avec confirmation, et **synchronisation entre membres** sur les listes partagées (avec affichage de l'email de l'auteur de la suppression, limite de 100 entrées par liste).
- **Partage et rôles** : invitations par email, rôles `owner` / `editor` / `viewer`, transfert de propriété, départ d'une liste partagée.
- **Organisation** : épinglage par utilisateur et tags normalisés avec couleurs personnalisées.
- **Synchronisation quasi temps réel** : polling adaptatif sur les listes ouvertes via compteur `revision`, polling sur la corbeille partagée, file d'attente et retry automatique hors-ligne ou en cas d'erreur transitoire.
- **Authentification email-OTP** : code à 6 chiffres hashé en base, rate-limiting, session par cookie HttpOnly (90 jours), suppression de compte.
- **PWA** : manifest et service worker maison (cache invalidé à chaque build, `/api/*` jamais mis en cache), bannière de mise à jour.

## Stack technique

| Couche                   | Technologies                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| **Framework & front**    | Nuxt 4 (mode SPA, `ssr: false`), Vue 3.5, `vue-router` 5, TypeScript 5                                              |
| **UI & style**           | `@nuxt/ui` 4, Tailwind CSS (intégré à Nuxt UI), `@iconify-json/heroicons` (`i-heroicons-*`), mode sombre par défaut |
| **Interactions**         | `sortablejs` (glisser-déposer chargé à la demande)                                                                  |
| **Internationalisation** | `@nuxtjs/i18n` 10 (`fr`, `en`, `es`, `zh`, locales en lazy-loading)                                                 |
| **PWA**                  | Web App Manifest + Service Worker maison (`NetworkFirst` / `StaleWhileRevalidate`, bypass `/api/*`)                 |
| **Backend**              | Nitro (preset `cloudflare-pages`), routes API `server/api/*`, `nodejs_compat`                                       |
| **Base de données**      | Cloudflare D1 (SQLite serverless) via le binding `DB`                                                               |
| **Hébergement & CLI**    | Cloudflare Pages, Wrangler 4 (`nitro-cloudflare-dev` en local)                                                      |
| **Authentification**     | Email-OTP maison (codes hashés en D1, rate-limit, cookie de session HttpOnly 90 j)                                  |
| **Emails**               | Resend (envoi des codes OTP et des invitations)                                                                     |
| **Qualité & formatage**  | ESLint 9 (`@nuxt/eslint`), Prettier 3 (`eslint-plugin-prettier`), `vue-tsc` (`nuxt typecheck`)                      |
| **Tests unitaires**      | Vitest 5 (`vitest.config.ts`, environnement `node`)                                                                 |

## Prérequis

- **Node.js 20+** et **npm**
- Wrangler est inclus dans les `devDependencies` (accessible via `npx wrangler` ou les scripts npm).

## Développement local

1. **Installer les dépendances**

   ```bash
   npm install
   ```

2. **Configurer les variables locales**

   Crée un fichier `.dev.vars` à la racine (ignoré par Git) :

   ```env
   EMAIL_FROM="Nest List <send@nestlist.org>"
   SESSION_SECRET="remplace-par-une-chaine-aleatoire-longue"
   RESEND_API_KEY=""
   ```

   > Sans vraie clé `RESEND_API_KEY`, le code OTP est affiché dans la console serveur afin de tester la connexion sans envoyer d'email.

3. **Appliquer les migrations D1 en local**

   ```bash
   npm run db:migrate
   ```

4. **Démarrer le serveur de développement**

   ```bash
   npm run dev
   ```

   L'application est disponible sur `http://localhost:3000` (la base D1 locale est fournie via `nitro-cloudflare-dev`).

## Scripts npm

| Script                      | Rôle                                                             |
| --------------------------- | ---------------------------------------------------------------- |
| `npm run dev`               | Démarre le serveur de dev (`localhost:3000`) avec D1 local       |
| `npm run build`             | Build de production (SPA + worker Nitro) vers `dist/`            |
| `npm run preview`           | Prévisualise le build de production                              |
| `npm run generate`          | Build purement statique hérité (non utilisé pour le déploiement) |
| `npm run lint`              | Lance ESLint + Prettier (`--fix`)                                |
| `npm run typecheck`         | Vérifie le typage TypeScript / Vue (`nuxt typecheck`)            |
| `npm test`                  | Lance la suite de tests unitaires (Vitest)                       |
| `npm run test:watch`        | Lance Vitest en mode watch                                       |
| `npm run db:create`         | Crée la base D1 sur Cloudflare (`wrangler d1 create nest-list`)  |
| `npm run db:migrate`        | Applique les migrations D1 en local                              |
| `npm run db:migrate:remote` | Applique les migrations D1 sur la base de production             |

## Structure du projet

```text
app/
├── app.vue                 # Layout racine (header, nav, langue, thème, logout, bannière PWA)
├── app.config.ts           # Configuration Nuxt UI / titre
├── assets/css/main.css     # Tailwind + @nuxt/ui
├── components/             # AppLogo, MobileMenu, PwaUpdateBanner, ShareDialog, TagChip
├── composables/            # useAuth, useLists, useDeletedItems, useSharing, useInvitations, useTagColors
├── middleware/             # auth.global.ts (redirection vers /auth si non connecté)
├── pages/
│   ├── index.vue           # Liste des listes + filtres par tag
│   ├── auth.vue            # Connexion email-OTP (email → code)
│   ├── account.vue         # Compte et suppression de compte
│   ├── invitations.vue     # Invitations reçues
│   └── lists/[id]/
│       ├── index.vue       # Édition, réorganisation et déplacement d'éléments
│       └── trash.vue       # Corbeille partagée de la liste
└── plugins/                # auth, network, poll (invitations), pwa (service worker)
server/
├── api/
│   ├── auth/               # request-code, verify, logout, me
│   ├── account.delete.ts   # Suppression de compte
│   ├── lists/              # CRUD, [id]/pin, [id]/move-items, [id]/shares, [id]/invitations, [id]/transfer
│   ├── invitations/        # Liste et accept/decline
│   ├── trash/              # index (GET/POST/DELETE), [id] (DELETE)
│   └── settings/           # tag-colors (GET/PUT)
├── utils/                  # db, access, crypto, session, otp, rate-limit, email, validate
└── database/migrations/    # 0001_init.sql … 0007_trash_list_index.sql
locales/                    # fr.json, en.json, es.json, zh.json
tests/                      # Tests unitaires Vitest (server/, composables/, i18n/, helpers/)
public/                     # manifest.webmanifest, sw.js, icônes, _redirects, _headers, robots.txt
vitest.config.ts            # Configuration Vitest (alias ~/, @/ et environnement node)
wrangler.toml               # Binding D1, config migrations et vars non secrètes
```

## Tests unitaires

Les tests unitaires utilisent **Vitest** (environnement `node`, sans navigateur ni base D1 réelle) :

- **Lancer la suite** : `npm test` (ou `npm run test:watch` en développement).
- **CI GitHub Actions** : `.github/workflows/ci.yml` exécute `npm ci`, `npx eslint .`, `npm run typecheck` et `npm test` sur chaque `push` vers `main` et chaque `pull_request`.
- **Couverture actuelle** (11 fichiers, 69 tests) :
  - `tests/server/` : `validate`, `crypto`, `otp`, `rate-limit`, `access`, `session` (via un mock D1 léger dans `tests/helpers/fakeDb.ts`).
  - `tests/composables/` : `useAuth`, `useTagColors`, `useDeletedItems`, `useLists` (via des stubs Nuxt dans `tests/helpers/nuxtMocks.ts`).
  - `tests/i18n/locales.test.ts` : vérifie la parité exacte des clés et l'absence de chaînes vides dans `locales/{fr,en,es,zh}.json`.

## Base de données & migrations

Les migrations SQL se trouvent dans `server/database/migrations/` et sont appliquées avec Wrangler :

- **Local** : `npm run db:migrate`
- **Production** : `npx wrangler login` (une fois, ou via `CLOUDFLARE_API_TOKEN`) puis `npm run db:migrate:remote`

Schéma actuel (`0001_init.sql` → `0007_trash_list_index.sql`) : utilisateurs, sessions, codes OTP, rate limits, listes, éléments (`PK (list_id, id)`), membres, invitations, épinglages, corbeille (`deleted_items`, indexée par `(list_id, deleted_at DESC)`), réglages de couleurs de tags.

## Déploiement (Cloudflare Pages)

| Réglage       | Valeur              |
| ------------- | ------------------- |
| Build command | `npm run build`     |
| Build output  | `dist`              |
| Node version  | `20` (ou supérieur) |

- Le binding D1 (`DB`) et la variable `EMAIL_FROM` sont gérés dans [`wrangler.toml`](wrangler.toml).
- Les secrets (`RESEND_API_KEY`, `SESSION_SECRET`) sont à définir dans le dashboard Cloudflare Pages (_Variables and Secrets_).
- Pour des environnements de preview séparés, duplique les blocs nécessaires sous `[env.preview]` dans `wrangler.toml`.
- `public/_redirects` (`/* /index.html 200`) gère les routes dynamiques de la SPA et `public/_headers` force `Cache-Control: no-cache` sur `/sw.js`.

## Conventions de développement

- **i18n obligatoire** : tout texte visible passe par `$t("...")` / `t("...")`, et toute nouvelle clé est ajoutée simultanément dans `locales/{fr,en,es,zh}.json`.
- **TypeScript & Vue** : `<script setup lang="ts">`, props et emits typés, composants et composables auto-importés par Nuxt.
- **Style** : variantes `dark:` systématiques, icônes `i-heroicons-*`.
- **Formatage** : Prettier (2 espaces, `;`, guillemets doubles, `printWidth: 100`, `trailingComma: all`) et ESLint via `npm run lint`.
- **Sécurité / données** : les routes `server/api/*` valident systématiquement la session (`requireUser`) et le rôle sur la liste (`requireListRole`), avec requêtes SQL préparées.

## Documentation complémentaire

Voir [`AGENTS.md`](AGENTS.md) pour le résumé d'architecture et les règles du dépôt.
