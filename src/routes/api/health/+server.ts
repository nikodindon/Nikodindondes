import { json } from '@sveltejs/kit';
import { pool } from '#lib/server/db/index.js';
import type { RequestHandler } from './$types';

/**
 * Santé de l'application : répond 200 si le serveur tourne et que
 * PostgreSQL répond, 503 sinon. Utilisé par le healthcheck Docker.
 * Ne renvoie aucune donnée sensible.
 */
export const GET: RequestHandler = async () => {
	try {
		await pool.query('SELECT 1');
		return json({ status: 'ok', database: 'ok' });
	} catch {
		return json({ status: 'degraded', database: 'unreachable' }, { status: 503 });
	}
};
