import { describe, expect, it } from 'vitest';
import {
	DEFAULT_APP_CONFIG,
	loadAppConfig,
	parseAppConfigYaml,
	parisOffsetMinutes,
	startOfDayParis
} from './config';

const SAMPLE_YAML = `
# Commentaire
max_summaries_per_day: 60
fetch_interval_minutes: 10
feeds_per_fetch_batch: 5
summary_max_tokens: 200
llm_base_url: http://localhost:8080/v1
llm_model: ornith-test
llm_timeout_ms: 60000
editions:
  morning: 7
  noon: 12
  evening: 19
  daily: 23
`;

describe('parseAppConfigYaml', () => {
	it('parse les scalaires et les éditions', () => {
		const parsed = parseAppConfigYaml(SAMPLE_YAML);
		expect(parsed.maxSummariesPerDay).toBe(60);
		expect(parsed.fetchIntervalMinutes).toBe(10);
		expect(parsed.feedsPerFetchBatch).toBe(5);
		expect(parsed.summaryMaxTokens).toBe(200);
		expect(parsed.llmBaseUrl).toBe('http://localhost:8080/v1');
		expect(parsed.llmModel).toBe('ornith-test');
		expect(parsed.llmTimeoutMs).toBe(60_000);
		expect(parsed.editions).toEqual([
			{ name: 'morning', hour: 7 },
			{ name: 'noon', hour: 12 },
			{ name: 'evening', hour: 19 },
			{ name: 'daily', hour: 23 }
		]);
	});

	it('rejette une valeur non entière, une heure invalide et une clé inconnue', () => {
		expect(() => parseAppConfigYaml('max_summaries_per_day: 0\n')).toThrow();
		expect(() => parseAppConfigYaml('max_summaries_per_day: 12.5\n')).toThrow();
		expect(() => parseAppConfigYaml('editions:\n  morning: 24\n')).toThrow();
		expect(() => parseAppConfigYaml('cle_inconnue: 1\n')).toThrow();
		expect(() => parseAppConfigYaml('ligne bizarre\n')).toThrow();
	});

	it('accepte un fichier vide (défauts)', () => {
		expect(parseAppConfigYaml('# rien ici\n')).toEqual({});
	});
});

describe('loadAppConfig', () => {
	it('charge le vrai fichier : 120 résumés/jour, fetch 5 min, 10 flux/tour', () => {
		const config = loadAppConfig({ env: {} });
		expect(config.maxSummariesPerDay).toBe(120);
		expect(config.maxSummariesPerCategoryPerDay).toBe(6);
		expect(config.fetchIntervalMinutes).toBe(5);
		expect(config.feedsPerFetchBatch).toBe(10);
		expect(config.summaryMaxTokens).toBe(250);
		expect(config.llmModel).toBe('ornith-1.5-35b-moe');
		expect(config.llmBaseUrl).toBe('http://localhost:8080/v1');
		expect(config.editions).toEqual(DEFAULT_APP_CONFIG.editions);
	});

	it('les variables d’environnement priment sur le fichier', () => {
		const config = loadAppConfig({
			env: {
				MAX_SUMMARIES_PER_DAY: '30',
				LLM_BASE_URL: 'http://host.docker.internal:8080/v1',
				LLM_MODEL: 'autre-modele'
			}
		});
		expect(config.maxSummariesPerDay).toBe(30);
		expect(config.llmBaseUrl).toBe('http://host.docker.internal:8080/v1');
		expect(config.llmModel).toBe('autre-modele');
		// Les autres valeurs restent celles du fichier.
		expect(config.fetchIntervalMinutes).toBe(5);
	});

	it('sans fichier, le défaut LLM dépend de IN_DOCKER', () => {
		const local = loadAppConfig({ env: {}, configPath: '/tmp/nikodindondes-config-absente.yaml' });
		expect(local.llmBaseUrl).toBe('http://localhost:8080/v1');
		const docker = loadAppConfig({
			env: { IN_DOCKER: '1' },
			configPath: '/tmp/nikodindondes-config-absente.yaml'
		});
		expect(docker.llmBaseUrl).toBe('http://host.docker.internal:8080/v1');
	});

	it('rejette une URL LLM non http(s)', () => {
		expect(() => loadAppConfig({ env: { LLM_BASE_URL: 'ftp://example.com' } })).toThrow(
			/llm_base_url invalide/
		);
	});
});

describe('startOfDayParis', () => {
	it('retourne minuit Europe/Paris en hiver (CET, +1)', () => {
		// 10 déc 2026, 11:00 UTC = 12:00 à Paris.
		const dayStart = startOfDayParis(new Date('2026-12-10T11:00:00Z'));
		expect(dayStart.toISOString()).toBe('2026-12-09T23:00:00.000Z');
		expect(parisOffsetMinutes(new Date('2026-12-10T11:00:00Z'))).toBe(60);
	});

	it('retourne minuit Europe/Paris en été (CEST, +2)', () => {
		// 10 juil 2026, 11:00 UTC = 13:00 à Paris.
		const dayStart = startOfDayParis(new Date('2026-07-10T11:00:00Z'));
		expect(dayStart.toISOString()).toBe('2026-07-09T22:00:00.000Z');
		expect(parisOffsetMinutes(new Date('2026-07-10T11:00:00Z'))).toBe(120);
	});
});
