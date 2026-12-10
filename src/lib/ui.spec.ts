import { describe, expect, it } from 'vitest';
import { categoryLabel, CATEGORIES } from './categories';
import { EDITION_META, EDITION_TYPES, formatEditionDate, todayParis } from './editions';
import { escapeHtml, renderMarkdown } from './markdown';

describe('categories', () => {
	it('22 catégories, une couleur par catégorie', () => {
		expect(CATEGORIES).toHaveLength(22);
		const ids = new Set(CATEGORIES.map((c) => c.id));
		expect(ids.size).toBe(22);
		for (const category of CATEGORIES) {
			expect(category.color).toMatch(/^#[0-9a-f]{6}$/);
		}
	});

	it('libellé connu, identifiant brut sinon', () => {
		expect(categoryLabel('tech')).toBe('Tech');
		expect(categoryLabel('inconnue')).toBe('inconnue');
	});
});

describe('editions meta', () => {
	it('4 types, heures 7 / 12 / 19 / 23', () => {
		expect(EDITION_TYPES).toEqual(['morning', 'noon', 'evening', 'daily']);
		expect(EDITION_META.morning.hour).toBe(7);
		expect(EDITION_META.noon.hour).toBe(12);
		expect(EDITION_META.evening.hour).toBe(19);
		expect(EDITION_META.daily.hour).toBe(23);
	});

	it('date du jour Europe/Paris et libellé français', () => {
		expect(todayParis(new Date('2026-12-10T06:30:00Z'))).toBe('2026-12-10');
		expect(formatEditionDate('2026-12-10')).toContain('10 décembre 2026');
	});
});

describe('renderMarkdown', () => {
	it('rend titres, paragraphes et listes', () => {
		const html = renderMarkdown('# Titre\n\nUn paragraphe.\n\n- un\n- deux');
		expect(html).toContain('<h2>Titre</h2>');
		expect(html).toContain('<p>Un paragraphe.</p>');
		expect(html).toContain('<ul>');
		expect(html).toContain('<li>un</li>');
	});

	it('échappe le HTML injecté', () => {
		const html = renderMarkdown('<script>alert(1)</script>');
		expect(html).not.toContain('<script>');
		expect(html).toContain('&lt;script&gt;');
	});

	it('rend le gras et l’italique', () => {
		const html = renderMarkdown('Ceci est **important** et *discret*.');
		expect(html).toContain('<strong>important</strong>');
		expect(html).toContain('<em>discret</em>');
	});

	it('escapeHtml échappe les caractères spéciaux', () => {
		expect(escapeHtml('<a href="x">&\'')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
	});
});
