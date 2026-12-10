import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.js';
import { listEditions } from '#lib/server/editions/store.js';

/** Liste des éditions publiées, sans base → liste vide propre. */
export const load: PageServerLoad = async () => {
	try {
		return { editions: await listEditions(db, 40) };
	} catch {
		return { editions: [] };
	}
};
