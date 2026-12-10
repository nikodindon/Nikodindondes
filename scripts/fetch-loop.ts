#!/usr/bin/env node
/**
 * CLI de fetch en continu : `npm run fetch-loop`.
 *
 * Boucle sans fin : toutes les `fetch_interval_minutes` (5 par défaut),
 * fetche un lot de `feeds_per_fetch_batch` flux (10 par défaut, les moins
 * récemment fetchés d'abord), ingère les nouveaux articles et les met en
 * file de résumé. Avec 108 flux, chaque flux est revérifié environ toutes
 * les 55 minutes. Le LLM n'est pas appelé ici : c'est `npm run summarize`
 * qui consomme la file, dans la limite du quota journalier.
 *
 * `npm run fetch-loop -- --once` ne fait qu'un seul tour (test).
 * Arrêt propre avec Ctrl+C (SIGINT / SIGTERM).
 */
import { join } from 'node:path';
import { loadAppConfig } from '../src/lib/server/config';
import { createStandaloneDb } from '../src/lib/server/db/standalone';
import { loadFeedConfig } from '../src/lib/server/feeds/config';
import { fetchLoopOnce } from '../src/lib/server/feeds/fetch-loop';
import { createDrizzleIngestDb } from '../src/lib/server/feeds/ingest';
import { createDrizzleSummaryDb } from '../src/lib/server/llm/queue';
import { loadDotEnv } from './load-env';

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function main(): Promise<number> {
	loadDotEnv(join(process.cwd(), '.env'));
	const config = loadAppConfig();
	const feeds = loadFeedConfig();
	const { pool, db } = createStandaloneDb();
	const once = process.argv.includes('--once');
	let stop = false;
	const onSignal = (): void => {
		stop = true;
	};
	process.on('SIGINT', onSignal);
	process.on('SIGTERM', onSignal);
	try {
		for (;;) {
			const startedAt = new Date();
			const { ingest, enqueued } = await fetchLoopOnce(
				createDrizzleIngestDb(db),
				createDrizzleSummaryDb(db),
				feeds,
				config
			);
			console.log(
				`[${startedAt.toISOString()}] Tour fetch : ${ingest.succeeded}/${ingest.total} flux OK, ` +
					`${ingest.inserted} article(s) nouveau(x), ${enqueued} mis en file.`
			);
			if (once || stop) break;
			const intervalMs = config.fetchIntervalMinutes * 60_000;
			const elapsedMs = Date.now() - startedAt.getTime();
			await sleep(Math.max(0, intervalMs - elapsedMs));
			if (stop) break;
		}
		return 0;
	} finally {
		process.off('SIGINT', onSignal);
		process.off('SIGTERM', onSignal);
		await pool.end();
	}
}

try {
	process.exitCode = await main();
} catch (error) {
	console.error(`Erreur : ${error instanceof Error ? error.message : String(error)}`);
	process.exitCode = 1;
}
