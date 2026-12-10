import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.js';
import { listEditions, listRecentArticles } from '#lib/server/editions/store.js';
import { userProfile } from '#lib/server/db/schema.js';
import { eq } from 'drizzle-orm';
import { CATEGORIES } from '#lib/categories.js';

/**
 * Page d'accueil : éditions du jour + dernières actualités résumées.
 * Sans base joignable, la page affiche un état vide propre au lieu de
 * planter (la base n'est pas encore déployée partout).
 */
export const load: PageServerLoad = async ({ locals }) => {
	try {
		const hiddenCategories: string[] = [];
		if (locals.user) {
			const [profile] = await db
				.select()
				.from(userProfile)
				.where(eq(userProfile.userId, locals.user.id))
				.limit(1);
			if (profile) hiddenCategories.push(...profile.hiddenCategories);
		}
		const [editions, articles] = await Promise.all([
			listEditions(db, 20),
			listRecentArticles(db, 30, hiddenCategories)
		]);
		return { editions, articles, categories: CATEGORIES };
	} catch {
		return { editions: [], articles: [], categories: CATEGORIES };
	}
};
