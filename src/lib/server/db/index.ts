import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { DATABASE_URL } from '$app/env/private';
import * as schema from './schema';

/**
 * Pool PostgreSQL + client Drizzle.
 *
 * `DATABASE_URL` est lu à l'exécution via `src/env.ts` (jamais au build) :
 * le pool ne se connecte qu'à la première requête, donc l'import du module
 * ne casse pas un `vite build` sans base disponible. Toute requête sans base
 * configurée échouera avec une erreur de connexion explicite.
 */
export const pool = new Pool({
	connectionString: DATABASE_URL,
	max: 10
});

export const db = drizzle(pool, { schema });
