import { createAuthClient } from 'better-auth/svelte';
import { BETTER_AUTH_URL } from '$app/env/public';

/** Client Better Auth côté navigateur (Svelte). */
export const authClient = createAuthClient({
	baseURL: BETTER_AUTH_URL
});
