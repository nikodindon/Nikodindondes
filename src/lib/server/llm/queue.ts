import { and, asc, desc, eq, gte, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { articles, summaryQueue } from '../db/schema';
import type * as schema from '../db/schema';

/** Statuts possibles d'une entrée de `summary_queue`. */
export type QueueStatus = 'pending' | 'processing' | 'done' | 'failed';

/** Un article nouvellement inséré, prêt à être mis en file. */
export interface EnqueueableArticle {
	id: string;
	category: string;
	publishedAt: Date | null;
	fetchedAt: Date;
}

/** Une entrée pending, avec l'article associé, prête à résumer. */
export interface PendingItem {
	queueId: string;
	articleId: string;
	priority: number;
	attempts: number;
	title: string;
	contentSnippet: string | null;
	language: 'fr' | 'en';
	category: string;
	publishedAt: Date | null;
	url: string;
}

/**
 * Score de priorité d'un article : fraîcheur d'abord.
 * Un article publié il y a moins de 24 h obtient 1440 − âge (en minutes),
 * donc un article d'il y a 10 minutes vaut ~1430 et un article d'hier ~0.
 * Au-delà de 24 h, le score est 0 (l'article reste résumable, mais passe
 * après tout ce qui est frais). La date de publication est utilisée, avec
 * repli sur la date de fetch si elle est absente.
 */
export function computePriority(article: EnqueueableArticle, now: Date): number {
	const reference = article.publishedAt ?? article.fetchedAt;
	const ageMinutes = Math.max(0, Math.floor((now.getTime() - reference.getTime()) / 60_000));
	return Math.max(0, 1440 - ageMinutes);
}

/**
 * Choix du prochain article à résumer parmi les pending, en équilibrant
 * les catégories : les catégories ayant déjà atteint
 * `maxPerCategoryPerDay` résumés aujourd'hui sont sautées. Les pending
 * sont triés par priorité décroissante (le plus frais d'abord), puis par
 * ancienneté de mise en file. Retourne `null` si aucun pending n'est
 * éligible (file vide, ou toutes les catégories concernées au plafond).
 */
export function pickNextItem(
	pending: PendingItem[],
	doneByCategory: Map<string, number>,
	maxPerCategoryPerDay: number
): PendingItem | null {
	const sorted = [...pending].sort((a, b) => b.priority - a.priority);
	for (const item of sorted) {
		if ((doneByCategory.get(item.category) ?? 0) < maxPerCategoryPerDay) {
			return item;
		}
	}
	return null;
}

/**
 * Opérations base utilisées par la file des résumés. L'implémentation
 * réelle est `createDrizzleSummaryDb` ; les tests utilisent une fausse
 * base en mémoire avec les mêmes règles (unicité par article, statuts).
 */
export interface SummaryQueueDb {
	enqueue(articleId: string, priority: number): Promise<boolean>;
	listPending(): Promise<PendingItem[]>;
	markProcessing(queueId: string, now: Date): Promise<void>;
	markDone(queueId: string, now: Date): Promise<void>;
	markFailed(queueId: string, error: string, now: Date): Promise<void>;
	setArticleSummary(articleId: string, summary: string): Promise<void>;
	countDoneToday(dayStart: Date): Promise<number>;
	countDoneByCategoryToday(dayStart: Date): Promise<Map<string, number>>;
}

/** Implémentation réelle de `SummaryQueueDb` sur Drizzle / PostgreSQL. */
export function createDrizzleSummaryDb(db: NodePgDatabase<typeof schema>): SummaryQueueDb {
	return {
		async enqueue(articleId, priority) {
			const [row] = await db
				.insert(summaryQueue)
				.values({ articleId, priority, status: 'pending' })
				.onConflictDoNothing()
				.returning({ id: summaryQueue.id });
			return row !== undefined;
		},

		async listPending() {
			const rows = await db
				.select({
					queueId: summaryQueue.id,
					articleId: summaryQueue.articleId,
					priority: summaryQueue.priority,
					attempts: summaryQueue.attempts,
					title: articles.title,
					contentSnippet: articles.contentSnippet,
					language: articles.language,
					category: articles.category,
					publishedAt: articles.publishedAt,
					url: articles.url,
					createdAt: summaryQueue.createdAt
				})
				.from(summaryQueue)
				.innerJoin(articles, eq(summaryQueue.articleId, articles.id))
				.where(eq(summaryQueue.status, 'pending'))
				.orderBy(desc(summaryQueue.priority), asc(summaryQueue.createdAt));
			return rows.map((row) => ({
				...row,
				language: row.language as 'fr' | 'en'
			}));
		},

		async markProcessing(queueId) {
			await db
				.update(summaryQueue)
				.set({ status: 'processing' })
				.where(eq(summaryQueue.id, queueId));
		},

		async markDone(queueId, now) {
			await db
				.update(summaryQueue)
				.set({ status: 'done', processedAt: now, error: null })
				.where(eq(summaryQueue.id, queueId));
		},

		async markFailed(queueId, error, now) {
			await db
				.update(summaryQueue)
				.set({
					status: 'failed',
					processedAt: now,
					error,
					attempts: sql`${summaryQueue.attempts} + 1`
				})
				.where(eq(summaryQueue.id, queueId));
		},

		async setArticleSummary(articleId, summary) {
			await db.update(articles).set({ summary }).where(eq(articles.id, articleId));
		},

		async countDoneToday(dayStart) {
			const [row] = await db
				.select({ count: sql<number>`count(*)::int` })
				.from(summaryQueue)
				.where(and(eq(summaryQueue.status, 'done'), gte(summaryQueue.processedAt, dayStart)));
			return row?.count ?? 0;
		},

		async countDoneByCategoryToday(dayStart) {
			const rows = await db
				.select({
					category: articles.category,
					count: sql<number>`count(*)::int`
				})
				.from(summaryQueue)
				.innerJoin(articles, eq(summaryQueue.articleId, articles.id))
				.where(and(eq(summaryQueue.status, 'done'), gte(summaryQueue.processedAt, dayStart)))
				.groupBy(articles.category);
			return new Map(rows.map((row) => [row.category, row.count]));
		}
	};
}

/**
 * Met en file les articles nouvellement ingérés (uniquement ceux-là : un
 * article déjà résumé ou déjà en file n'est jamais remis en file, grâce
 * à l'unicité `summary_queue.article_id`). Retourne le nombre d'articles
 * effectivement mis en file.
 */
export async function enqueueArticles(
	db: SummaryQueueDb,
	insertedArticles: EnqueueableArticle[],
	now: Date
): Promise<number> {
	let enqueued = 0;
	for (const article of insertedArticles) {
		const priority = computePriority(article, now);
		if (await db.enqueue(article.id, priority)) enqueued += 1;
	}
	return enqueued;
}
