# syntax=docker/dockerfile:1
# Nikodindondes — image de production (Node 26 LTS, adapter-node)
# Build multi-étapes : l'image finale ne contient que le build et les
# dépendances de production.

FROM node:26.15.0-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Le build SvelteKit n'a pas besoin d'une vraie base ni d'un vrai secret,
# mais le code serveur les exige à l'import : valeurs factices, jetées après.
ENV BETTER_AUTH_SECRET=build-only-dummy-secret-0123456789abcdef
ENV BETTER_AUTH_URL=http://localhost:3000
ENV DATABASE_URL=postgres://dummy:dummy@localhost:5432/dummy
RUN npm run build
RUN npm prune --omit=dev

FROM node:26.15.0-alpine AS runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/build ./build
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
	CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "build"]
