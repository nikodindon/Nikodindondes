import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Une édition quotidienne : nom → heure locale (Europe/Paris). */
export interface EditionConfig {
	name: string;
	hour: number;
}

/** Configuration applicative de Nikodindondes (voir `config/nikodindondes.yaml`). */
export interface AppConfig {
	maxSummariesPerDay: number;
	maxSummariesPerCategoryPerDay: number;
	fetchIntervalMinutes: number;
	feedsPerFetchBatch: number;
	summaryMaxTokens: number;
	llmBaseUrl: string;
	llmModel: string;
	llmTimeoutMs: number;
	editions: EditionConfig[];
}

/** Noms des éditions attendues, dans l'ordre de la journée. */
export const EDITION_NAMES = ['morning', 'noon', 'evening', 'daily'] as const;

/** Fuseau horaire du quota journalier et des éditions. */
export const APP_TIME_ZONE = 'Europe/Paris';

export const DEFAULT_APP_CONFIG: AppConfig = {
	maxSummariesPerDay: 120,
	maxSummariesPerCategoryPerDay: 6,
	fetchIntervalMinutes: 5,
	feedsPerFetchBatch: 10,
	summaryMaxTokens: 250,
	llmBaseUrl: 'http://localhost:8080/v1',
	llmModel: 'ornith-1.5-35b-moe',
	llmTimeoutMs: 300_000,
	editions: [
		{ name: 'morning', hour: 7 },
		{ name: 'noon', hour: 12 },
		{ name: 'evening', hour: 19 },
		{ name: 'daily', hour: 23 }
	]
};

const TOP_LEVEL_LINE = /^([a-z_]+):\s*(.*)$/;
const EDITION_LINE = /^\s{2}([a-z_]+):\s*(\d+)\s*$/;

function parsePositiveInt(value: string, key: string): number {
	const parsed = Number(value);
	if (!Number.isInteger(parsed) || parsed <= 0) {
		throw new Error(
			`config/nikodindondes.yaml : ${key} doit être un entier strictement positif, reçu « ${value} »`
		);
	}
	return parsed;
}

function parseHour(value: string, name: string): number {
	const parsed = Number(value);
	if (!Number.isInteger(parsed) || parsed < 0 || parsed > 23) {
		throw new Error(
			`config/nikodindondes.yaml : l'heure de l'édition « ${name} » doit être un entier entre 0 et 23, reçu « ${value} »`
		);
	}
	return parsed;
}

/**
 * Parse le YAML minimal de `config/nikodindondes.yaml` : scalaires
 * `clé: valeur` au niveau racine, plus une section `editions:` indentée
 * de deux espaces (`nom: heure`). Toute ligne non reconnue est rejetée.
 */
export function parseAppConfigYaml(
	text: string
): Partial<AppConfig> & { editions?: EditionConfig[] } {
	const partial: Partial<AppConfig> & { editions?: EditionConfig[] } = {};
	const editions: EditionConfig[] = [];
	let inEditions = false;

	for (const rawLine of text.split('\n')) {
		const line = rawLine.trim();
		if (!line || line.startsWith('#')) continue;

		if (line === 'editions:') {
			inEditions = true;
			continue;
		}

		if (inEditions) {
			const editionMatch = EDITION_LINE.exec(rawLine);
			if (editionMatch) {
				editions.push({ name: editionMatch[1], hour: parseHour(editionMatch[2], editionMatch[1]) });
				continue;
			}
			// Ligne non indentée : fin de la section `editions:`.
			inEditions = false;
		}

		const match = TOP_LEVEL_LINE.exec(line);
		if (!match) {
			throw new Error(`config/nikodindondes.yaml : ligne non reconnue : ${rawLine}`);
		}
		const [, key, value] = match;
		switch (key) {
			case 'max_summaries_per_day':
				partial.maxSummariesPerDay = parsePositiveInt(value, key);
				break;
			case 'max_summaries_per_category_per_day':
				partial.maxSummariesPerCategoryPerDay = parsePositiveInt(value, key);
				break;
			case 'fetch_interval_minutes':
				partial.fetchIntervalMinutes = parsePositiveInt(value, key);
				break;
			case 'feeds_per_fetch_batch':
				partial.feedsPerFetchBatch = parsePositiveInt(value, key);
				break;
			case 'summary_max_tokens':
				partial.summaryMaxTokens = parsePositiveInt(value, key);
				break;
			case 'llm_base_url':
				partial.llmBaseUrl = value.trim();
				break;
			case 'llm_model':
				partial.llmModel = value.trim();
				break;
			case 'llm_timeout_ms':
				partial.llmTimeoutMs = parsePositiveInt(value, key);
				break;
			default:
				throw new Error(`config/nikodindondes.yaml : clé inconnue « ${key} »`);
		}
	}

	if (editions.length > 0) partial.editions = editions;
	return partial;
}

function envPositiveInt(env: NodeJS.ProcessEnv, key: string): number | undefined {
	const raw = env[key];
	if (raw === undefined || raw === '') return undefined;
	return parsePositiveInt(raw, key);
}

function envString(env: NodeJS.ProcessEnv, key: string): string | undefined {
	const raw = env[key];
	if (raw === undefined || raw === '') return undefined;
	return raw;
}

/**
 * Charge la configuration : valeurs par défaut, puis fichier YAML, puis
 * variables d'environnement (prioritaires). L'URL du LLM par défaut dépend
 * de l'environnement d'exécution : `host.docker.internal` en Docker
 * (`IN_DOCKER=1`, défini dans docker-compose.yml), `localhost` sinon.
 */
export function loadAppConfig(
	options: { env?: NodeJS.ProcessEnv; configPath?: string } = {}
): AppConfig {
	const env = options.env ?? process.env;
	const config: AppConfig = { ...DEFAULT_APP_CONFIG, editions: [...DEFAULT_APP_CONFIG.editions] };

	const configPath = options.configPath ?? findAppConfigPath();
	let fileProvidedBaseUrl = false;
	if (configPath && existsSync(configPath)) {
		const partial = parseAppConfigYaml(readFileSync(configPath, 'utf-8'));
		fileProvidedBaseUrl = partial.llmBaseUrl !== undefined;
		Object.assign(config, partial);
		if (partial.editions) config.editions = partial.editions;
	}

	const envMaxSummaries = envPositiveInt(env, 'MAX_SUMMARIES_PER_DAY');
	if (envMaxSummaries !== undefined) config.maxSummariesPerDay = envMaxSummaries;
	const envMaxPerCategory = envPositiveInt(env, 'MAX_SUMMARIES_PER_CATEGORY_PER_DAY');
	if (envMaxPerCategory !== undefined) config.maxSummariesPerCategoryPerDay = envMaxPerCategory;
	const envFetchInterval = envPositiveInt(env, 'FETCH_INTERVAL_MINUTES');
	if (envFetchInterval !== undefined) config.fetchIntervalMinutes = envFetchInterval;
	const envBatch = envPositiveInt(env, 'FEEDS_PER_FETCH_BATCH');
	if (envBatch !== undefined) config.feedsPerFetchBatch = envBatch;
	const envMaxTokens = envPositiveInt(env, 'SUMMARY_MAX_TOKENS');
	if (envMaxTokens !== undefined) config.summaryMaxTokens = envMaxTokens;
	const envTimeout = envPositiveInt(env, 'LLM_TIMEOUT_MS');
	if (envTimeout !== undefined) config.llmTimeoutMs = envTimeout;

	const envBaseUrl = envString(env, 'LLM_BASE_URL');
	if (envBaseUrl !== undefined) {
		config.llmBaseUrl = envBaseUrl;
	} else if (!fileProvidedBaseUrl) {
		// Ni l'environnement ni le fichier ne fixent l'URL : le défaut
		// dépend de l'environnement d'exécution (Docker ou local).
		config.llmBaseUrl =
			env.IN_DOCKER === '1' ? 'http://host.docker.internal:8080/v1' : 'http://localhost:8080/v1';
	}
	const envModel = envString(env, 'LLM_MODEL');
	if (envModel !== undefined) config.llmModel = envModel;

	if (!/^https?:\/\/.+/.test(config.llmBaseUrl)) {
		throw new Error(`llm_base_url invalide : « ${config.llmBaseUrl} » (attendu http(s)://…)`);
	}
	if (!config.llmModel) {
		throw new Error('llm_model vide dans la configuration');
	}
	const editionNames = config.editions.map((edition) => edition.name);
	if (new Set(editionNames).size !== editionNames.length) {
		throw new Error('config/nikodindondes.yaml : noms d’éditions en double');
	}

	return config;
}

/**
 * Retrouve `config/nikodindondes.yaml` en remontant depuis ce fichier.
 * Retourne une chaîne vide si le fichier est absent (les défauts s'appliquent).
 */
export function findAppConfigPath(startDir = dirname(fileURLToPath(import.meta.url))): string {
	let dir = resolve(startDir);
	for (let depth = 0; depth < 8; depth += 1) {
		const candidate = join(dir, 'config', 'nikodindondes.yaml');
		if (existsSync(candidate)) return candidate;
		const parent = dirname(dir);
		if (parent === dir) break;
		dir = parent;
	}
	return '';
}

/**
 * Début de la journée (00:00) Europe/Paris contenant `now`, en Date UTC.
 * Le quota journalier est compté sur le jour calendaire Europe/Paris, pas
 * sur une fenêtre glissante de 24 h ni sur UTC.
 */
export function startOfDayParis(now: Date): Date {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone: APP_TIME_ZONE,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(now);
	const get = (type: Intl.DateTimeFormatPartTypes): number => {
		const part = parts.find((p) => p.type === type);
		if (!part) throw new Error('Impossible de calculer le début de journée Europe/Paris');
		return Number(part.value);
	};
	const year = get('year');
	const month = get('month');
	const day = get('day');
	// Minuit Paris = minuit UTC moins le décalage (CET +1, CEST +2).
	const offset = parisOffsetMinutes(now);
	return new Date(Date.UTC(year, month - 1, day, 0, -offset, 0));
}

/** Décalage de Europe/Paris par rapport à UTC, en minutes, à un instant donné. */
export function parisOffsetMinutes(now: Date): number {
	const formatted = new Intl.DateTimeFormat('en-US', {
		timeZone: APP_TIME_ZONE,
		timeZoneName: 'shortOffset'
	}).format(now);
	const match = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(formatted);
	if (!match) throw new Error('Impossible de calculer le décalage Europe/Paris');
	const sign = match[1] === '+' ? 1 : -1;
	const hours = Number(match[2]);
	const minutes = Number(match[3] ?? '0');
	return sign * (hours * 60 + minutes);
}
