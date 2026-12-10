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

## Ingestion RSS / Atom

La liste des flux est dans `config/feeds.yaml` : 108 flux, 22 catégories,
français et anglais seulement (fusion du 10 déc 2026, voir
`workspace/your_files/Flux_Finaux_Nikodindondes.md` dans les archives du
projet). Chaque URL y est suivie d'un commentaire `# fr` ou `# en`.

```sh
npm run ingest   # lit config/feeds.yaml, ingère tous les flux en PostgreSQL
```

Fonctionnement (`src/lib/server/feeds/`) :

- `config.ts` parse la liste des flux (format simple, sans dépendance YAML :
  la langue est dans le commentaire `# fr` / `# en` de chaque ligne).
- `ingest.ts` télécharge chaque flux avec un User-Agent navigateur et un
  timeout de 20 s, parse le RSS/Atom avec `rss-parser`, et insère les
  articles dans la table `articles` (déduplication par URL unique, puis par
  hash SHA-256 titre + lien : un article déjà présent n'est jamais réinséré
  ni écrasé). L'état de chaque flux est suivi dans la table `feeds`
  (`last_fetched_at`, `last_error`, `is_active`).
- Un flux en erreur (404, timeout, XML invalide) n'interrompt pas les
  autres : l'erreur est enregistrée et le résumé final l'indique. Le script
  sort en erreur si plus de la moitié des flux échouent.
- `npm run ingest` ingère les 108 flux en une passe et met les nouveaux
  articles en file de résumé. Pour le fetch en continu, voir la section
  suivante (`npm run fetch-loop`) : l'ancien cycle de 30 minutes sur tous
  les flux est abandonné.

## Architecture LLM : fetch continu, file priorisée, quota 120 résumés/jour

Le serveur llama.cpp tourne en `-np 1` à 15-20 tokens/s : le LLM est le
goulot d'étranglement du projet, donc on ne résume pas tout ce qui est
fetché. Le budget journalier est de **120 résumés** (~20 min de
génération) + les 4 éditions matin / midi / soir / rapport global (~7 min).

Configuration dans `config/nikodindondes.yaml` (surcharges par variables
d'environnement, voir le fichier) :

| Réglage                              | Défaut                                     | Sens                                                                                 |
| ------------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------ |
| `max_summaries_per_day`              | 120                                        | Quota journalier de résumés (jour Europe/Paris)                                      |
| `max_summaries_per_category_per_day` | 6                                          | Plafond par catégorie et par jour (équilibrage)                                      |
| `fetch_interval_minutes`             | 5                                          | Intervalle entre deux tours de fetch                                                 |
| `feeds_per_fetch_batch`              | 10                                         | Flux fetchés par tour (les moins récents d'abord)                                    |
| `summary_max_tokens`                 | 250                                        | Tokens max générés par résumé (~150-200 mots)                                        |
| `llm_base_url` / `llm_model`         | `localhost:8080/v1` / `ornith-1.5-35b-moe` | llama.cpp, via `LLM_BASE_URL` / `LLM_MODEL` ; en Docker, `host.docker.internal:8080` |
| `editions`                           | 7h / 12h / 19h / 23h                       | Heures des éditions (à implémenter)                                                  |

Fonctionnement (`src/lib/server/llm/`, `src/lib/server/feeds/fetch-loop.ts`) :

- `npm run fetch-loop` : boucle de fetch en continu (toutes les 5 min,
  10 flux par tour en rotation, donc chaque flux revérifié toutes les
  ~55 min). `--once` ne fait qu'un tour. Arrêt propre avec Ctrl+C.
- `npm run summarize` : une passe du worker — prend les articles en file
  (`summary_queue`, priorité = fraîcheur), les résume un par un avec
  llama.cpp (client OpenAI-compatible `/v1/chat/completions`, sans clé,
  1 retry sur erreur réseau / 5xx), écrit le résumé dans
  `articles.summary` et marque l'entrée `done` / `failed`. S'arrête quand
  la file est vide, quand le quota du jour est atteint, quand toutes les
  catégories concernées sont au plafond, ou après 3 échecs LLM consécutifs.
  `--once` ne résume qu'un seul article.
- Le résumé est rédigé dans la langue de l'article (français ou anglais),
  à partir du titre et de l'extrait du flux uniquement.
- La radio réutilisera les résumés déjà générés (intro / transitions
  courtes) au lieu de régénérer des bulletins complets : un bulletin de
  1 500 mots coûterait à lui seul ~100 s de génération.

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

- Flux RSS / Atom : liste finale 108 flux fr/en dans `config/feeds.yaml`,
  ingestion implémentée (`npm run ingest`, fetch continu en rotation,
  déduplication, PostgreSQL). Reste : lancer `fetch-loop` + `summarize`
  en continu sur le serveur (systemd / Docker) et le premier run réel.
- LLM : client llama.cpp (OpenAI-compatible), file priorisée, quota
  120 résumés/jour implémentés (`npm run fetch-loop`, `npm run summarize`).
  Reste : éditions matin / midi / soir + rapport global.
- Radio : bulletins avec Edge TTS, radio personnelle, Kokoro-82M en test futur.
- Illustrations automatiques : sources, licences, approbation.
- Onboarding utilisateur : langues, centres d'intérêt, choix des flux (modifiables après).
- Interface d'inscription / connexion et pages de compte.
- Vérification d'email (transport à choisir) et 2FA / passkeys (plugins Better Auth).
- CI : ajouter un service PostgreSQL pour tester les migrations contre une vraie base.
