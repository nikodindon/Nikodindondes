import { describe, expect, it } from 'vitest';
import { feedCategories, loadFeedConfig } from './config';

describe('loadFeedConfig', () => {
	it('lit les 108 flux de config/feeds.yaml, 22 catégories, fr/en seulement', () => {
		const feeds = loadFeedConfig();
		expect(feeds).toHaveLength(108);
		expect(feedCategories(feeds)).toHaveLength(22);
		expect(feeds.every((feed) => feed.language === 'fr' || feed.language === 'en')).toBe(true);
		expect(new Set(feeds.map((feed) => feed.url)).size).toBe(feeds.length);
		expect(feeds.every((feed) => feed.url.startsWith('https://'))).toBe(true);
		expect(feeds.every((feed) => feed.category.length > 0)).toBe(true);
	});

	it('compte environ 6 flux par catégorie', () => {
		const feeds = loadFeedConfig();
		const counts = new Map<string, number>();
		for (const feed of feeds) {
			counts.set(feed.category, (counts.get(feed.category) ?? 0) + 1);
		}
		expect(Math.max(...counts.values())).toBeLessThanOrEqual(7);
		expect(Math.min(...counts.values())).toBeGreaterThanOrEqual(2);
	});
});

describe('feedCategories', () => {
	it('trie et déduplique les catégories', () => {
		expect(
			feedCategories([
				{ category: 'tech', url: 'https://example.com/a', language: 'en' },
				{ category: 'france', url: 'https://example.com/b', language: 'fr' },
				{ category: 'tech', url: 'https://example.com/c', language: 'en' }
			])
		).toEqual(['france', 'tech']);
	});
});
