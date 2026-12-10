#!/usr/bin/env node
/**
 * CLI d'ingestion RSS / Atom : `npm run ingest`.
 *
 * Lit `config/feeds.yaml`, ingère tous les flux dans PostgreSQL
 * (voir `src/lib/server/feeds/ingest.ts`), met en file de résumé les
 * articles nouveaux, affiche un résumé et sort en erreur si plus de la
 * moitié des flux échouent. Ingestion complète en une passe : pour le
 * fetch en continu en rotation, utiliser `npm run fetch-loop` à la place.
 *
 * Exécuté avec tsx (hors SvelteKit), donc pas d'import `$app/*` ici :
 * la connexion base passe par `src/lib/server/db/standalone.ts` et
 * `DATABASE_URL` est lu dans `process.env` / `.env`.
 */
import { join } from 'node:path';
import { createStandaloneDb } from '../src/lib/server/db/standalone';
import { loadFeedConfig } from '../src/lib/server/feeds/config';
import { createDrizzleIngestDb, ingestAll } from '../src/lib/server/feeds/ingest';
import { createDrizzleSummaryDb, enqueueArticles } from '../src/lib/server/llm/queue';
import { loadDotEnv } from './load-env';

async function main(): Promise<number> {
	loadDotEnv(join(process.cwd(), '.env'));
	const feeds = loadFeedConfig();
	console.log(`Ingestion de ${feeds.length} flux…`);
	const { pool, db } = createStandaloneDb();
	try {
		const summary = await ingestAll(createDrizzleIngestDb(db), feeds);
		const enqueued = await enqueueArticles(
			createDrizzleSummaryDb(db),
			summary.insertedArticles,
			new Date()
		);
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
				`${enqueued} mis en file de résumé, en ${durationMs} ms.`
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
