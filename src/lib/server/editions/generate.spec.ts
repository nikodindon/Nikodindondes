import { describe, expect, it } from 'vitest';
import { DEFAULT_APP_CONFIG, type AppConfig } from '../config';
import type { LlmChatClient } from '../llm/client';
import {
	editionPeriod,
	generateEdition,
	parisDateTime,
	selectEditionArticles,
	splitEditionOutput,
	type EditionDb,
	type EditionRecord,
	type EditionSummaryItem
} from './generate';
import type { EditionType } from '#lib/editions.js';

function config(overrides: Partial<AppConfig> = {}): AppConfig {
	return { ...DEFAULT_APP_CONFIG, ...overrides };
}

function item(
	id: string,
	category: string,
	publishedAt: string,
	language: 'fr' | 'en' = 'fr'
): EditionSummaryItem {
	return {
		id,
		title: `Titre ${id}`,
		summary: `Résumé de ${id}.`,
		category,
		language,
		publishedAt: new Date(publishedAt),
		fetchedAt: new Date(publishedAt)
	};
}

class FakeEditionDb implements EditionDb {
	summaries: EditionSummaryItem[] = [];
	editions: EditionRecord[] = [];
	prior: EditionRecord[] = [];

	listSummaries(): Promise<EditionSummaryItem[]> {
		return Promise.resolve(this.summaries);
	}

	listEditionsForDay(): Promise<
		Pick<EditionRecord, 'type' | 'title' | 'content' | 'articleIds'>[]
	> {
		return Promise.resolve(
			this.prior.map((e) => ({
				type: e.type,
				title: e.title,
				content: e.content,
				articleIds: e.articleIds
			}))
		);
	}

	getEdition(
		type: EditionType,
		date: string,
		language: 'fr' | 'en'
	): Promise<EditionRecord | null> {
		return Promise.resolve(
			this.editions.find((e) => e.type === type && e.date === date && e.language === language) ??
				null
		);
	}

	insertEdition(edition: Omit<EditionRecord, 'id' | 'createdAt'>): Promise<EditionRecord> {
		const record: EditionRecord = {
			...edition,
			id: `ed-${edition.type}-${edition.date}`,
			createdAt: new Date()
		};
		this.editions = this.editions.filter(
			(e) =>
				!(e.type === edition.type && e.date === edition.date && e.language === edition.language)
		);
		this.editions.push(record);
		return Promise.resolve(record);
	}
}

function mockLlm(output = '# Titre généré\n\nContenu généré.'): LlmChatClient & {
	calls: number;
	lastMessages: unknown;
} {
	const client = {
		calls: 0,
		lastMessages: null as unknown,
		chat: (messages: unknown): Promise<string> => {
			client.calls += 1;
			client.lastMessages = messages;
			return Promise.resolve(output);
		}
	};
	return client;
}

describe('editionPeriod', () => {
	it('le matin couvre la nuit (23h la veille à 7h)', () => {
		const { from, to } = editionPeriod('morning', '2026-12-10');
		expect(from.toISOString()).toBe('2026-12-09T22:00:00.000Z');
		expect(to.toISOString()).toBe('2026-12-10T06:00:00.000Z');
	});

	it('le global couvre la journée entière', () => {
		const { from, to } = editionPeriod('daily', '2026-12-10');
		expect(from.toISOString()).toBe('2026-12-09T23:00:00.000Z');
		expect(to.toISOString()).toBe('2026-12-10T22:00:00.000Z');
	});

	it('parisDateTime convertit une heure locale en UTC', () => {
		expect(parisDateTime('2026-12-10', 12).toISOString()).toBe('2026-12-10T11:00:00.000Z');
	});
});

describe('selectEditionArticles', () => {
	it('diversifie les catégories (max 3 par catégorie au premier passage)', () => {
		const items = [
			item('t1', 'tech', '2026-12-10T10:00:00Z'),
			item('t2', 'tech', '2026-12-10T09:00:00Z'),
			item('t3', 'tech', '2026-12-10T08:00:00Z'),
			item('t4', 'tech', '2026-12-10T07:00:00Z'),
			item('f1', 'france', '2026-12-10T06:00:00Z'),
			item('s1', 'sport', '2026-12-10T05:00:00Z')
		];
		const selected = selectEditionArticles(items, 5);
		expect(selected.map((i) => i.id)).toEqual(['t1', 't2', 't3', 'f1', 's1']);
	});

	it('limite à 15 articles par défaut', () => {
		const items = Array.from({ length: 20 }, (_, i) =>
			item(`a${i}`, `cat${i % 10}`, `2026-12-10T${String(10 - (i % 10)).padStart(2, '0')}:00:00Z`)
		);
		expect(selectEditionArticles(items)).toHaveLength(15);
	});
});

describe('splitEditionOutput', () => {
	it('sépare le titre # du corps', () => {
		const { title, content } = splitEditionOutput('# Mon titre\n\nParagraphe.', 'Défaut');
		expect(title).toBe('Mon titre');
		expect(content).toBe('Paragraphe.');
	});

	it('utilise le titre de repli sans # en première ligne', () => {
		const { title } = splitEditionOutput('Sans titre.', 'Défaut');
		expect(title).toBe('Défaut');
	});
});

describe('generateEdition', () => {
	it('génère une édition à partir des résumés et la publie', async () => {
		const db = new FakeEditionDb();
		db.summaries = [
			item('a1', 'tech', '2026-12-10T08:00:00Z'),
			item('a2', 'france', '2026-12-10T09:00:00Z')
		];
		const llm = mockLlm();
		const result = await generateEdition(db, config(), llm, 'noon', '2026-12-10', 'fr');
		expect(result).not.toBeNull();
		expect(result?.record.title).toBe('Titre généré');
		expect(result?.record.status).toBe('published');
		expect(result?.record.articleIds).toEqual(['a2', 'a1']);
		expect(result?.reused).toBe(false);
		expect(llm.calls).toBe(1);
	});

	it('ne régénère pas une édition déjà publiée sans --force', async () => {
		const db = new FakeEditionDb();
		db.summaries = [item('a1', 'tech', '2026-12-10T08:00:00Z')];
		const llm = mockLlm();
		const first = await generateEdition(db, config(), llm, 'noon', '2026-12-10', 'fr');
		expect(first?.reused).toBe(false);
		const second = await generateEdition(db, config(), llm, 'noon', '2026-12-10', 'fr');
		expect(second?.reused).toBe(true);
		expect(llm.calls).toBe(1);
	});

	it('régénère avec --force', async () => {
		const db = new FakeEditionDb();
		db.summaries = [item('a1', 'tech', '2026-12-10T08:00:00Z')];
		const llm = mockLlm('# Nouveau titre\n\nNouveau contenu.');
		await generateEdition(db, config(), llm, 'noon', '2026-12-10', 'fr');
		const forced = await generateEdition(db, config(), llm, 'noon', '2026-12-10', 'fr', {
			force: true
		});
		expect(forced?.reused).toBe(false);
		expect(forced?.record.title).toBe('Nouveau titre');
		expect(llm.calls).toBe(2);
	});

	it('retourne null sans aucune matière', async () => {
		const db = new FakeEditionDb();
		const llm = mockLlm();
		const result = await generateEdition(db, config(), llm, 'morning', '2026-12-10', 'fr');
		expect(result).toBeNull();
		expect(llm.calls).toBe(0);
	});

	it('le global synthétise les éditions du jour sans répéter leurs articles', async () => {
		const db = new FakeEditionDb();
		db.prior = [
			{
				id: 'e1',
				type: 'morning',
				date: '2026-12-10',
				language: 'fr',
				title: 'Matin',
				content: 'Contenu du matin.',
				articleIds: ['a1'],
				status: 'published',
				createdAt: new Date()
			}
		];
		db.summaries = [
			item('a1', 'tech', '2026-12-10T08:00:00Z'),
			item('a2', 'france', '2026-12-10T15:00:00Z')
		];
		const llm = mockLlm('# Global\n\nSynthèse.');
		const result = await generateEdition(db, config(), llm, 'daily', '2026-12-10', 'fr');
		expect(result?.record.articleIds).toEqual(['a2', 'a1']);
		expect(result?.articlesUsed).toBe(2);
	});
});
