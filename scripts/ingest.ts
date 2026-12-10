#!/usr/bin/env node
/**
 * CLI d'ingestion RSS / Atom : `npm run ingest`.
 *
 * Lit `config/feeds.yaml`, ingère tous les flux dans PostgreSQL
 * (voir `src/lib/server/feeds/ingest.ts`), affiche un résumé et sort en
 * erreur si plus de la moitié des flux échouent. Aucun scheduler ici :
 * l'ingestion est lancée à la main ou par cron système (fréquence prévue :
 * toutes les 30 minutes, voir README).
 *
 * Exécuté avec tsx (hors SvelteKit), donc pas d'import `$app/*` ici :
 * la connexion base passe par `src/lib/server/db/standalone.ts` et
 * `DATABASE_URL` est lu dans `process.env` / `.env`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createDrizzleIngestDb, ingestAll } from '../src/lib/server/feeds/ingest';
import { loadFeedConfig } from '../src/lib/server/feeds/config';
import { createStandaloneDb } from '../src/lib/server/db/standalone';

/** Charge un `.env` minimal (lignes `CLE=valeur`, sans écraser l'existant). */
function loadDotEnv(path: string): void {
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

async function main(): Promise<number> {
	loadDotEnv(join(process.cwd(), '.env'));
	const feeds = loadFeedConfig();
	console.log(`Ingestion de ${feeds.length} flux…`);
	const { pool, db } = createStandaloneDb();
	try {
		const summary = await ingestAll(createDrizzleIngestDb(db), feeds);
		for (const result of summary.results) {
			const status = result.ok ? 'OK  ' : 'ERR ';
			const detail = result.ok
				? `${result.inserted} nouveau(x), ${result.skipped} déjà vu(s)`
				: result.error;
			console.log(`[${status}] ${result.feed.category} ${result.feed.url} — ${detail}`);
		}
		const durationMs = summary.finishedAt.getTime() - summary.startedAt.getTime();
		console.log(
			`Résumé : ${summary.succeeded}/${summary.total} flux OK, ${summary.failed} en erreur, ` +
				`${summary.inserted} article(s) nouveau(x), ${summary.skipped} déjà vu(s), ` +
				`en ${durationMs} ms.`
		);
		if (summary.total > 0 && summary.failed / summary.total > 0.5) {
			console.error('Échec : plus de la moitié des flux ont échoué.');
			return 1;
		}
		return 0;
	} finally {
		await pool.end();
	}
}

try {
	process.exitCode = await main();
} catch (error) {
	console.error(`Erreur : ${error instanceof Error ? error.message : String(error)}`);
	process.exitCode = 1;
}
