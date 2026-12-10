import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { db } from '#lib/server/db/index.js';
import { userProfile } from '#lib/server/db/schema.js';
import { eq } from 'drizzle-orm';
import { CATEGORIES } from '#lib/categories.js';
import { parseLocale, parseTheme } from '#lib/profile.js';

/** Page de compte : préférences (langue, thème, catégories masquées). */
export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) redirect(303, '/connexion');
	const [profile] = await db
		.select()
		.from(userProfile)
		.where(eq(userProfile.userId, locals.user.id))
		.limit(1);
	return {
		user: locals.user,
		profile: profile
			? {
					locale: profile.locale,
					theme: profile.theme,
					hiddenCategories: profile.hiddenCategories
				}
			: { locale: 'fr', theme: 'system', hiddenCategories: [] as string[] },
		categories: CATEGORIES
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { message: 'Non connecté.' });
		const form = await request.formData();
		const localeEntry = form.get('locale');
		const locale = parseLocale(typeof localeEntry === 'string' ? localeEntry : null);
		const themeEntry = form.get('theme');
		const theme = parseTheme(typeof themeEntry === 'string' ? themeEntry : null);
		const hiddenCategories = form
			.getAll('hiddenCategories')
			.filter((value): value is string => typeof value === 'string')
			.filter((value) => CATEGORIES.some((c) => c.id === value));
		await db
			.insert(userProfile)
			.values({ userId: locals.user.id, locale, theme, hiddenCategories })
			.onConflictDoUpdate({
				target: userProfile.userId,
				set: { locale, theme, hiddenCategories, updatedAt: new Date() }
			});
		return { success: true };
	}
};
