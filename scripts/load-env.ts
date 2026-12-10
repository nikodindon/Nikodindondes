import { existsSync, readFileSync } from 'node:fs';

/**
 * Charge un `.env` minimal (lignes `CLE=valeur`, sans écraser les
 * variables déjà définies dans l'environnement). Partagé par les scripts
 * CLI (`scripts/ingest.ts`, `scripts/fetch-loop.ts`, `scripts/summarize.ts`),
 * exécutés avec tsx hors SvelteKit.
 */
export function loadDotEnv(path: string): void {
	if (!existsSync(path)) return;
	for (const line of readFileSync(path, 'utf-8').split('\n')) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
		const eqIndex = trimmed.indexOf('=');
		const key = trimmed.slice(0, eqIndex).trim();
		const value = trimmed.slice(eqIndex + 1).trim();
		if (key && !(key in process.env)) {
			process.env[key] = value;
		}
	}
}
