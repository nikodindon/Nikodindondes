import { auth } from '#lib/server/auth.js';
import type { RequestHandler } from './$types';

/**
 * Point d'entrée HTTP de Better Auth : toutes les routes d'authentification
 * (`/api/auth/sign-up`, `/api/auth/sign-in/email`, `/api/auth/sign-out`,
 * `/api/auth/session`, …) sont servies ici par la librairie.
 * Aucune route d'auth maison : ne pas ajouter de logique ici.
 */
export const GET: RequestHandler = async ({ request }) => auth.handler(request);
export const POST: RequestHandler = async ({ request }) => auth.handler(request);
