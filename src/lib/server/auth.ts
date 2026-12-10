import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { BETTER_AUTH_SECRET } from '$app/env/private';
import { BETTER_AUTH_URL } from '$app/env/public';
import { db } from './db/index.js';
import * as schema from './db/schema.js';

/**
 * Better Auth — Nikodindondes.
 *
 * - Email / mot de passe uniquement pour le socle (pas d'OAuth pour l'instant).
 * - Sessions persistées en PostgreSQL via l'adaptateur Drizzle (jamais en
 *   mémoire : un redémarrage ne doit pas déconnecter les utilisateurs).
 * - `BETTER_AUTH_SECRET` est validé dans `src/env.ts` (≥ 32 caractères) :
 *   aucun secret par défaut, aucun secret en dur dans le code.
 * - Vérification d'email désactivée pour le socle : aucun envoi d'email
 *   n'est configuré pour l'instant (voir README, « Reste à décider »).
 *   L'activation passera par `requireEmailVerification: true` + un
 *   transport email, dans une étape dédiée.
 */
export const auth = betterAuth({
	secret: BETTER_AUTH_SECRET,
	baseURL: BETTER_AUTH_URL,
	database: drizzleAdapter(db, {
		provider: 'pg',
		schema: {
			user: schema.user,
			session: schema.session,
			account: schema.account,
			verification: schema.verification
		}
	}),
	emailAndPassword: {
		enabled: true,
		requireEmailVerification: false
	},
	session: {
		expiresIn: 60 * 60 * 24 * 7, // 7 jours
		updateAge: 60 * 60 * 24 // 1 jour
	}
});
