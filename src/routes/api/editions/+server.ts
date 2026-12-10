import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '#lib/server/db/index.js';
import { listEditions } from '#lib/server/editions/store.js';
import { isEditionType } from '#lib/editions.js';

/**
 * API publique (lecture) des éditions : `GET /api/editions?type=&date=&lang=`.
 * Sans base joignable, retourne une liste vide au lieu de planter.
 */
export const GET: RequestHandler = async ({ url }) => {
	const type = url.searchParams.get('type');
	const date = url.searchParams.get('date');
	const lang = url.searchParams.get('lang');
	try {
		const editions = await listEditions(db, 50, lang === 'fr' || lang === 'en' ? lang : undefined);
		const filtered = editions.filter((edition) => {
			if (type && isEditionType(type) && edition.type !== type) return false;
			if (date && edition.date !== date) return false;
			return true;
		});
		return json({ editions: filtered });
	} catch {
		return json({ editions: [] });
	}
};
