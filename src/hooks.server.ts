import type { Handle } from '@sveltejs/kit/hooks';
import { auth } from '#lib/server/auth.js';

/**
 * Résout la session Better Auth sur chaque requête serveur et l'expose
 * dans `event.locals` (utilisateur + session, ou null si non connecté).
 */
export const handle: Handle = async ({ event, resolve }) => {
	const session = await auth.api.getSession({ headers: event.request.headers });
	event.locals.user = session?.user ?? null;
	event.locals.session = session?.session ?? null;
	return resolve(event);
};
