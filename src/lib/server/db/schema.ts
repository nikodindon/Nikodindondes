import {
	boolean,
	check,
	index,
	integer,
	jsonb,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

/**
 * Tables Better Auth (schéma attendu par l'adaptateur Drizzle de Better Auth 1.7).
 * Source : types de `better-auth` — ne pas renommer les colonnes sans
 * vérifier la compatibilité avec l'adaptateur.
 */
export const user = pgTable('user', {
	id: text('id').primaryKey(),
	name: text('name').notNull(),
	email: text('email').notNull().unique(),
	emailVerified: boolean('email_verified').notNull().default(false),
	image: text('image'),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

export const session = pgTable('session', {
	id: text('id').primaryKey(),
	expiresAt: timestamp('expires_at').notNull(),
	token: text('token').notNull().unique(),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	updatedAt: timestamp('updated_at').notNull().defaultNow(),
	ipAddress: text('ip_address'),
	userAgent: text('user_agent'),
	userId: text('user_id')
		.notNull()
		.references(() => user.id, { onDelete: 'cascade' })
});

export const account = pgTable('account', {
	id: text('id').primaryKey(),
	accountId: text('account_id').notNull(),
	providerId: text('provider_id').notNull(),
	userId: text('user_id')
		.notNull()
		.references(() => user.id, { onDelete: 'cascade' }),
	accessToken: text('access_token'),
	refreshToken: text('refresh_token'),
	idToken: text('id_token'),
	accessTokenExpiresAt: timestamp('access_token_expires_at'),
	refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
	scope: text('scope'),
	password: text('password'),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

export const verification = pgTable('verification', {
	id: text('id').primaryKey(),
	identifier: text('identifier').notNull(),
	value: text('value').notNull(),
	expiresAt: timestamp('expires_at').notNull(),
	createdAt: timestamp('created_at').notNull().defaultNow(),
	updatedAt: timestamp('updated_at').notNull().defaultNow()
});

/**
 * Flux RSS / Atom suivis par Nikodindondes.
 * La source de vérité des flux est `config/feeds.yaml` ; cette table est
 * synchronisée par l'ingestion (upsert par URL) et conserve l'état de santé
 * de chaque flux (dernier fetch, dernière erreur).
 */
export const feeds = pgTable(
	'feeds',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		url: text('url').notNull(),
		category: text('category').notNull(),
		language: varchar('language', { length: 2 }).notNull(),
		title: text('title'),
		lastFetchedAt: timestamp('last_fetched_at'),
		lastError: text('last_error'),
		isActive: boolean('is_active').notNull().default(true),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		uniqueIndex('feeds_url_unique').on(table.url),
		check('feeds_language_check', sql`${table.language} IN ('fr', 'en')`)
	]
);

/**
 * Articles récupérés par l'ingestion.
 * `summary` est réservé aux résumés LLM (étape suivante) ; `content_snippet`
 * est un extrait brut du flux. La déduplication se fait par URL (unique) et
 * par hash (titre + lien, unique) : un article déjà présent n'est jamais
 * réinséré ni écrasé.
 */
export const articles = pgTable(
	'articles',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		feedId: uuid('feed_id')
			.notNull()
			.references(() => feeds.id, { onDelete: 'cascade' }),
		url: text('url').notNull(),
		guid: text('guid'),
		title: text('title').notNull(),
		link: text('link').notNull(),
		publishedAt: timestamp('published_at'),
		summary: text('summary'),
		contentSnippet: text('content_snippet'),
		language: varchar('language', { length: 2 }).notNull(),
		category: text('category').notNull(),
		fetchedAt: timestamp('fetched_at').notNull().defaultNow(),
		hash: text('hash').notNull()
	},
	(table) => [
		uniqueIndex('articles_url_unique').on(table.url),
		uniqueIndex('articles_hash_unique').on(table.hash),
		index('articles_feed_published_idx').on(table.feedId, table.publishedAt),
		index('articles_category_idx').on(table.category)
	]
);
/**
 * File d'attente des résumés LLM.
 * Un article ingéré et non encore résumé y est mis en file (une seule
 * entrée par article). Le worker (`scripts/summarize.ts`) prend les
 * entrées `pending` par priorité décroissante, dans la limite du quota
 * journalier (`max_summaries_per_day`, jour calendaire Europe/Paris).
 * `priority` est un score entier : plus il est élevé, plus l'article est
 * traité tôt (fraîcheur d'abord, voir `src/lib/server/llm/queue.ts`).
 */
export const summaryQueue = pgTable(
	'summary_queue',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		articleId: uuid('article_id')
			.notNull()
			.references(() => articles.id, { onDelete: 'cascade' }),
		priority: integer('priority').notNull().default(0),
		status: varchar('status', { length: 10 }).notNull().default('pending'),
		attempts: integer('attempts').notNull().default(0),
		error: text('error'),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		processedAt: timestamp('processed_at')
	},
	(table) => [
		uniqueIndex('summary_queue_article_unique').on(table.articleId),
		index('summary_queue_status_priority_idx').on(table.status, table.priority),
		check(
			'summary_queue_status_check',
			sql`${table.status} IN ('pending', 'processing', 'done', 'failed')`
		)
	]
);
/**
 * Éditions quotidiennes (matin 7h, midi 12h, soir 19h, global 23h,
 * Europe/Paris). Une édition est générée par le LLM à partir des résumés
 * du jour (`articles.summary`) ; `article_ids` liste les résumés utilisés.
 * Unicité type + date + langue : une seule édition publiée par type, jour
 * et langue (sauf régénération explicite avec --force).
 */
export const editions = pgTable(
	'editions',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		type: varchar('type', { length: 10 }).notNull(),
		date: varchar('date', { length: 10 }).notNull(),
		language: varchar('language', { length: 2 }).notNull(),
		title: text('title').notNull(),
		content: text('content').notNull(),
		articleIds: jsonb('article_ids').$type<string[]>().notNull().default([]),
		status: varchar('status', { length: 10 }).notNull().default('draft'),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		uniqueIndex('editions_type_date_language_unique').on(table.type, table.date, table.language),
		index('editions_date_idx').on(table.date),
		check('editions_type_check', sql`${table.type} IN ('morning', 'noon', 'evening', 'daily')`),
		check('editions_language_check', sql`${table.language} IN ('fr', 'en')`),
		check('editions_status_check', sql`${table.status} IN ('draft', 'published')`)
	]
);
/**
 * Profil / préférences Nikodindondes, une ligne par utilisateur.
 * Volontairement minimal pour le socle : langue, thème, catégories masquées.
 * Les flux choisis par l'utilisateur arriveront dans une table dédiée (v1).
 */
export const userProfile = pgTable(
	'user_profiles',
	{
		userId: text('user_id')
			.primaryKey()
			.references(() => user.id, { onDelete: 'cascade' }),
		locale: varchar('locale', { length: 5 }).notNull().default('fr'),
		theme: varchar('theme', { length: 10 }).notNull().default('system'),
		hiddenCategories: jsonb('hidden_categories').$type<string[]>().notNull().default([]),
		createdAt: timestamp('created_at').notNull().defaultNow(),
		updatedAt: timestamp('updated_at').notNull().defaultNow()
	},
	(table) => [
		check('user_profiles_locale_check', sql`${table.locale} IN ('fr', 'en', 'ja')`),
		check('user_profiles_theme_check', sql`${table.theme} IN ('light', 'dark', 'system')`)
	]
);
