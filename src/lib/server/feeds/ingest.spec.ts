import { describe, expect, it } from 'vitest';
import type { FeedConfig } from './config';
import {
	computeArticleHash,
	ingestAll,
	parseFeedXml,
	stripHtml,
	type IngestDb,
	type ParsedArticle
} from './ingest';

const RSS_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Journal Exemple</title>
    <link>https://example.com</link>
    <item>
      <title>Premier article</title>
      <link>https://example.com/premier</link>
      <guid>https://example.com/premier</guid>
      <pubDate>Thu, 10 Dec 2026 09:00:00 GMT</pubDate>
      <description><![CDATA[<p>Un <b>premier</b> article de test.</p>]]></description>
    </item>
    <item>
      <title>Deuxième article</title>
      <link>https://example.com/deuxieme</link>
      <guid>guid-deuxieme</guid>
      <pubDate>Thu, 10 Dec 2026 10:30:00 GMT</pubDate>
      <description>Un deuxième article.</description>
    </item>
  </channel>
</rss>`;

const ATOM_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Flux Atom Exemple</title>
  <entry>
    <title>Entrée Atom</title>
    <link href="https://example.com/atom-1"/>
    <id>atom-1</id>
    <updated>2026-12-10T08:00:00Z</updated>
    <summary>Résumé de l'entrée Atom.</summary>
  </entry>
  <entry>
    <title>Entrée sans lien ni titre complet</title>
    <id>atom-2</id>
    <updated>2026-12-10T09:00:00Z</updated>
  </entry>
</feed>`;

/** Fausse base en mémoire : mêmes règles que la vraie (unicité URL + hash). */
class FakeIngestDb implements IngestDb {
	readonly articles: (ParsedArticle & {
		feedId: string;
		language: string;
		category: string;
		id?: string;
	})[] = [];
	readonly feedIds = new Map<string, string>();
	readonly feedErrors = new Map<string, string | null>();

	upsertFeed(feed: FeedConfig): Promise<{ id: string }> {
		const existing = this.feedIds.get(feed.url);
		if (existing) return Promise.resolve({ id: existing });
		const id = `feed-${this.feedIds.size + 1}`;
		this.feedIds.set(feed.url, id);
		return Promise.resolve({ id });
	}

	insertArticleIfNew(
		article: ParsedArticle & { feedId: string; language: 'fr' | 'en'; category: string }
	): Promise<string | null> {
		const duplicate = this.articles.some(
			(existing) => existing.url === article.url || existing.hash === article.hash
		);
		if (duplicate) return Promise.resolve(null);
		const id = `article-${this.articles.length + 1}`;
		this.articles.push({ ...article, id });
		return Promise.resolve(id);
	}

	listFeedStates(): Promise<{ url: string; lastFetchedAt: Date | null }[]> {
		return Promise.resolve([...this.feedIds.keys()].map((url) => ({ url, lastFetchedAt: null })));
	}

	markFeedFetched(feedId: string, error: string | null): Promise<void> {
		this.feedErrors.set(feedId, error);
		return Promise.resolve();
	}
}

const OK_FEED: FeedConfig = { category: 'tech', url: 'https://example.com/ok.xml', language: 'fr' };
const FAIL_FEED: FeedConfig = {
	category: 'tech',
	url: 'https://example.com/ko.xml',
	language: 'en'
};

function mockFetcher(xmlByUrl: Record<string, string>): (url: string) => Promise<Response> {
	return (url: string): Promise<Response> => {
		const xml = xmlByUrl[url];
		if (xml === undefined) return Promise.resolve(new Response('Not found', { status: 404 }));
		return Promise.resolve(
			new Response(xml, { status: 200, headers: { 'Content-Type': 'application/rss+xml' } })
		);
	};
}

describe('parseFeedXml', () => {
	it('parse un flux RSS : titres, liens, dates, extraits sans HTML', async () => {
		const articles = await parseFeedXml(RSS_SAMPLE);
		expect(articles).toHaveLength(2);
		expect(articles[0].title).toBe('Premier article');
		expect(articles[0].link).toBe('https://example.com/premier');
		expect(articles[0].publishedAt?.toISOString()).toBe('2026-12-10T09:00:00.000Z');
		expect(articles[0].contentSnippet).toContain('premier article de test');
		expect(articles[0].contentSnippet).not.toContain('<b>');
		expect(articles[1].guid).toBe('guid-deuxieme');
		expect(articles[1].publishedAt?.toISOString()).toBe('2026-12-10T10:30:00.000Z');
	});

	it('parse un flux Atom et ignore les entrées sans lien', async () => {
		const articles = await parseFeedXml(ATOM_SAMPLE);
		expect(articles).toHaveLength(1);
		expect(articles[0].title).toBe('Entrée Atom');
		expect(articles[0].link).toBe('https://example.com/atom-1');
		expect(articles[0].guid).toBe('atom-1');
		expect(articles[0].publishedAt?.toISOString()).toBe('2026-12-10T08:00:00.000Z');
		expect(articles[0].contentSnippet).toBe("Résumé de l'entrée Atom.");
	});
});

describe('computeArticleHash / stripHtml', () => {
	it('est déterministe et dépend du titre et du lien', () => {
		expect(computeArticleHash('Titre', 'https://example.com/a')).toBe(
			computeArticleHash('Titre', 'https://example.com/a')
		);
		expect(computeArticleHash('Titre', 'https://example.com/a')).not.toBe(
			computeArticleHash('Titre', 'https://example.com/b')
		);
		expect(computeArticleHash('Titre', 'https://example.com/a')).not.toBe(
			computeArticleHash('Autre', 'https://example.com/a')
		);
	});

	it('enlève le HTML et normalise les espaces', () => {
		expect(stripHtml('<p>Bonjour   <b>le monde</b></p>')).toBe('Bonjour le monde');
		expect(stripHtml('Texte &amp; suite')).toBe('Texte & suite');
	});
});

describe('ingestAll', () => {
	it('ingère un flux OK et continue malgré un flux en 404', async () => {
		const db = new FakeIngestDb();
		const summary = await ingestAll(db, [OK_FEED, FAIL_FEED], {
			fetchFn: mockFetcher({ [OK_FEED.url]: RSS_SAMPLE })
		});
		expect(summary.total).toBe(2);
		expect(summary.succeeded).toBe(1);
		expect(summary.failed).toBe(1);
		expect(summary.inserted).toBe(2);
		expect(summary.skipped).toBe(0);
		expect(summary.results[0].ok).toBe(true);
		expect(summary.results[1].ok).toBe(false);
		expect(summary.results[1].error).toContain('404');
		expect(db.articles).toHaveLength(2);
		expect(db.feedErrors.get('feed-1')).toBeNull();
		expect(db.feedErrors.get('feed-2')).toContain('404');
	});

	it('déduplique : une deuxième ingestion des mêmes articles n’insère rien', async () => {
		const db = new FakeIngestDb();
		const fetchFn = mockFetcher({ [OK_FEED.url]: RSS_SAMPLE });
		const first = await ingestAll(db, [OK_FEED], { fetchFn });
		expect(first.inserted).toBe(2);
		const second = await ingestAll(db, [OK_FEED], { fetchFn });
		expect(second.inserted).toBe(0);
		expect(second.skipped).toBe(2);
		expect(db.articles).toHaveLength(2);
	});

	it('ne réinsère pas un article dont le titre a changé mais pas l’URL', async () => {
		const db = new FakeIngestDb();
		const changedTitle = RSS_SAMPLE.replace('Premier article', 'Premier article (mis à jour)');
		await ingestAll(db, [OK_FEED], { fetchFn: mockFetcher({ [OK_FEED.url]: RSS_SAMPLE }) });
		const second = await ingestAll(db, [OK_FEED], {
			fetchFn: mockFetcher({ [OK_FEED.url]: changedTitle })
		});
		expect(second.inserted).toBe(0);
		expect(second.skipped).toBe(2);
		expect(db.articles).toHaveLength(2);
	});
});
