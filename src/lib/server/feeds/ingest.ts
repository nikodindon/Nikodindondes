import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import Parser from 'rss-parser';
import { articles, feeds } from '../db/schema';
import type * as schema from '../db/schema';
import type { FeedConfig } from './config';

/** Client Drizzle typé par le schéma (base réelle). */
export type IngestDatabase = NodePgDatabase<typeof schema>;

/** Un article extrait d'un flux, prêt à insérer. */
export interface ParsedArticle {
	url: string;
	guid: string | null;
	title: string;
	link: string;
	publishedAt: Date | null;
	contentSnippet: string | null;
	hash: string;
}

/** Résultat de l'ingestion d'un flux. */
export interface FeedIngestResult {
	feed: FeedConfig;
	ok: boolean;
	inserted: number;
	skipped: number;
	error: string | null;
}

/** Résumé d'une ingestion complète. */
export interface IngestSummary {
	total: number;
	succeeded: number;
	failed: number;
	inserted: number;
	skipped: number;
	startedAt: Date;
	finishedAt: Date;
	results: FeedIngestResult[];
	/** Articles nouvellement insérés (pour la mise en file des résumés). */
	insertedArticles: { id: string; category: string; publishedAt: Date | null; fetchedAt: Date }[];
}

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export interface IngestOptions {
	/** Fetch injectable (tests) — par défaut le `fetch` global. */
	fetchFn?: FetchFn;
	/** Délai max par flux, en ms (défaut 20 000). */
	timeoutMs?: number;
	/** Horloge injectable (tests). */
	now?: () => Date;
}

/**
 * Opérations base utilisées par l'ingestion, isolées derrière une petite
 * interface : `ingestAll` reste testable avec une fausse base en mémoire,
 * sans PostgreSQL. L'implémentation réelle est `createDrizzleIngestDb`.
 */
export interface IngestDb {
	upsertFeed(feed: FeedConfig): Promise<{ id: string }>;
	/**
	 * Insère l'article s'il est nouveau (URL et hash uniques).
	 * Retourne l'id inséré, ou `null` si l'article existait déjà.
	 */
	insertArticleIfNew(
		article: ParsedArticle & { feedId: string; language: 'fr' | 'en'; category: string }
	): Promise<string | null>;
	markFeedFetched(feedId: string, error: string | null, now: Date): Promise<void>;
	/** État de santé des flux connus en base (pour la rotation du fetch). */
	listFeedStates(): Promise<{ url: string; lastFetchedAt: Date | null }[]>;
}

/** Implémentation réelle de `IngestDb` sur Drizzle / PostgreSQL. */
export function createDrizzleIngestDb(db: IngestDatabase): IngestDb {
	return {
		async upsertFeed(feed) {
			const [row] = await db
				.insert(feeds)
				.values({
					url: feed.url,
					category: feed.category,
					language: feed.language,
					isActive: true
				})
				.onConflictDoUpdate({
					target: feeds.url,
					set: { category: feed.category, language: feed.language, isActive: true }
				})
				.returning({ id: feeds.id });
			return { id: row.id };
		},

		async insertArticleIfNew(article) {
			const [row] = await db
				.insert(articles)
				.values({
					feedId: article.feedId,
					url: article.url,
					guid: article.guid,
					title: article.title,
					link: article.link,
					publishedAt: article.publishedAt,
					summary: null,
					contentSnippet: article.contentSnippet,
					language: article.language,
					category: article.category,
					hash: article.hash
				})
				.onConflictDoNothing()
				.returning({ id: articles.id });
			return row?.id ?? null;
		},

		async markFeedFetched(feedId, error, now) {
			await db
				.update(feeds)
				.set({ lastFetchedAt: now, lastError: error })
				.where(eq(feeds.id, feedId));
		},

		async listFeedStates() {
			const rows = await db
				.select({ url: feeds.url, lastFetchedAt: feeds.lastFetchedAt })
				.from(feeds);
			return rows;
		}
	};
}

const parser = new Parser();

/** User-Agent navigateur : certains médias bloquent les UA par défaut. */
export const FEED_USER_AGENT =
	'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Nikodindondes/0.1 (+https://github.com/nikodindon/Nikodindondes)';

/** Hash de déduplication : titre + lien, en SHA-256 hex. */
export function computeArticleHash(title: string, link: string): string {
	return createHash('sha256').update(`${title}\n${link}`).digest('hex');
}

/** Supprime le HTML et normalise les espaces, puis tronque à 500 caractères. */
export function stripHtml(html: string): string {
	return html
		.replace(/<[^>]*>/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#39;|&apos;/g, "'")
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 500);
}

function parseDate(value: string | undefined | null): Date | null {
	if (!value) return null;
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Parse un document RSS ou Atom (chaîne XML) et en extrait les articles.
 * Fonction pure, sans réseau ni base : c'est elle que les tests exercent.
 */
export async function parseFeedXml(xml: string): Promise<ParsedArticle[]> {
	const parsed = await parser.parseString(xml);
	const out: ParsedArticle[] = [];
	for (const item of parsed.items ?? []) {
		const link = item.link ?? item.guid ?? null;
		const title = item.title?.trim() ?? '';
		if (!link || !title) continue;
		// rss-parser met l'<id> Atom dans `item.id` (non typé) et le
		// <summary> Atom dans `item.summary`, sans `contentSnippet`.
		const atomId = (item as typeof item & { id?: string }).id;
		const rawSnippet = item.contentSnippet ?? item.summary ?? item.content ?? '';
		const snippet = stripHtml(rawSnippet) || null;
		out.push({
			url: link,
			guid: item.guid ?? atomId ?? null,
			title,
			link,
			publishedAt: parseDate(item.isoDate ?? item.pubDate ?? null),
			contentSnippet: snippet,
			hash: computeArticleHash(title, link)
		});
	}
	return out;
}

/** Télécharge et parse un flux, avec timeout. Lève une erreur sinon. */
export async function fetchFeedArticles(
	feed: FeedConfig,
	fetchFn: FetchFn = fetch,
	timeoutMs = 20_000
): Promise<ParsedArticle[]> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const response = await fetchFn(feed.url, {
			signal: controller.signal,
			headers: {
				'User-Agent': FEED_USER_AGENT,
				Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml'
			}
		});
		if (!response.ok) {
			throw new Error(`HTTP ${response.status} ${response.statusText}`);
		}
		return await parseFeedXml(await response.text());
	} catch (error) {
		if (error instanceof Error && error.name === 'AbortError') {
			throw new Error(`Timeout après ${timeoutMs} ms`, { cause: error });
		}
		throw error;
	} finally {
		clearTimeout(timer);
	}
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/**
 * Ingère tous les flux : upsert du flux, fetch, parse, insertion dédupliquée.
 * Un flux en erreur n'interrompt pas les autres ; son erreur est enregistrée
 * dans `feeds.last_error` et dans le résumé.
 */
export async function ingestAll(
	db: IngestDb,
	feedConfigs: FeedConfig[],
	options: IngestOptions = {}
): Promise<IngestSummary> {
	const fetchFn = options.fetchFn ?? fetch;
	const timeoutMs = options.timeoutMs ?? 20_000;
	const now = options.now ?? (() => new Date());
	const startedAt = now();
	const results: FeedIngestResult[] = [];
	const insertedArticles: IngestSummary['insertedArticles'] = [];
	let inserted = 0;
	let skipped = 0;

	for (const feed of feedConfigs) {
		const result: FeedIngestResult = { feed, ok: false, inserted: 0, skipped: 0, error: null };
		results.push(result);
		let feedId: string | null = null;
		try {
			feedId = (await db.upsertFeed(feed)).id;
			const parsed = await fetchFeedArticles(feed, fetchFn, timeoutMs);
			for (const article of parsed) {
				const insertedId = await db.insertArticleIfNew({
					...article,
					feedId,
					language: feed.language,
					category: feed.category
				});
				if (insertedId !== null) {
					result.inserted += 1;
					insertedArticles.push({
						id: insertedId,
						category: feed.category,
						publishedAt: article.publishedAt,
						fetchedAt: now()
					});
				} else {
					result.skipped += 1;
				}
			}
			await db.markFeedFetched(feedId, null, now());
			result.ok = true;
		} catch (error) {
			result.error = errorMessage(error);
			// Le flux a peut-être été upserté avant l'échec du fetch : on
			// enregistre l'erreur si on a un id, sinon on passe au suivant.
			if (feedId) {
				try {
					await db.markFeedFetched(feedId, result.error, now());
				} catch {
					// Base indisponible : rien de plus à faire pour ce flux.
				}
			}
		}
		inserted += result.inserted;
		skipped += result.skipped;
	}

	const succeeded = results.filter((r) => r.ok).length;
	return {
		total: feedConfigs.length,
		succeeded,
		failed: feedConfigs.length - succeeded,
		inserted,
		skipped,
		startedAt,
		finishedAt: now(),
		results,
		insertedArticles
	};
}
