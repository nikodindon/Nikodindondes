#!/usr/bin/env node
/**
 * CLI de résumés LLM : `npm run summarize`.
 *
 * Prend les articles en file (`summary_queue`, priorité décroissante),
 * les résume un par un avec llama.cpp (Ornith 1.5, `-np 1` côté serveur),
 * écrit le résumé dans `articles.summary` et marque l'entrée `done` /
 * `failed`. S'arrête quand la file est vide, quand le quota journalier
 * (120 par défaut, jour Europe/Paris) est atteint, ou après 3 échecs LLM
 * consécutifs.
 *
 * `npm run summarize -- --once` ne résume qu'un seul article (test).
 * Le quota et le modèle se configurent dans `config/nikodindondes.yaml`
 * ou par variables d'environnement (voir `src/lib/server/config.ts`).
 */
import { join } from 'node:path';
import { loadAppConfig, startOfDayParis } from '../src/lib/server/config';
import { createStandaloneDb } from '../src/lib/server/db/standalone';
import { createOpenAiChatClient } from '../src/lib/server/llm/client';
import { createDrizzleSummaryDb } from '../src/lib/server/llm/queue';
import { runSummarizeOnce } from '../src/lib/server/llm/worker';
import { loadDotEnv } from './load-env';

async function main(): Promise<number> {
	loadDotEnv(join(process.cwd(), '.env'));
	const config = loadAppConfig();
	const { pool, db } = createStandaloneDb();
	try {
		const llm = createOpenAiChatClient(config.llmBaseUrl, config.llmModel, {
			timeoutMs: config.llmTimeoutMs
		});
		const once = process.argv.includes('--once');
		if (once) {
			// Une seule passe limitée à 1 résumé : on baisse temporairement
			// le quota à (déjà résumés aujourd'hui + 1).
			const queueDb = createDrizzleSummaryDb(db);
			const doneToday = await queueDb.countDoneToday(startOfDayParis(new Date()));
			const singleConfig = { ...config, maxSummariesPerDay: doneToday + 1 };
			const result = await runSummarizeOnce(queueDb, singleConfig, llm);
			console.log(
				`Résumé --once : ${result.summarized} résumé(s), ${result.failed} échec(s), ` +
					`arrêt : ${result.stopReason}.`
			);
			return result.failed > 0 && result.summarized === 0 ? 1 : 0;
		}
		const result = await runSummarizeOnce(createDrizzleSummaryDb(db), config, llm);
		console.log(
			`Résumés : ${result.summarized} résumé(s), ${result.failed} échec(s), ` +
				`quota atteint : ${result.quotaReached ? 'oui' : 'non'}, ` +
				`arrêt : ${result.stopReason}.`
		);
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
