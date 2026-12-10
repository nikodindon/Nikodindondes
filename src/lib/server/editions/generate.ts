import { parisOffsetMinutes, type AppConfig } from '../config';
import type { LlmChatClient, ChatMessage } from '../llm/client';
import type { EditionType } from '#lib/editions.js';

/** Nombre maximum d'articles utilisés dans une édition. */
export const MAX_ARTICLES_PER_EDITION = 15;
/** Nombre maximum d'articles d'une même catégorie au premier passage (diversité). */
export const MAX_PER_CATEGORY_FIRST_PASS = 3;
/** Tokens générés pour une édition (~800-1 000 mots). */
export const EDITION_MAX_TOKENS = 1500;

/** Un résumé utilisable dans une édition. */
export interface EditionSummaryItem {
	id: string;
	title: string;
	summary: string;
	category: string;
	language: 'fr' | 'en';
	publishedAt: Date | null;
	fetchedAt: Date;
}

/** Une édition déjà en base. */
export interface EditionRecord {
	id: string;
	type: EditionType;
	date: string;
	language: 'fr' | 'en';
	title: string;
	content: string;
	articleIds: string[];
	status: 'draft' | 'published';
	createdAt: Date;
}

/** Opérations base utilisées par le moteur des éditions. */
export interface EditionDb {
	listSummaries(from: Date, to: Date, language: 'fr' | 'en'): Promise<EditionSummaryItem[]>;
	listEditionsForDay(
		date: string,
		language: 'fr' | 'en'
	): Promise<Pick<EditionRecord, 'type' | 'title' | 'content' | 'articleIds'>[]>;
	getEdition(type: EditionType, date: string, language: 'fr' | 'en'): Promise<EditionRecord | null>;
	insertEdition(edition: Omit<EditionRecord, 'id' | 'createdAt'>): Promise<EditionRecord>;
}

export interface GenerateEditionOptions {
	/** Ne régénère pas une édition déjà publiée, sauf si true. */
	force?: boolean;
	/** Horloge injectable (tests). */
	now?: () => Date;
}

export interface GenerateEditionResult {
	record: EditionRecord;
	/** Vrai si l'édition existait déjà et a été réutilisée. */
	reused: boolean;
	/** Nombre de résumés utilisés. */
	articlesUsed: number;
}

/**
 * Instant (UTC) correspondant à une heure locale Europe/Paris, un jour donné.
 * Le décalage est pris à midi UTC ce jour-là : stable sauf les jours de
 * changement d'heure, où l'erreur reste d'une heure sur la borne.
 */
export function parisDateTime(date: string, hour: number): Date {
	const [year, month, day] = date.split('-').map(Number);
	const offset = parisOffsetMinutes(new Date(Date.UTC(year, month - 1, day, 12)));
	return new Date(Date.UTC(year, month - 1, day, hour, 0, 0) - offset * 60_000);
}

/** Jour précédent au format `YYYY-MM-DD` (calendrier, Europe/Paris). */
export function previousDay(date: string): string {
	const [year, month, day] = date.split('-').map(Number);
	const previous = new Date(Date.UTC(year, month - 1, day - 1));
	return previous.toISOString().slice(0, 10);
}

/**
 * Période couverte par une édition, en instants UTC :
 * - morning : la nuit, de 23h la veille à 7h ;
 * - noon : 7h à 12h ; evening : 12h à 19h ;
 * - daily : la journée entière, 0h à 23h.
 */
export function editionPeriod(type: EditionType, date: string): { from: Date; to: Date } {
	switch (type) {
		case 'morning':
			return { from: parisDateTime(previousDay(date), 23), to: parisDateTime(date, 7) };
		case 'noon':
			return { from: parisDateTime(date, 7), to: parisDateTime(date, 12) };
		case 'evening':
			return { from: parisDateTime(date, 12), to: parisDateTime(date, 19) };
		case 'daily':
			return { from: parisDateTime(date, 0), to: parisDateTime(date, 23) };
	}
}

/**
 * Sélection diversifiée des articles d'une édition : les plus récents
 * d'abord, au maximum 3 par catégorie au premier passage, puis on complète
 * avec les suivants (toujours par fraîcheur) jusqu'à 15 articles.
 */
export function selectEditionArticles(
	items: EditionSummaryItem[],
	max: number = MAX_ARTICLES_PER_EDITION
): EditionSummaryItem[] {
	const sorted = [...items].sort((a, b) => {
		const timeA = (a.publishedAt ?? a.fetchedAt).getTime();
		const timeB = (b.publishedAt ?? b.fetchedAt).getTime();
		return timeB - timeA;
	});
	const selected: EditionSummaryItem[] = [];
	const perCategory = new Map<string, number>();
	for (const item of sorted) {
		if (selected.length >= max) break;
		if ((perCategory.get(item.category) ?? 0) >= MAX_PER_CATEGORY_FIRST_PASS) continue;
		selected.push(item);
		perCategory.set(item.category, (perCategory.get(item.category) ?? 0) + 1);
	}
	if (selected.length < max) {
		for (const item of sorted) {
			if (selected.length >= max) break;
			if (selected.includes(item)) continue;
			selected.push(item);
		}
	}
	return selected;
}

function editionTitleFallback(type: EditionType, language: 'fr' | 'en', date: string): string {
	const labels: Record<EditionType, { fr: string; en: string }> = {
		morning: { fr: `Les infos du matin — ${date}`, en: `Morning news — ${date}` },
		noon: { fr: `Les infos de midi — ${date}`, en: `Midday news — ${date}` },
		evening: { fr: `Les infos du soir — ${date}`, en: `Evening news — ${date}` },
		daily: { fr: `Le global de la journée — ${date}`, en: `The day in review — ${date}` }
	};
	return labels[type][language];
}

/**
 * Construit les messages LLM d'une édition : titre, introduction, sections
 * par catégorie, chaque actu en 2-3 phrases, dans la langue de l'édition,
 * sans inventer de faits (uniquement les résumés fournis).
 */
export function buildEditionMessages(
	type: EditionType,
	language: 'fr' | 'en',
	items: EditionSummaryItem[],
	priorEditions: { type: EditionType; title: string; content: string }[] = []
): ChatMessage[] {
	const isFrench = language === 'fr';
	const typeLabel = editionTitleFallback(type, language, '');
	const system = isFrench
		? 'Tu es un rédacteur en chef qui écrit une édition de journal à partir de résumés d’articles. Rédige en français, en markdown simple : un titre en première ligne (# Titre), une introduction courte, puis des sections par catégorie (### Catégorie) avec chaque actualité en 2 à 3 phrases. Ton clair et direct. Ne rajoute aucun fait qui ne figure pas dans les résumés fournis, n’invente ni chiffre ni citation.'
		: 'You are an editor writing a newspaper edition from article summaries. Write in English, in simple markdown: a title on the first line (# Title), a short introduction, then sections per category (### Category) with each news item in 2 to 3 sentences. Clear, direct tone. Do not add any fact that is not in the provided summaries, do not invent numbers or quotes.';
	const lines = items.map((item, index) => {
		const date = (item.publishedAt ?? item.fetchedAt).toISOString();
		return `${index + 1}. [${item.category}] ${item.title} (${date})\n${item.summary}`;
	});
	const prior =
		priorEditions.length > 0
			? isFrench
				? `\n\nÉditions précédentes du même jour (à synthétiser, sans répéter les mêmes phrases) :\n${priorEditions.map((e) => `## ${e.title}\n${e.content}`).join('\n\n')}`
				: `\n\nEarlier editions from the same day (summarise them, without repeating the same sentences):\n${priorEditions.map((e) => `## ${e.title}\n${e.content}`).join('\n\n')}`
			: '';
	const user = isFrench
		? `Édition : ${typeLabel}\n\nRésumés à utiliser :\n${lines.join('\n\n')}${prior}\n\nRédige l'édition en français.`
		: `Edition: ${typeLabel}\n\nSummaries to use:\n${lines.join('\n\n')}${prior}\n\nWrite the edition in English.`;
	return [
		{ role: 'system', content: system },
		{ role: 'user', content: user }
	];
}

/** Sépare le titre (première ligne `# …`) du corps d'une édition générée. */
export function splitEditionOutput(
	text: string,
	fallbackTitle: string
): { title: string; content: string } {
	const trimmed = text.trim();
	const firstLine = trimmed.split('\n')[0]?.trim() ?? '';
	if (firstLine.startsWith('# ')) {
		return {
			title: firstLine.slice(2).trim() || fallbackTitle,
			content: trimmed.slice(firstLine.length).trim() || trimmed
		};
	}
	return { title: fallbackTitle, content: trimmed };
}

/**
 * Génère une édition (ou réutilise celle déjà publiée, sauf `--force`).
 * - morning / noon / evening : à partir des résumés de la période.
 * - daily : synthèse des 3 éditions du jour + des résumés restants.
 * Retourne `null` quand il n'y a aucune matière (aucun résumé, aucune
 * édition précédente) : le worker journalise alors et ne crée rien.
 */
export async function generateEdition(
	db: EditionDb,
	config: AppConfig,
	llm: LlmChatClient,
	type: EditionType,
	date: string,
	language: 'fr' | 'en',
	options: GenerateEditionOptions = {}
): Promise<GenerateEditionResult | null> {
	const existing = await db.getEdition(type, date, language);
	if (existing && existing.status === 'published' && !options.force) {
		return { record: existing, reused: true, articlesUsed: existing.articleIds.length };
	}

	const { from, to } = editionPeriod(type, date);
	const summaries = await db.listSummaries(from, to, language);
	const prior = type === 'daily' ? await db.listEditionsForDay(date, language) : [];
	const usedIds = new Set(prior.flatMap((edition) => edition.articleIds));
	const remaining = summaries.filter((item) => !usedIds.has(item.id));
	const selected =
		type === 'daily' ? selectEditionArticles(remaining) : selectEditionArticles(summaries);

	if (selected.length === 0 && prior.length === 0) return null;

	const messages = buildEditionMessages(
		type,
		language,
		selected,
		prior.map((edition) => ({ type: edition.type, title: edition.title, content: edition.content }))
	);
	const output = await llm.chat(messages, EDITION_MAX_TOKENS);
	const fallbackTitle = editionTitleFallback(type, language, date);
	const { title, content } = splitEditionOutput(output, fallbackTitle);
	const articleIds = [
		...new Set([...selected.map((item) => item.id), ...prior.flatMap((e) => e.articleIds)])
	];
	const record = await db.insertEdition({
		type,
		date,
		language,
		title,
		content,
		articleIds,
		status: 'published'
	});
	return { record, reused: false, articlesUsed: articleIds.length };
}
