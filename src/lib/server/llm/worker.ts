import { startOfDayParis, type AppConfig } from '../config';
import type { LlmChatClient } from './client';
import { summarizeArticle } from './client';
import { pickNextItem, type SummaryQueueDb } from './queue';

/** Nombre d'échecs LLM consécutifs avant d'arrêter la passe. */
export const MAX_CONSECUTIVE_FAILURES = 3;

export type SummarizeStopReason = 'quota' | 'queue-empty' | 'categories-capped' | 'llm-failing';

/** Résultat d'une passe du worker de résumés. */
export interface SummarizeResult {
	summarized: number;
	failed: number;
	quotaReached: boolean;
	stopReason: SummarizeStopReason;
	startedAt: Date;
	finishedAt: Date;
}

export interface SummarizeOptions {
	/** Horloge injectable (tests). */
	now?: () => Date;
}

/**
 * Une passe du worker : résume les articles en file, un par un (le
 * serveur llama.cpp tourne en `-np 1`), jusqu'à épuisement de la file ou
 * du quota journalier. Le quota est compté sur le jour calendaire
 * Europe/Paris. Les catégories ayant atteint leur plafond journalier
 * sont sautées (équilibrage). Un échec LLM marque l'entrée `failed`
 * sans planter la passe ; après 3 échecs consécutifs, la passe s'arrête
 * (le serveur est probablement indisponible, inutile de brûler le quota).
 */
export async function runSummarizeOnce(
	db: SummaryQueueDb,
	config: AppConfig,
	llm: LlmChatClient,
	options: SummarizeOptions = {}
): Promise<SummarizeResult> {
	const now = options.now ?? (() => new Date());
	const startedAt = now();
	const dayStart = startOfDayParis(startedAt);
	let summarized = 0;
	let failed = 0;
	let consecutiveFailures = 0;
	let stopReason: SummarizeStopReason = 'queue-empty';

	const doneToday = await db.countDoneToday(dayStart);
	if (doneToday >= config.maxSummariesPerDay) {
		return {
			summarized: 0,
			failed: 0,
			quotaReached: true,
			stopReason: 'quota',
			startedAt,
			finishedAt: now()
		};
	}

	for (;;) {
		const doneSoFar = doneToday + summarized;
		if (doneSoFar >= config.maxSummariesPerDay) {
			stopReason = 'quota';
			break;
		}
		const pending = await db.listPending();
		if (pending.length === 0) {
			break;
		}
		const doneByCategory = await db.countDoneByCategoryToday(dayStart);
		// Les résumés de cette passe sont déjà comptés : `markDone`
		// enregistre `processedAt`, donc la relecture ci-dessus les inclut.
		const next = pickNextItem(pending, doneByCategory, config.maxSummariesPerCategoryPerDay);
		if (!next) {
			stopReason = 'categories-capped';
			break;
		}
		await db.markProcessing(next.queueId, now());
		try {
			const summary = await summarizeArticle(next, llm, config.summaryMaxTokens);
			await db.setArticleSummary(next.articleId, summary);
			await db.markDone(next.queueId, now());
			summarized += 1;
			consecutiveFailures = 0;
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			await db.markFailed(next.queueId, message, now());
			failed += 1;
			consecutiveFailures += 1;
			if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
				stopReason = 'llm-failing';
				break;
			}
		}
	}

	return {
		summarized,
		failed,
		quotaReached: doneToday + summarized >= config.maxSummariesPerDay,
		stopReason,
		startedAt,
		finishedAt: now()
	};
}
