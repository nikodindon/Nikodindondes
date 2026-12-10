import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

/**
 * Connexion PostgreSQL autonome, sans `$app/env` : utilisée par le script CLI
 * `scripts/ingest.ts` (exécuté avec tsx, hors SvelteKit). L'application web,
 * elle, utilise `src/lib/server/db/index.ts`.
 *
 * `DATABASE_URL` est lu dans `process.env` à l'appel : le CLI charge le
 * `.env` avant d'appeler cette fonction.
 */
export function createStandaloneDb() {
	const connectionString = process.env.DATABASE_URL;
	if (!connectionString) {
		throw new Error('DATABASE_URL manquant. Voir .env.example.');
	}
	const pool = new Pool({ connectionString, max: 5 });
	return { pool, db: drizzle(pool, { schema }) };
}
