import { and, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { articles, editions } from '../db/schema';
import type * as schema from '../db/schema';
import type { EditionDb, EditionRecord, EditionSummaryItem } from './generate';
import type { EditionType } from '#lib/editions.js';

/** Une édition, telle que renvoyée aux pages et à l'API. */
export interface EditionListItem {
	id: string;
	type: EditionType;
	date: string;
	language: 'fr' | 'en';
	title: string;
	status: 'draft' | 'published';
	createdAt: Date;
}

/** Un article récent, tel que renvoyé à la page d'accueil. */
export interface RecentArticle {
	id: string;
	title: string;
	summary: string | null;
	url: string;
	link: string;
	category: string;
	language: 'fr' | 'en';
	publishedAt: Date | null;
	fetchedAt: Date;
}

function toRecord(row: typeof editions.$inferSelect): EditionRecord {
	return {
		id: row.id,
		type: row.type as EditionType,
		date: row.date,
		language: row.language as 'fr' | 'en',
		title: row.title,
		content: row.content,
		articleIds: row.articleIds,
		status: row.status as 'draft' | 'published',
		createdAt: row.createdAt
	};
}

/** Implémentation réelle de `EditionDb` sur Drizzle / PostgreSQL. */
export function createDrizzleEditionDb(db: NodePgDatabase<typeof schema>): EditionDb {
	return {
		async listSummaries(from, to, language): Promise<EditionSummaryItem[]> {
			const rows = await db
				.select({
					id: articles.id,
					title: articles.title,
					summary: articles.summary,
					category: articles.category,
					language: articles.language,
					publishedAt: articles.publishedAt,
					fetchedAt: articles.fetchedAt
				})
				.from(articles)
				.where(
					and(
						eq(articles.language, language),
						sql`${articles.summary} IS NOT NULL`,
						gte(articles.publishedAt, from),
						lt(articles.publishedAt, to)
					)
				)
				.orderBy(desc(articles.publishedAt));
			return rows.map((row) => ({
				...row,
				language: row.language as 'fr' | 'en',
				summary: row.summary ?? ''
			}));
		},

		async listEditionsForDay(date, language) {
			const rows = await db
				.select()
				.from(editions)
				.where(
					and(
						eq(editions.date, date),
						eq(editions.language, language),
						eq(editions.status, 'published')
					)
				)
				.orderBy(editions.createdAt);
			return rows
				.filter((row) => row.type !== 'daily')
				.map((row) => ({
					type: row.type as EditionType,
					title: row.title,
					content: row.content,
					articleIds: row.articleIds
				}));
		},

		async getEdition(type, date, language) {
			const rows = await db
				.select()
				.from(editions)
				.where(
					and(eq(editions.type, type), eq(editions.date, date), eq(editions.language, language))
				)
				.limit(1);
			return rows[0] ? toRecord(rows[0]) : null;
		},

		async insertEdition(edition) {
			// Régénération (--force) : met à jour l'édition existante au lieu
			// de violer l'unicité type + date + langue.
			const [row] = await db
				.insert(editions)
				.values(edition)
				.onConflictDoUpdate({
					target: [editions.type, editions.date, editions.language],
					set: {
						title: edition.title,
						content: edition.content,
						articleIds: edition.articleIds,
						status: edition.status,
						updatedAt: new Date()
					}
				})
				.returning();
			return toRecord(row);
		}
	};
}

/** Dernières éditions publiées, les plus récentes d'abord. */
export async function listEditions(
	db: NodePgDatabase<typeof schema>,
	limit = 20,
	language?: 'fr' | 'en'
): Promise<EditionListItem[]> {
	const where = language
		? and(eq(editions.status, 'published'), eq(editions.language, language))
		: eq(editions.status, 'published');
	const rows = await db
		.select()
		.from(editions)
		.where(where)
		.orderBy(desc(editions.date), desc(editions.createdAt))
		.limit(limit);
	return rows.map((row) => ({
		id: row.id,
		type: row.type as EditionType,
		date: row.date,
		language: row.language as 'fr' | 'en',
		title: row.title,
		status: row.status as 'draft' | 'published',
		createdAt: row.createdAt
	}));
}

/** Articles récents avec résumé, pour la page d'accueil. */
export async function listRecentArticles(
	db: NodePgDatabase<typeof schema>,
	limit = 30,
	hiddenCategories: string[] = []
): Promise<RecentArticle[]> {
	const rows = await db
		.select({
			id: articles.id,
			title: articles.title,
			summary: articles.summary,
			url: articles.url,
			link: articles.link,
			category: articles.category,
			language: articles.language,
			publishedAt: articles.publishedAt,
			fetchedAt: articles.fetchedAt
		})
		.from(articles)
		.where(sql`${articles.summary} IS NOT NULL`)
		.orderBy(desc(articles.publishedAt), desc(articles.fetchedAt))
		.limit(Math.max(limit, 1) + hiddenCategories.length * 5);
	const filtered = rows.filter((row) => !hiddenCategories.includes(row.category));
	return filtered.slice(0, limit).map((row) => ({
		...row,
		language: row.language as 'fr' | 'en'
	}));
}

/** Un article par son id, ou null. */
export async function getArticleById(
	db: NodePgDatabase<typeof schema>,
	id: string
): Promise<RecentArticle | null> {
	const rows = await db.select().from(articles).where(eq(articles.id, id)).limit(1);
	if (!rows[0]) return null;
	const row = rows[0];
	return {
		id: row.id,
		title: row.title,
		summary: row.summary,
		url: row.url,
		link: row.link,
		category: row.category,
		language: row.language as 'fr' | 'en',
		publishedAt: row.publishedAt,
		fetchedAt: row.fetchedAt
	};
}

/** Articles par liste d'ids, dans l'ordre donné. */
export async function getArticlesByIds(
	db: NodePgDatabase<typeof schema>,
	ids: string[]
): Promise<RecentArticle[]> {
	if (ids.length === 0) return [];
	const rows = await db.select().from(articles).where(inArray(articles.id, ids));
	const byId = new Map(rows.map((row) => [row.id, row]));
	return ids.flatMap((id) => {
		const row = byId.get(id);
		return row
			? [
					{
						id: row.id,
						title: row.title,
						summary: row.summary,
						url: row.url,
						link: row.link,
						category: row.category,
						language: row.language as 'fr' | 'en',
						publishedAt: row.publishedAt,
						fetchedAt: row.fetchedAt
					}
				]
			: [];
	});
}
