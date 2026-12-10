import { describe, expect, it } from 'vitest';
import { DEFAULT_APP_CONFIG, type AppConfig } from '../config';
import type { LlmChatClient } from './client';
import { FakeSummaryDb } from './test-utils';
import type { PendingItem } from './queue';
import { runSummarizeOnce } from './worker';

const NOW = new Date('2026-12-10T12:00:00Z');

function config(overrides: Partial<AppConfig> = {}): AppConfig {
	return { ...DEFAULT_APP_CONFIG, ...overrides };
}

function pendingItem(articleId: string, category: string, priority = 100): PendingItem {
	return {
		queueId: `q-${articleId}`,
		articleId,
		priority,
		attempts: 0,
		title: `Titre ${articleId}`,
		contentSnippet: 'Extrait à résumer.',
		language: 'fr',
		category,
		publishedAt: new Date('2026-12-10T11:00:00Z'),
		url: `https://example.com/${articleId}`
	};
}

function mockLlm(summary = 'Résumé mocké.'): LlmChatClient & { calls: number } {
	const client = {
		calls: 0,
		chat: (): Promise<string> => {
			client.calls += 1;
			return Promise.resolve(summary);
		}
	};
	return client;
}

describe('runSummarizeOnce', () => {
	it('résume les pending par priorité et écrit le résumé', async () => {
		const db = new FakeSummaryDb();
		db.addPending(pendingItem('a1', 'tech', 100));
		db.addPending(pendingItem('a2', 'france', 900));
		const llm = mockLlm();
		const result = await runSummarizeOnce(db, config(), llm, { now: () => NOW });
		expect(result.summarized).toBe(2);
		expect(result.failed).toBe(0);
		expect(result.stopReason).toBe('queue-empty');
		expect(db.summaries.get('a2')).toBe('Résumé mocké.');
		expect(db.summaries.get('a1')).toBe('Résumé mocké.');
		expect(llm.calls).toBe(2);
	});

	it('ne dépasse pas le quota journalier (pas de 121e résumé)', async () => {
		const db = new FakeSummaryDb();
		for (let i = 0; i < 5; i += 1) {
			db.addPending(pendingItem(`a${i}`, 'tech', 100 - i));
		}
		// 119 déjà résumés aujourd'hui : il ne reste qu'1 place.
		for (let i = 0; i < 119; i += 1) {
			db.doneAt.set(`done-${i}`, {
				category: 'tech',
				processedAt: new Date('2026-12-10T08:00:00Z')
			});
		}
		const llm = mockLlm();
		const result = await runSummarizeOnce(
			db,
			config({ maxSummariesPerDay: 120, maxSummariesPerCategoryPerDay: 200 }),
			llm,
			{ now: () => NOW }
		);
		expect(result.summarized).toBe(1);
		expect(result.quotaReached).toBe(true);
		expect(result.stopReason).toBe('quota');
		expect(llm.calls).toBe(1);
	});

	it('ne fait rien quand le quota du jour est déjà atteint', async () => {
		const db = new FakeSummaryDb();
		db.addPending(pendingItem('a1', 'tech'));
		for (let i = 0; i < 120; i += 1) {
			db.doneAt.set(`done-${i}`, {
				category: 'tech',
				processedAt: new Date('2026-12-10T08:00:00Z')
			});
		}
		const llm = mockLlm();
		const result = await runSummarizeOnce(db, config(), llm, { now: () => NOW });
		expect(result.summarized).toBe(0);
		expect(result.stopReason).toBe('quota');
		expect(llm.calls).toBe(0);
	});

	it('ne compte pas les résumés de la veille dans le quota', async () => {
		const db = new FakeSummaryDb();
		db.addPending(pendingItem('a1', 'tech'));
		// 120 résumés hier (9 déc, avant minuit Paris) : le quota du 10 déc est intact.
		for (let i = 0; i < 120; i += 1) {
			db.doneAt.set(`done-${i}`, {
				category: 'tech',
				processedAt: new Date('2026-12-09T20:00:00Z')
			});
		}
		const llm = mockLlm();
		const result = await runSummarizeOnce(db, config(), llm, { now: () => NOW });
		expect(result.summarized).toBe(1);
		expect(result.quotaReached).toBe(false);
	});

	it('respecte le plafond par catégorie', async () => {
		const db = new FakeSummaryDb();
		db.addPending(pendingItem('tech-1', 'tech', 900));
		db.addPending(pendingItem('france-1', 'france', 800));
		// 6 résumés tech déjà faits aujourd'hui.
		for (let i = 0; i < 6; i += 1) {
			db.doneAt.set(`done-${i}`, {
				category: 'tech',
				processedAt: new Date('2026-12-10T08:00:00Z')
			});
		}
		const llm = mockLlm();
		const result = await runSummarizeOnce(db, config(), llm, { now: () => NOW });
		expect(result.summarized).toBe(1);
		expect(db.summaries.has('france-1')).toBe(true);
		expect(db.summaries.has('tech-1')).toBe(false);
		expect(result.stopReason).toBe('categories-capped');
	});

	it('marque failed sur échec LLM sans planter, et s’arrête après 3 échecs', async () => {
		const db = new FakeSummaryDb();
		for (let i = 0; i < 4; i += 1) {
			db.addPending(pendingItem(`a${i}`, 'tech', 100 - i));
		}
		const failing: LlmChatClient = {
			chat: (): Promise<string> => Promise.reject(new Error('LLM indisponible'))
		};
		const result = await runSummarizeOnce(db, config(), failing, { now: () => NOW });
		expect(result.summarized).toBe(0);
		expect(result.failed).toBe(3);
		expect(result.stopReason).toBe('llm-failing');
		// Le 4e article n'a pas été tenté.
		expect(db.queued.get('a3')?.status).toBe('pending');
	});
});
