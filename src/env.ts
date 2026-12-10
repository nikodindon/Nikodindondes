import { defineEnvVars } from '@sveltejs/kit/env';

/**
 * Variables d'environnement explicites (SvelteKit 3).
 *
 * Chaque variable utilisée par l'application est déclarée ici : elle est
 * lue à l'exécution (jamais figée au build, sauf `static: true` — à ne
 * jamais mettre sur un secret) et validée au démarrage de l'application.
 * Les variables publiques sont les seules visibles côté navigateur.
 */
export const variables = defineEnvVars({
	DATABASE_URL: {
		description: 'URL de connexion PostgreSQL',
		schema: (value) => {
			if (!value) throw new Error('DATABASE_URL manquant. Voir .env.example.');
			return value;
		}
	},
	BETTER_AUTH_SECRET: {
		description: 'Secret Better Auth (≥ 32 caractères, aléatoire)',
		schema: (value) => {
			if (!value || value.length < 32) {
				throw new Error('BETTER_AUTH_SECRET manquant ou trop court (≥ 32 caractères).');
			}
			return value;
		}
	},
	BETTER_AUTH_URL: {
		public: true,
		description: "URL publique de l'application (utilisée par Better Auth)",
		schema: (value) => value ?? 'http://localhost:5173'
	}
});
