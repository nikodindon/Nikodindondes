import { describe, expect, it } from 'vitest';
import { DEFAULT_APP_CONFIG, type AppConfig } from '../config';
import type { FeedConfig } from './config';
import { fetchLoopOnce, selectNextFeeds } from './fetch-loop';
import type { IngestDb, ParsedArticle } from './ingest';
import { FakeSummaryDb } from '../llm/test-utils';

function rssFor(feedUrl: string): string {
	const slug = feedUrl.replace(/[^a-z0-9]/gi, '-');
	return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Journal Exemple</title>
    <link>https://example.com</link>
    <item>
      <title>Article frais ${slug}</title>
      <link>https://example.com/${slug}</link>
      <guid>https://example.com/${slug}</guid>
      <pubDate>Thu, 10 Dec 2026 11:00:00 GMT</pubDate>
      <description>Un article frais.</description>
    </item>
  </channel>
</rss>`;
}

function mockFetchByFeed(url: string): Promise<Response> {
	return Promise.resolve(
		new Response(rssFor(url), { status: 200, headers: { 'Content-Type': 'application/rss+xml' } })
	);
}

/** Fausse base d'ingestion en mémoire (réutilise les règles de déduplication). */
class FakeFetchDb implements IngestDb {
	readonly articles = new Map<string, string>();
	readonly feedStates = new Map<string, Date | null>();

	upsertFeed(feed: FeedConfig): Promise<{ id: string }> {
		if (!this.feedStates.has(feed.url)) this.feedStates.set(feed.url, null);
		return Promise.resolve({ id: `feed-${feed.url}` });
	}

	insertArticleIfNew(
		article: ParsedArticle & { feedId: string; language: 'fr' | 'en'; category: string }
	): Promise<string | null> {
		if (this.articles.has(article.url)) return Promise.resolve(null);
		const id = `article-${this.articles.size + 1}`;
		this.articles.set(article.url, id);
		return Promise.resolve(id);
	}

	markFeedFetched(feedId: string, error: string | null, now: Date): Promise<void> {
		const url = feedId.replace('feed-', '');
		this.feedStates.set(url, now);
		return Promise.resolve();
	}

	listFeedStates(): Promise<{ url: string; lastFetchedAt: Date | null }[]> {
		return Promise.resolve(
			[...this.feedStates.entries()].map(([url, lastFetchedAt]) => ({ url, lastFetchedAt }))
		);
	}
}

const FEEDS: FeedConfig[] = [
	{ category: 'tech', url: 'https://example.com/a.xml', language: 'en' },
	{ category: 'tech', url: 'https://example.com/b.xml', language: 'en' },
	{ category: 'france', url: 'https://example.com/c.xml', language: 'fr' }
];

function config(overrides: Partial<AppConfig> = {}): AppConfig {
	return { ...DEFAULT_APP_CONFIG, ...overrides };
}

describe('selectNextFeeds', () => {
	it('prend les flux jamais fetchés d’abord, puis les plus anciens', () => {
		const states = [
			{ url: 'https://example.com/a.xml', lastFetchedAt: new Date('2026-12-10T10:00:00Z') },
			{ url: 'https://example.com/b.xml', lastFetchedAt: null },
			{ url: 'https://example.com/c.xml', lastFetchedAt: new Date('2026-12-10T08:00:00Z') }
		];
		const batch = selectNextFeeds(FEEDS, states, 2);
		expect(batch.map((feed) => feed.url)).toEqual([
			'https://example.com/b.xml',
			'https://example.com/c.xml'
		]);
	});

	it('limite le lot à la taille demandée', () => {
		expect(selectNextFeeds(FEEDS, [], 1)).toHaveLength(1);
		expect(selectNextFeeds(FEEDS, [], 10)).toHaveLength(3);
	});
});

describe('fetchLoopOnce', () => {
	it('fetche un lot, ingère et met les nouveaux articles en file', async () => {
		const ingestDb = new FakeFetchDb();
		const queueDb = new FakeSummaryDb();
		const fetchFn = mockFetchByFeed;
		const result = await fetchLoopOnce(
			ingestDb,
			queueDb,
			FEEDS,
			config({ feedsPerFetchBatch: 2 }),
			{
				fetchFn,
				now: () => new Date('2026-12-10T12:00:00Z')
			}
		);
		expect(result.ingest.total).toBe(2);
		expect(result.ingest.inserted).toBe(2);
		expect(result.enqueued).toBe(2);
		expect(queueDb.queued.size).toBe(2);
	});

	it('un deuxième tour reprend les flux les moins récents, sans réinsérer', async () => {
		const ingestDb = new FakeFetchDb();
		const queueDb = new FakeSummaryDb();
		const fetchFn = mockFetchByFeed;
		const now = new Date('2026-12-10T12:00:00Z');
		const options = { fetchFn, now: () => now };
		const first = await fetchLoopOnce(
			ingestDb,
			queueDb,
			FEEDS,
			config({ feedsPerFetchBatch: 2 }),
			options
		);
		expect(first.ingest.inserted).toBe(2);
		// Le 2e tour prend le 3e flux (jamais fetché) + un flux déjà fetché.
		const second = await fetchLoopOnce(
			ingestDb,
			queueDb,
			FEEDS,
			config({ feedsPerFetchBatch: 2 }),
			options
		);
		expect(second.ingest.total).toBe(2);
		expect(second.ingest.inserted).toBe(1);
		expect(second.enqueued).toBe(1);
	});
});
