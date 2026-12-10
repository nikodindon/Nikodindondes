import { describe, expect, it } from 'vitest';
import { computePriority, enqueueArticles, pickNextItem, type PendingItem } from './queue';
import { FakeSummaryDb } from './test-utils';

const NOW = new Date('2026-12-10T12:00:00Z');

function pendingItem(overrides: Partial<PendingItem> & { articleId: string }): PendingItem {
	return {
		queueId: `q-${overrides.articleId}`,
		priority: 100,
		attempts: 0,
		title: 'Titre',
		contentSnippet: 'Extrait.',
		language: 'fr',
		category: 'tech',
		publishedAt: new Date('2026-12-10T11:00:00Z'),
		url: `https://example.com/${overrides.articleId}`,
		...overrides
	};
}

describe('computePriority', () => {
	it('donne un score élevé aux articles frais, 0 après 24 h', () => {
		const fresh = computePriority(
			{ id: 'a', category: 'tech', publishedAt: new Date('2026-12-10T11:50:00Z'), fetchedAt: NOW },
			NOW
		);
		const old = computePriority(
			{ id: 'b', category: 'tech', publishedAt: new Date('2026-12-09T11:00:00Z'), fetchedAt: NOW },
			NOW
		);
		expect(fresh).toBe(1430);
		expect(old).toBe(0);
		expect(fresh).toBeGreaterThan(old);
	});

	it('utilise la date de fetch quand la publication est absente', () => {
		const priority = computePriority(
			{ id: 'c', category: 'tech', publishedAt: null, fetchedAt: new Date('2026-12-10T11:00:00Z') },
			NOW
		);
		expect(priority).toBe(1380);
	});
});

describe('pickNextItem', () => {
	it('prend le plus prioritaire et saute les catégories au plafond', () => {
		const items = [
			pendingItem({ articleId: 'tech-1', priority: 900, category: 'tech' }),
			pendingItem({ articleId: 'france-1', priority: 800, category: 'france' }),
			pendingItem({ articleId: 'tech-2', priority: 700, category: 'tech' })
		];
		const done = new Map([['tech', 6]]);
		expect(pickNextItem(items, done, 6)?.articleId).toBe('france-1');
	});

	it('retourne null si toutes les catégories sont au plafond', () => {
		const items = [pendingItem({ articleId: 'tech-1', priority: 900, category: 'tech' })];
		expect(pickNextItem(items, new Map([['tech', 6]]), 6)).toBeNull();
	});

	it('retourne null si la file est vide', () => {
		expect(pickNextItem([], new Map(), 6)).toBeNull();
	});
});

describe('enqueueArticles', () => {
	it('met en file les nouveaux articles, une seule fois chacun', async () => {
		const db = new FakeSummaryDb();
		const articles = [
			{ id: 'a1', category: 'tech', publishedAt: new Date('2026-12-10T11:00:00Z'), fetchedAt: NOW },
			{ id: 'a2', category: 'france', publishedAt: null, fetchedAt: NOW }
		];
		expect(await enqueueArticles(db, articles, NOW)).toBe(2);
		expect(await enqueueArticles(db, articles, NOW)).toBe(0);
		expect(db.queued.size).toBe(2);
	});
});
