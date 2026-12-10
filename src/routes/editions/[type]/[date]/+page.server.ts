import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.js';
import { createDrizzleEditionDb, getArticlesByIds } from '#lib/server/editions/store.js';
import { parseEditionType } from '#lib/editions.js';

/** Lecture d'une édition : contenu + articles utilisés. */
export const load: PageServerLoad = async ({ params, url }) => {
	const type = parseEditionType(params.type);
	const date = params.date;
	const language = url.searchParams.get('lang') === 'en' ? 'en' : 'fr';
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
		error(404, 'Édition introuvable');
	}
	try {
		const edition = await createDrizzleEditionDb(db).getEdition(type, date, language);
		if (!edition) error(404, 'Édition introuvable');
		const articles = await getArticlesByIds(db, edition.articleIds);
		return { edition, articles };
	} catch (err) {
		if (err && typeof err === 'object' && 'status' in err) throw err;
		error(404, 'Édition introuvable');
	}
};
