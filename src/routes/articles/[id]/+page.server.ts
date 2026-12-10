import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.js';
import { getArticleById } from '#lib/server/editions/store.js';

/** Lecture d'un article : résumé + lien vers l'original. */
export const load: PageServerLoad = async ({ params }) => {
	try {
		const article = await getArticleById(db, params.id);
		if (!article) error(404, 'Article introuvable');
		return { article };
	} catch (err) {
		if (err && typeof err === 'object' && 'status' in err) throw err;
		error(404, 'Article introuvable');
	}
};
