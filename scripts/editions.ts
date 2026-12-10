#!/usr/bin/env node
/**
 * CLI des éditions : `npm run editions`.
 *
 * Génère l'édition due selon l'heure Europe/Paris (matin 7h, midi 12h,
 * soir 19h, global 23h), dans les deux langues (fr, en), à partir des
 * résumés du jour. Une édition déjà publiée n'est pas régénérée, sauf
 * avec `--force`.
 *
 * Forcer une édition précise :
 * `npm run editions -- --type noon --date 2026-12-10`
 * `npm run editions -- --type daily --date 2026-12-10 --force`
 */
import { join } from 'node:path';
import { loadAppConfig } from '../src/lib/server/config';
import { createStandaloneDb } from '../src/lib/server/db/standalone';
import { createDrizzleEditionDb } from '../src/lib/server/editions/store';
import { generateEdition } from '../src/lib/server/editions/generate';
import { createOpenAiChatClient } from '../src/lib/server/llm/client';
import { todayParis } from '../src/lib/editions';
import type { EditionType } from '../src/lib/editions';
import { loadDotEnv } from './load-env';

function parseArg(name: string): string | undefined {
	const index = process.argv.indexOf(`--${name}`);
	return index >= 0 ? process.argv[index + 1] : undefined;
}

/** Type d'édition due à l'instant donné (la plus récente dont l'heure est passée). */
export function dueEditionType(
	config: { editions: { name: string; hour: number }[] },
	now: Date
): EditionType | null {
	const parisHour = Number(
		new Intl.DateTimeFormat('en-GB', {
			timeZone: 'Europe/Paris',
			hour: 'numeric',
			hour12: false
		}).format(now)
	);
	const due = config.editions
		.filter((edition) => edition.hour <= parisHour)
		.sort((a, b) => b.hour - a.hour)[0];
	return (due?.name as EditionType | undefined) ?? null;
}

async function main(): Promise<number> {
	loadDotEnv(join(process.cwd(), '.env'));
	const config = loadAppConfig();
	const typeArg = parseArg('type');
	const dateArg = parseArg('date');
	const force = process.argv.includes('--force');
	const now = new Date();
	const date = dateArg ?? todayParis(now);
	const type = (typeArg as EditionType | undefined) ?? dueEditionType(config, now);
	if (!type) {
		console.log('Aucune édition due pour le moment (la première est à 7h, Europe/Paris).');
		return 0;
	}
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
		throw new Error(`Date invalide : « ${date} » (attendu YYYY-MM-DD).`);
	}

	const { pool, db } = createStandaloneDb();
	try {
		const llm = createOpenAiChatClient(config.llmBaseUrl, config.llmModel, {
			timeoutMs: config.llmTimeoutMs
		});
		const editionDb = createDrizzleEditionDb(db);
		let generated = 0;
		for (const language of ['fr', 'en'] as const) {
			const result = await generateEdition(editionDb, config, llm, type, date, language, {
				force
			});
			if (!result) {
				console.log(
					`[${language}] ${type} ${date} : aucune matière (aucun résumé, aucune édition).`
				);
				continue;
			}
			console.log(
				`[${language}] ${type} ${date} : ${result.reused ? 'déjà publiée, réutilisée' : 'générée'} — « ${result.record.title} » (${result.articlesUsed} article(s)).`
			);
			if (!result.reused) generated += 1;
		}
		console.log(`Éditions générées : ${generated}.`);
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
