# ContactFlow

Outil léger d’aide à la prospection : formulaire de recherche + fiche prospect structurée (sources et score de fiabilité). Pas de CRM.

## Structure

- `apps/web` — React, TypeScript, Vite, Tailwind CSS v4
- `apps/api` — NestJS, validation des entrées, CORS
- `packages/types` — DTO / types partagés (build `tsc` → `dist/`)

## Prérequis

- Node.js 20+ recommandé
- npm

## Démarrage

À la racine du dépôt :

```bash
npm install
npm run build -w @contactflow/types
```

Terminal 1 — API :

```bash
npm run dev:api
```

Terminal 2 — interface :

```bash
npm run dev:web
```

Ouvrir `http://localhost:5173`. L’API écoute sur `http://localhost:3000`.

En développement, le front appelle l’API via un **proxy Vite** (`/api` → port 3000), ce qui évite la plupart des erreurs « Failed to fetch » liées au navigateur. Il faut quand même **deux processus** : `dev:api` et `dev:web`.

## Variables d’environnement

- `apps/web/.env` : copier depuis `apps/web/.env.example` (`VITE_API_URL`)
- `apps/api/.env` : copier depuis `apps/api/.env.example` (`PORT`, `CORS_ORIGIN` optionnel)

## Enrichissement (API)

Le backend **ne s’appuie que sur Hunter.io** : **Domain Search** pour les contacts d’un domaine / d’une organisation, **Email Verifier** en option (`HUNTER_VERIFY_EMAIL` dans `apps/api/.env.example`). Pas de SerpApi, DuckDuckGo ni Google Programmable Search.

### Hunter.io

1. Compte sur [hunter.io](https://hunter.io) (quotas selon l’offre).
2. Clé : [API Keys](https://hunter.io/api-keys).
3. `apps/api/.env` → **`HUNTER_API_KEY`** puis `npm run dev:api`.

Les champs **poste** et **rôle / département** du formulaire sont passés aux paramètres Hunter `job_titles` et `department` lorsque renseignés. Le champ **domaine** (ex. `entreprise.com`) est fortement recommandé si le nom commercial diffère du domaine réel.

Respectez les CGU Hunter, les quotas et le cadre RGPD / prospection.

## Persistance (suite possible)

Pour la suite « stack pro » : PostgreSQL + Prisma dans `apps/api`, cache Redis pour les recherches répétées, authentification et quotas par équipe commerciale.

## Build production

```bash
npm run build
```

## Tests API

```bash
npm run test:e2e -w api
```
