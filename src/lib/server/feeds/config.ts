import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Une entrée de `config/feeds.yaml`. */
export interface FeedConfig {
	category: string;
	url: string;
	language: 'fr' | 'en';
}

/** Langues de contenu supportées par Nikodindondes pour le moment. */
export const FEED_LANGUAGES = ['fr', 'en'] as const;

export function isFeedLanguage(value: string): value is 'fr' | 'en' {
	return (FEED_LANGUAGES as readonly string[]).includes(value);
}

const CATEGORY_LINE = /^([a-z][a-z0-9_]*):\s*$/;
const ITEM_LINE = /^-\s+(\S+)\s*(?:#\s*([a-z]{2}))?\s*$/;

/**
 * Retrouve `config/feeds.yaml` en remontant depuis ce fichier (marche en
 * dev, en test et depuis le script CLI, quel que soit le cwd).
 */
export function findFeedsConfigPath(startDir = dirname(fileURLToPath(import.meta.url))): string {
	let dir = resolve(startDir);
	for (let depth = 0; depth < 8; depth += 1) {
		const candidate = join(dir, 'config', 'feeds.yaml');
		if (existsSync(candidate)) return candidate;
		const parent = dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
	throw new Error('config/feeds.yaml introuvable depuis ' + startDir);
}

/**
 * Parse `config/feeds.yaml`.
 *
 * Le format est volontairement simple (une catégorie, puis des lignes
 * `- <url>  # fr|en`), parsé à la main : un parseur YAML classique
 * jetterait les commentaires, et c'est justement le commentaire `# fr` /
 * `# en` qui porte la langue de chaque flux. Une ligne sans langue explicite
 * est rejetée (erreur) pour ne jamais deviner silencieusement.
 */
export function parseFeedsYaml(text: string): FeedConfig[] {
	const feeds: FeedConfig[] = [];
	const seenUrls = new Set<string>();
	let category: string | null = null;

	for (const rawLine of text.split('\n')) {
		const line = rawLine.trim();
		if (!line || line.startsWith('#')) continue;

		const categoryMatch = CATEGORY_LINE.exec(line);
		if (categoryMatch) {
			category = categoryMatch[1];
			continue;
		}

		const itemMatch = ITEM_LINE.exec(line);
		if (itemMatch && category) {
			const url = itemMatch[1];
			const language = itemMatch[2];
			if (!url.startsWith('http://') && !url.startsWith('https://')) {
				throw new Error(`URL invalide dans config/feeds.yaml (${category}) : ${url}`);
			}
			if (!language || !isFeedLanguage(language)) {
				throw new Error(
					`Langue manquante ou invalide dans config/feeds.yaml (${category}) : ${url} — attendu "# fr" ou "# en"`
				);
			}
			if (seenUrls.has(url)) {
				throw new Error(`URL en double dans config/feeds.yaml : ${url}`);
			}
			seenUrls.add(url);
			feeds.push({ category, url, language });
			continue;
		}

		throw new Error(`Ligne non reconnue dans config/feeds.yaml : ${rawLine}`);
	}

	return feeds;
}

/** Lit et parse `config/feeds.yaml` (chemin auto-détecté par défaut). */
export function loadFeedConfig(configPath = findFeedsConfigPath()): FeedConfig[] {
	return parseFeedsYaml(readFileSync(configPath, 'utf-8'));
}

/** Catégories distinctes, triées, d'une liste de flux. */
export function feedCategories(feeds: FeedConfig[]): string[] {
	return [...new Set(feeds.map((feed) => feed.category))].sort();
}
