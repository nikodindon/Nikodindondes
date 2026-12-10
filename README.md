# Nikodindondes

Système open source, public et multi-utilisateurs, qui agrège des flux RSS du monde entier,
génère des résumés intelligents avec un LLM local, produit des rapports narratifs quotidiens,
des posts pour les réseaux sociaux, et diffuse des bulletins audio personnalisés en
text-to-speech.

> **État : socle initial.** Ce dépôt repart au propre (il ne reprend pas le code de
> Nova-Atlas) : SvelteKit, PostgreSQL, Drizzle et Better Auth sont en place. Les flux RSS,
> le LLM, la radio, les illustrations et l'interface d'onboarding arrivent dans les
> étapes suivantes.

## Stack

| Couche           | Choix                                                  |
| ---------------- | ------------------------------------------------------ |
| Langage          | TypeScript strict, partout                             |
| Framework        | SvelteKit 3 (Svelte 5), adapter-node                   |
| Runtime prod     | Node 26 LTS                                            |
| Base de données  | PostgreSQL 18                                          |
| ORM / migrations | Drizzle 0.45.4 / drizzle-kit                           |
| Authentification | Better Auth 1.7, email/mot de passe, sessions en base  |
| Déploiement      | Docker Compose (app + PostgreSQL)                      |
| Tests / qualité  | Vitest, svelte-check, ESLint, Prettier, GitHub Actions |

## Installation simple (admin, 3 étapes)

Prérequis : Docker Engine + Docker Compose v2, et un fichier `.env` (voir ci-dessous).

```sh
# 1. Cloner et configurer
git clone https://github.com/nikodindon/Nikodindondes.git
cd Nikodindondes
cp .env.example .env
# Éditer .env : mettre un vrai POSTGRES_PASSWORD et un BETTER_AUTH_SECRET
# aléatoire d'au moins 32 caractères (openssl rand -hex 32).
# Adapter BETTER_AUTH_URL / ORIGIN à l'URL publique du serveur.

# 2. Démarrer la base et appliquer les migrations
docker compose up -d db
docker compose --profile tools run --rm migrate

# 3. Démarrer l'application
docker compose up -d app
```

L'application est alors disponible sur `http://localhost:3000` (port modifiable
avec `APP_PORT` dans `.env`). Santé : `GET /api/health` (200 si PostgreSQL répond).

> L'application n'est exposée que sur `127.0.0.1` par défaut : pour la rendre
> accessible, passe par un reverse proxy (Nginx, Caddy, Traefik) avec HTTPS,
> ou par Tailscale. Ne jamais exposer PostgreSQL sur Internet.

## Développement local

```sh
cp .env.example .env   # puis adapter DATABASE_URL / BETTER_AUTH_SECRET
npm install
npm run db:push        # crée les tables dans la base locale (dev uniquement)
npm run dev            # http://localhost:5173
```

Commandes utiles :

```sh
npm run check          # typecheck (svelte-check)
npm run lint           # prettier --check + eslint
npm run test           # tests unitaires Vitest
npm run build          # build de production (adapter-node)
npm run db:generate    # générer une migration à partir du schéma Drizzle
npm run db:migrate     # appliquer les migrations (dossier drizzle/)
npm run db:studio      # explorer la base avec Drizzle Studio
```

## Authentification

Better Auth, email/mot de passe, sessions persistées en PostgreSQL (7 jours,
renouvelées après 1 jour d'activité). Les routes sont servies par la librairie
sous `/api/auth/*` (inscription, connexion, déconnexion, session) — il n'y a
aucune route d'auth maison.

Tables : `user`, `session`, `account`, `verification` (Better Auth) +
`user_profiles` (une ligne par utilisateur : langue `fr`/`en`/`ja`, thème
`light`/`dark`/`system`, catégories masquées en JSON).

La vérification d'email est **désactivée pour le socle** : aucun transport
email n'est configuré pour l'instant. L'activation passera par
`requireEmailVerification: true` + un envoi d'email, dans une étape dédiée.

## Arborescence

```
src/
  lib/
    profile.ts            # locales / thèmes supportés (+ tests)
    auth-client.ts        # client Better Auth côté navigateur
    server/
      auth.ts             # configuration Better Auth
      db/
        index.ts          # pool pg + client Drizzle
        schema.ts         # tables auth + user_profiles
  routes/
    +page.svelte          # page d'accueil (socle)
    api/auth/[...all]/    # point d'entrée HTTP Better Auth
    api/health/           # santé app + PostgreSQL (healthcheck Docker)
drizzle/                  # migrations SQL générées par drizzle-kit
Dockerfile                # image Node 26, multi-étapes
docker-compose.yml        # app + PostgreSQL 18 + service migrate
.github/workflows/ci.yml  # install, typecheck, lint, tests, build, compose config
```

## Décisions prises (10 déc 2026)

- **LLM : llama.cpp sur `localhost:8080`, modèle Ornith 1.5 35B MoE**, pour tous
  les tests de résumés pour le moment. Plus tard, probablement un mélange
  local + cloud via LiteLLM ou OAuth d'un provider. Côté Docker, l'app devra
  joindre le LLM via `host.docker.internal:8080`.
- **TTS radio : Edge TTS pour le moment** (meilleur choix qualité / rapidité
  gratuits). Idée future, à tester plus tard : **Kokoro-82M** pour maximiser
  le local (82M, Apache 2.0, léger CPU/GPU, français + japonais, 1 seule voix
  française `ff_siwis`). Qwen3-TTS 0.6B / 1.7B aussi évoqué (clonage en 3 s,
  10 langues, mais 4-8 Go de VRAM).

## Reste à décider / à construire ensuite

- Flux RSS / Atom : ingestion, Source Manager, découverte, santé des flux.
- LLM : passerelle llama.cpp (client OpenAI-compatible), résumés et éditions.
- Radio : bulletins avec Edge TTS, radio personnelle, Kokoro-82M en test futur.
- Illustrations automatiques : sources, licences, approbation.
- Onboarding utilisateur : langues, centres d'intérêt, choix des flux (modifiables après).
- Interface d'inscription / connexion et pages de compte.
- Vérification d'email (transport à choisir) et 2FA / passkeys (plugins Better Auth).
- CI : ajouter un service PostgreSQL pour tester les migrations contre une vraie base.
