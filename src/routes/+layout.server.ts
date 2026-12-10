import type { LayoutServerLoad } from './$types';

/** Expose l'utilisateur connecté aux pages (ou null). */
export const load: LayoutServerLoad = ({ locals }) => {
	return { user: locals.user };
};
