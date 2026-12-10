// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			/** Utilisateur connecté (Better Auth), ou null. */
			user: {
				id: string;
				name: string;
				email: string;
				emailVerified: boolean;
			} | null;
			/** Session active (Better Auth), ou null. */
			session: {
				id: string;
				userId: string;
				expiresAt: Date;
			} | null;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
